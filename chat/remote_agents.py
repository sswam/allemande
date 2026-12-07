""" Ally Chat: Remote agent interface. """

import logging
import re
import json
from pprint import pformat
from pathlib import Path
from datetime import datetime

from num2words import num2words

import conductor
import tab  # type: ignore, pylint: disable=wrong-import-order
import chat
import bb_lib
import ally_markdown
import llm  # type: ignore, pylint: disable=wrong-import-order
from settings import REMOTE_AGENT_RETRIES, PATH_ROOMS, PATH_HOME, AGENT_CONTEXT_DEFAULT
from ally_room import Room
from ally.llms import MODEL_FALLBACKS, SERVICES_BROKEN
import filters
from ally_usage import usage_log
import memory

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Placeholder content where the LLM expects a user message.
USER_PLACEHOLDER_CONTENT = "..."

async def remote_agent(c, agent, _query, visual_templates_local=None) -> str:
    """Run a remote agent."""
    # NOTE: responsible_human is not used here yet

    # room = Room(path=Path(c.file))
    room = c.room

    service = agent["type"]
    model = agent["model"]

    # Model fallbacks
    full_key = service + ":" + model
    wildcard_key = service + ":*"
    fallback = MODEL_FALLBACKS.get(full_key)
    if not fallback:
        logger.debug("No specific fallback defined for model %s", full_key)
        fallback = MODEL_FALLBACKS.get(wildcard_key)
    if not fallback:
        logger.debug("No wildcard fallback defined for service %s", service)
        fallback = MODEL_FALLBACKS.get("*:*")
    if not fallback:
        logger.debug("No global fallback defined")

    if service in SERVICES_BROKEN and fallback:
        service, model = fallback.split(":", 1)
        logger.info("Using fallback model %s -> %s", full_key, fallback)
    elif service in SERVICES_BROKEN and not fallback:
        logger.error("No fallback available for broken service: %s", service)

    # TODO detect service failures and switch to fallback automatically

    name = agent.name

    logger.debug("Running remote agent %r", agent)

    n_context = agent.get("context", AGENT_CONTEXT_DEFAULT)
    if n_context is not None:
        if n_context == 0:
            context = []
        else:
            context = c.history[-n_context:]
    else:
        context = c.history.copy()

    # XXX history is a list of lines, not messages, so won't the context sometimes contain partial messages? Yuk. That will interact badly with missions, too.
    # hacky temporary fix here for now, seems to work:
    while context and context[0].startswith("\t"):
        logger.debug("removing partial message at start of context: %r", context[0])
        context.pop(0)

    # remove "thinking" sections from context
    context = chat.context_remove_thinking_sections(context, agent)

    # remove image details (alt text)
    logger.info("see_alt: %r", agent.get("see_alt"))
    if not agent.get("see_alt"):
        context = chat.context_remove_image_details(context)

    # remove audio tags
    if not agent.get("see_audio"):
        context = chat.context_remove_audio_tags(context)

    # Apply filter_in filters
    logger.debug("Applying input filters, query before: %r", context[-1] if context else None)
    context = filters.apply_filters_in(agent, context)
    context = filters.strip_old_code_blocks(context, agent.get("code_limit"))
    logger.debug("Applying input filters, query after: %r", context[-1] if context else None)

    if agent.get("memory"):
        if agent.get("recap"):
            await memory.apply_and_update_recap(agent, context, c)
        if agent.get("recall"):
            await memory.apply_recall(agent, context, c)

    # prepend mission / info / context
    # TODO try mission as a "system" message?
    context2 = []
    mission_pos = c.config.get("mission_pos", 0)
    if c.summary:
        context2 += f"System:\t{c.summary}"
    context2 += context
    if c.mission:
        context2.insert(mission_pos, "System:\t" + "\n".join(c.mission))

    context_messages = list(bb_lib.lines_to_messages(iter(context2)))

    # TODO images in system messages?
    message_count_with_images, image_count = await ally_markdown.add_images_to_messages(c.file, context_messages, agent.get("images", None))

    # Vision fallback
    logger.info("*** Vision fallback ***")
    vision_model = agent.get("vision_model")
    # 1. is vision enabled for the agent and do we have a configured vision_model fallback?
    # 2. do we need vision?  have to check messages
    logger.info("  agent.get('vision'): %r", agent.get("vision"))
    logger.info("  vision_model: %r", vision_model)
    logger.info("  image_count: %r", image_count)
    logger.info("  agent.get('images'): %r", agent.get("images", None))
    if agent.get("vision") is not False and vision_model and image_count:
        # 3. can current model do vision, have to make opts and load model info from llm.MODELS
        opts = llm.Options(model=model)
        logger.info("  model: %r", opts.model)
        logger.info("  model vision: %r", llm.MODELS[opts.model].get("vision", False))
        if not llm.MODELS[opts.model].get("vision", False):
            # 4. if not, fall back to configured vision_model
            service, model = vision_model.split(":", 1)
            logger.info("vision fallback for %s: using %s", name, vision_model)

    # preprocess markdown in messages for includes
    # and strip trailing .number from usernames
    for m in context_messages:
        m["user"] = ally_markdown.user_to_display(m.get("user"))
        m["content"] = (await ally_markdown.preprocess(m["content"], c.file, m.get("user"), convert_think=False))[0]

    # TODO Can't include from system messages, what user permission to use?

    # convert context_messages to remote_messages, with only user and assistant roles

    remote_messages = []

    for msg in context_messages:
        logger.debug("msg1: %r", msg)
        u = msg.get("user") or ""
        content = msg["content"]
        if u == agent.name:
            role = "assistant"
        else:
            role = "user"
            if u:
                content = u + ": " + content
        msg2 = {
            "role": role,
            "content": content.rstrip(),
        }
        if "images" in msg:
            msg2["images"] = msg["images"]
        logger.debug("msg2: %r", msg2)
        remote_messages.append(msg2)

    # Gemini doesn't like NSFW images in the most recent message?! but cool otherwise!
    if agent.get("blank_message_after_image") and remote_messages and "images" in remote_messages[-1]:
        remote_messages.append({"role":"assistant", "content":""})

    # Gemini and Claude don't like the first message to be an assistant message, so we add a user message if needed
    if remote_messages and remote_messages[0]["role"] == "assistant" and service in ["anthropic", "google"]:
        remote_messages.insert(0, {"role": "user", "content": USER_PLACEHOLDER_CONTENT})

    # add system messages
    system_top = agent.get("system_top", room=room.name)
    system_bottom = agent.get("system_bottom", room=room.name)
    system_bottom_role = "user" if service == "google" else agent.get("system_bottom_role", "user")
    system_top_role = agent.get("system_top_role", "system")

    # add system message for age
    age_input = agent.get("age")
    age = None
    if isinstance(age_input, str):
        age = age_input
    elif age_input:  # If it's a number
        age = num2words(age_input) + " years old"
    if age and system_top:
        system_top += f"\n\n(I am {age}.)"
    elif age and system_bottom:
        system_bottom += f"\n\n(I am {age}.)"
    elif age:
        logger.warning("age provided but no system message to add it to, for agent %r", agent.name)

    # add system message for self_image
    self_image = agent.get("self_image")
    if self_image and system_top:
        system_top += "\n\n" + self_image
    elif self_image and system_bottom:
        system_bottom += "\n\n" + self_image
    elif self_image:
        logger.warning("self_image provided but no system message to add it to, for agent %r", agent.name)

    logger.debug("system message for %s: %s", agent.name, system_top or system_bottom)

    if system_bottom:
        if system_bottom_role == "user":
            system_bottom = f"System: {system_bottom}"
        n_messages = len(remote_messages)
        pos = agent.get("system_bottom_pos", 0)
        pos = min(pos, n_messages)
        remote_messages.insert(n_messages - pos, {"role": system_bottom_role, "content": system_bottom.rstrip()})
    if system_top:
        if system_top_role == "user":
            system_top = f"System: {system_top}"
        remote_messages.insert(0, {"role": system_top_role, "content": system_top.rstrip()})

    # Some agents require alternating user and assistant messages. Mark most recent message as "user", then check backwards and cut off when no longer alternating.
    # TODO aggregate messages together so we can include everything
    if agent.get("alternating_context") and remote_messages:
        logger.debug("alternating_context")
        remote_messages[-1]["role"] = "user"
        system_messages = []
        while remote_messages[0]["role"] == "system":
            system_messages.append(remote_messages.pop(0)["content"])
        pos = len(remote_messages) - 2
        expect_role = "assistant"
        while pos >= 0:
            logger.debug("pos: %r, expect_role: %r, role: %r", pos, expect_role, remote_messages[pos]["role"])
            if remote_messages[pos]["role"] == "system":
                system_messages.append(remote_messages[pos]["content"])
                remote_messages.pop(pos)
                pos -= 1
                continue
            if remote_messages[pos]["role"] != expect_role:
                remote_messages = remote_messages[pos + 1 :]
                break
            expect_role = "user" if expect_role == "assistant" else "assistant"
            pos -= 1
        if remote_messages[0]["role"] != "user":
            remote_messages.insert(0, {"role": "user", "content": "Hi!"})
        if system_messages:
            remote_messages.insert(0, {"role": "system", "content": "\n\n".join(system_messages)})

    if service == "anthropic" and not remote_messages or remote_messages[-1]["role"] == "assistant":
        remote_messages.append({"role": "user", "content": ""})

    if "config" not in agent:
        agent["config"] = {}
    if "temp" in agent:
        agent["config"]["temperature"] = agent["temp"]

    opts = llm.Options(model=model)  # , indent="\t")
    for k, v in agent.get("config", {}).items():
        setattr(opts, k, v)
    if agent.get("vision") is False:
        opts.vision = False

    logger.debug("config: %r", c.config)
    logger.debug("agent: %r", agent.data)

    # Some agents don't like empty content, specifically google
    if not remote_messages[-1]["content"]:
        remote_messages[-1]["content"] = USER_PLACEHOLDER_CONTENT
    remote_messages = [m for m in remote_messages if m["content"]]

    # Set up stop sequences for other participants
    logger.debug("context_messages: %r", context_messages)
    all_people = conductor.get_all_participants(context_messages)
    if opts.stop is None:
        opts.stop = []
    if opts.stop is not False:
        for p in all_people:
            if p == agent.name:
                continue
            opts.stop.append(f"\n\n{p}: ")

    logger.debug("stop: %r", opts.stop)

    if agent.get("debug"):
        logger.info("remote_messages: %s", pformat(remote_messages))
        logger.debug("remote_messages: %s", json.dumps(remote_messages, indent=2))

    # logger.info("agent: %r", agent)
    # logger.info("over: %r", agent.get("over"))
    # logger.info("forward_allow: %r", agent.get("forward_allow"))

    if agent.get("debug"):
        logger.info("name: %s", agent.name)
        logger.info("system_top: %s", agent.get("system_top"))
        logger.info("system_bottom: %s", agent.get("system_bottom"))

    ###### the actual query ######
    logger.debug("querying %r = %s:%s", agent.name, service, model)

    t0 = datetime.now()

    try:
        output_message = await llm.aretry(llm.allm_chat, REMOTE_AGENT_RETRIES, opts, remote_messages)
    except Exception as e:  # pylint: disable=broad-except
        duration = (datetime.now() - t0).total_seconds()
        logger.exception("Exception during generation for model %s:%s", service, model)
        msg = str(e)
        # if msg in ["list index out of range"] or "connection has been closed" in msg:
        #     msg = ""
        usage_log(c.responsible_human, t0, duration, service, model, agent.name, room.name, 0, 0, 0, msg)
        return f"{agent.name}:" + re.sub(r'(?m)^', '\t', msg)

    duration = (datetime.now() - t0).total_seconds()

    usage_log(c.responsible_human, t0, duration, service, model, agent.name, room.name, output_message["usage"]["input"], output_message["usage"]["output"], output_message["cost"], "")

    if agent.get("debug"):
        logger.info("output: %s", output_message)

    # Then, after the try
    response = output_message.get("content", "") if output_message else ""
    if c.responsible_human == "sam":
        logger.info("response raw: %s", response)
    response = response or ""

    if response.startswith(agent.name + ": "):
        logger.debug("stripping agent name from response")
        response = response[len(agent.name) + 2 :]

    # Option: Limit number of lines for remote agent responses
    n_lines = 0
    if "lines_force" in agent:
        n_lines = agent["lines_force"]
    else:
        n_lines = agent.get("lines")
    logger.info("n_lines: %s", n_lines)
    if n_lines:
        lines = response.splitlines()
        for i in range(len(lines)):
            if re.search(r"\S", lines[i]):
                n_lines -= 1
                if not n_lines:
                    break
        if i < len(lines) - 1:
            logger.info("remote_agent: trimming lines, original response:\r%s", response)
            lines = lines[:i+1]
        response = "\n".join(lines)

    # fix indentation for code
    if opts.indent:
        lines = response.splitlines()
        lines = tab.fix_indentation_list(lines, opts.indent)
        response = "".join(lines)

    logger.debug("response 1: %r", response)
    response = chat.fix_response_layout(response, agent)
    logger.debug("response 2: %r", response)
    response = f'{agent.name}:\t{response.strip()}'
    logger.debug("response 3: %r", response)

    logger.debug("Applying output filters, response before:\n%s", response)
    response = filters.apply_filters_out(agent, response)
    logger.debug("Applying output filters, response after:\n%s", response)

    if c.responsible_human == "sam":
        logger.info("response final: %s", response)

    return response.rstrip()
