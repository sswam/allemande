""" Ally Chat: Local agent interface. """

import sys
import os
import logging
import re
from pathlib import Path
from functools import lru_cache
from datetime import datetime
import shutil

import regex
from num2words import num2words  # type: ignore
from PIL import Image

import conductor
import chat
import bb_lib
import ally_markdown
from settings import LOCAL_AGENT_TIMEOUT, PATH_MODELS, PATH_VISUAL, PATH_VISUAL_REQUEST, AGENT_CONTEXT_DEFAULT, PATH_ROOMS, GPU_COST_PER_SECOND, GPU_COST_DISCOUNT_BY_ROOM
from ally import portals  # type: ignore, pylint: disable=wrong-import-order
from ally import yaml
import ally_room
from ally_room import Room, upload_file
import tasks
from ally.lazy import lazy
from ally import soma
import hacky_anti_rep
import filters
from ally_usage import usage_log
import memory
from util import safe_join

os.environ["TRANSFORMERS_OFFLINE"] = "1"

lazy("transformers")

unprompted_dir = str((Path(__file__).resolve().parent / "unprompted").resolve())
sys.path.insert(0, unprompted_dir)

# Import after adding unprompted_dir to sys.path
from unprompted_run import unprompted


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def count_tokens_in_text(text, tokenizer):
    """Count the number of tokens in a text."""
    return len(tokenizer(text).input_ids)


def load_config(args):
    """Load the generations config file."""
    config = {}
    if args.config:
        with open(args.config, encoding="utf-8") as f:
            settings = yaml.load(f)  # , Loader=yaml.FullLoader)
        for k, v in settings.items():
            config[k] = v
    if not config:
        config = None
    return config


def load_tokenizer(model_path: Path):
    """Load the Llama tokenizer"""
    return transformers.AutoTokenizer.from_pretrained(str(model_path))


@lru_cache()
def load_model_tokenizer(model: str):
    """Load the model tokenizer."""
    models_dir = PATH_MODELS / "llm"
    model_path = Path(models_dir) / model
    if model and not model_path.exists() and model.endswith(".gguf"):
        model = model[: -len(".gguf")]
        model_path = Path(models_dir) / model
    logger.debug("model_path: %r", model_path)
    if model and model_path.exists():
        # This will block, but it doesn't matter because this is the init for the program.
        return load_tokenizer(model_path)
    raise Exception(f"Model path does not exist: {model_path}")


def get_fulltext(args, model_name, history, history_start, invitation):
    """Get the full text from the history, and cut to the right length for a local model."""
    try:
        tokenizer = load_model_tokenizer(model_name)
    except Exception as e:
        raise RuntimeError(f"Failed to load tokenizer: {e}")

    delim = ""  # seems to be what's needed... at least mostly!

    fulltext = delim.join(history[history_start:]) + invitation
    n_tokens = count_tokens_in_text(fulltext, tokenizer)
    logger.debug("n_tokens is %r", n_tokens)
    # dropped = False
    # TODO use a better search method
    last = False
    while n_tokens > args.memory:
        if len(history) - history_start < 10:
            guess = 1
        else:
            logger.debug("guessing how many tokens to drop...")
            logger.debug("  args.memory: %r", args.memory)
            logger.debug("  n_tokens: %r", n_tokens)
            logger.debug("  len(history): %r", len(history))
            logger.debug("  history_start: %r", history_start)
            guess = ((n_tokens - args.memory) / n_tokens) * (len(history) - history_start)
            guess = int(guess * 0.7)
            logger.debug("  guess: %r", guess)
            if guess <= 0:
                guess = 1
            if guess >= len(history) - history_start:
                guess = len(history) - history_start - 1
                last = 1
        history_start += guess
        fulltext = delim.join(history[history_start:]) + invitation
        n_tokens = count_tokens_in_text(fulltext, tokenizer)
        # dropped = True
        logger.debug("dropped some history, history_start: %r, n_tokens: %r", history_start, n_tokens)
        if last:
            break
    # if dropped:
    #     fulltext = delim.join(history[history_start:]) + invitation
    logger.debug("fulltext: %r", fulltext)
    return fulltext, history_start, n_tokens


async def client_request(portal, input_text, config=None, timeout=None, files=None):
    """Call the core server and get a response."""

    req = await portal.prepare_request(config)

    req_input = req / "request.txt"
    req_input.write_text(input_text, encoding="utf-8")

    file_i = 0
    for file in (files or []):
        suffix = Path(file).suffix
        shutil.copy(file, req/f"input_{file_i}{suffix}")
        file_i += 1

    await portal.send_request(req)

    resp, status = await portal.wait_for_response(req, timeout=timeout)

    if status == "error":
        await portal.response_error(resp)  # raises RuntimeError?!

    new = resp / "new.txt"
    new_text = new.read_text(encoding="utf-8") if new.exists() else ""

    return new_text, resp  # , generated_text


def code_unwrap_input(message: str) -> str:
    """Remove ``` code quoting from a message"""
    message = re.sub(r'```[\w]*\n?', '', message)
    return message


def strip_images(message: str) -> str:
    """Remove images from a message, e.g. ![image](image.jpg)"""
    message = re.sub(r'!\[[^\]]*\]\([^\)]+\)', '', message)
    return message


def extract_ref(s):
    ref = None
    def replacer(m):
        nonlocal ref
        ref = m.group(1)
        return " "
    cleaned = re.sub(r'\s*REF="([^"]*)"\s*', replacer, s)
    return cleaned.strip(), ref


async def local_agent(c, agent, _query) -> str:
    """Run a local agent."""
    # print("local_agent: %r %r %r %r %r %r", query, agent, file, args, history, history_start)

    # room = Room(path=Path(c.file))
    room = c.room

    # Note: the invitation should not end with a space, or the model might use lots of emojis!
    name = agent.name

    logger.debug("Running local agent %r", agent)

    # invitation = c.args.delim + name + ":"
    invitation = name + ":"

    model_name = agent["model"]
    n_context = agent.get("context", AGENT_CONTEXT_DEFAULT)
    if agent.get("type") in ["image_a1111"]:
        n_context = 1

    # TODO agent invocation options to limit context
    if n_context is not None:
        if n_context == 0:
            context = []
        else:
            context = c.history[-n_context:]
    else:
        context = c.history.copy()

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

    # TODO need to add in the image details before sending to the model now, also for remote agents; optional per agent / options too?

    # missions
    include_mission = agent.get("type") != "image_a1111"  # TODO clean this

    image_agent = agent.get("type", "").startswith("image_")
    dumb_agent = agent.get("dumb", False)
    image_count = c.config.get("image_count", 1)

    if include_mission:
        # prepend mission / info / context
        # TODO try mission as a "system" message?
        context2 = []
        mission_pos = c.config.get("mission_pos", 0)
        logger.debug("mission_pos: %r", mission_pos)
        if c.summary:
            context2 += c.summary
        context2 += context
        if c.mission:
            context2.insert(mission_pos, "\n".join(c.mission))
        context = context2

    # add system messages
    system_top = agent.get("system_top", room=room.name)
    system_bottom = agent.get("system_bottom", room=room.name)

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

    if agent.get("memory"):
        if agent.get("recap"):
            await memory.apply_and_update_recap(agent, context, c)
        if agent.get("recall"):
            await memory.apply_recall(agent, context, c)

    if system_bottom:
        n_messages = len(context)
        pos = agent.get("system_bottom_pos", 0)
        pos = min(pos, n_messages)
        system_bottom_role = agent.get("system_bottom_role", "System")
        if system_bottom_role:
            context.insert(n_messages - pos, f"{system_bottom_role}:\t{system_bottom}")
        else:
            context.insert(n_messages - pos, f"{system_bottom}")
        logger.debug("system_bottom: %r", system_bottom)
    if system_top:
        system_top_role = agent.get("system_top_role", None)
        if system_top_role:
            context.insert(0, f"{system_top_role}:\t{system_top}")
        else:
            context.insert(0, system_top)
        logger.debug("system_top: %r", system_top)

    # TODO are system_top and system_bottom indented properly?

    logger.debug("context: %s", c.args.delim.join(context[-6:]))

    agent_name_esc = regex.escape(name)

    # preprocess markdown in messages for includes
    # and strip trailing .number from usernames
    context_messages = [
        {
            "user": ally_markdown.user_to_display(m.get("user")),
            "content": (await ally_markdown.preprocess(m["content"], c.file, m.get("user"), convert_think=False))[0]
        }
        for m in bb_lib.lines_to_messages(context)]

    # hacky_anti_rep
    if agent.get("hacky_anti_rep"):
        hacky_anti_rep.hacky_anti_rep(context_messages)

    context = list(bb_lib.messages_to_lines(context_messages))

    need_clean_prompt = agent.get("clean_prompt", dumb_agent)
    if need_clean_prompt:
        fulltext = chat.clean_prompt(context, name, c.args.delim)
    else:
        if agent.get("code_unwrap_input"):
            context = [code_unwrap_input(line) for line in context]
        if agent.get("strip_images_input"):
            context = [strip_images(line) for line in context]
        fulltext, history_start, input_count = get_fulltext(c.args, model_name, context, c.history_start, invitation)

    if "config" in agent:
        gen_config = agent["config"].copy()
        gen_config["model"] = model_name
        if image_agent:
            gen_config["count"] = image_count
    else:
        # load the config each time, in case it has changed
        # TODO the config should be per agent, not global
        gen_config = load_config(c.args)

    if "lines" in agent:
        gen_config["lines"] = agent["lines"]

    if "temp" in agent:
        gen_config["temperature"] = agent["temp"]

    # TODO: These stop regexps don't yet handle names with spaces or punctuation.

    #    r"(?umi)^(?!" + agent_name_esc + r"\s*:)[\p{L}][\p{L}\p{N}_]*:\s*\Z",

    if not image_agent:
        gen_config["stop_regexs"] = []
    if not image_agent and not agent.get("allow_play_script"):
        gen_config["stop_regexs"] += [
            # First pattern: Match one or two-word capitalized names at line start
            r'''(?umx)                 # Enable unicode, multiline, verbose mode
                ^                      # Start of line
                \s*                    # Optional whitespace
                (?!                    # Negative lookahead
                    ''' + agent_name_esc + r'''   # Don't match agent's name
                    \s*:               # Followed by optional whitespace and colon
                )
                [\p{Lu}]               # First word starts with uppercase
                [\p{L}\p{N}_]*         # Rest of first word
                (                      # Optional second word
                    \s                 # Space between words
                    [\p{Lu}]           # Second word starts with uppercase
                    [\p{L}\p{N}_]*     # Rest of second word
                )?                     # Optional second word
                :                      # Colon
                \s                     # Whitespace
            '''

            # # Second pattern: Match capitalized names with tab (except agent's name) anywhere in the line
            # Disabled for now, hopefully isn't needed
            # r'''(?ux)                 # Enable unicode and verbose mode
            #     \b                     # Word boundary
            #     (?!                    # Negative lookahead
            #         ''' + agent_name_esc + r''':  # Don't match agent's name and colon
            #     )
            #     [\p{Lu}]               # Must start with uppercase letter
            #     [\p{L}\p{N}_]*         # Rest of name: letters, numbers, underscore
            #     :                      # Colon
            #     \t                     # Tab character
            # ''',
        ]
    if not image_agent:
        # If no history, stop after the first line always. It tends to run away otherwise.
        if not c.history or (len(c.history) == 1 and c.history[0].startswith("System:\t")):
            logger.debug("No history, will stop after the first line.")
            gen_config["stop_regexs"].append(r"\n")

        gen_config["stop_regexs"].extend(agent.get("stop_regexs", []))

    if image_agent:
        fulltext2 = fulltext

        # strip off start in case agent was invoked later; somewhat inexact
        invocation_pos = fulltext2.lower().find("@"+name.lower())
        if invocation_pos > 0:
            fulltext2 = fulltext2[invocation_pos+1+len(name):]
            fulltext2 = re.sub(r"^\s*,\s*", "", fulltext2)

        fulltext2 = soma.sub(fulltext2, [agent.get("vmacs"), c.config.get("vmacs")])
        logger.debug("image prompt after soma: %r", fulltext2)

        # symlink local_visual_dir to templates_request
        # this means NO YIELDING until we finish this stuffs!
        PATH_VISUAL_REQUEST.unlink(missing_ok=True)
        PATH_VISUAL_REQUEST.symlink_to(c.local_visual_dir)
        try:
            # get unp_seed from prompt, a bit of a hack
            seed = None  # agent.get("unp_seed_visual")
            match = re.search(r'unp_seed=(\d+)', fulltext2)
            if match:
                seed = int(match.group(1))
                logger.info("SET unp_seed: %s", seed)

            # need to get negative prompt from unprompted, this is a bit ugly!
            pos_neg = re.split(r"\s*\bNEGATIVE\b\s*", fulltext2, 1)
            # default negative prompt:
            if len(pos_neg) == 1:
                pos_neg.append("")
            neg_default = agent.get("neg_default", "[use neg]")
            if pos_neg[1].startswith("-"):
                pos_neg[1] = re.sub(r"^-\s*", "", pos_neg[1])
            elif neg_default not in pos_neg[1]:
                pos_neg[1] = neg_default + ", " + pos_neg[1]
            fulltext2 = "[set negative_prompt] " + pos_neg[1] + " [/set] " + pos_neg[0]
            fulltext2 += " NEGATIVE [get negative_prompt]"

            fulltext2 = chat.add_configured_image_prompts(fulltext2, [agent, c.config], step="templates")

            fulltext2, unp_vars = unprompted(fulltext2, seed)
            input_count = len(fulltext2)
            logger.debug("image prompt after running unprompted: %r", fulltext2)

            fulltext2 = chat.add_configured_image_prompts(fulltext2, [agent, c.config], step="mappings")
            logger.debug("image prompt after adding configured: %r", fulltext2)

            defaults = { "steps": 15, "width": 768, "height": 1024 }

            # support character reference image REF="..."
            # TODO check and enforce access control?
            fulltext2, ref_image = extract_ref(fulltext2)
            logger.debug("extract_ref: %s, %s", fulltext2, ref_image)
            allow_ref_image = agent.get("allow_ref_image", False) or "REF=" in fulltext  # can override if REF= in original prompt
            if not c.images and ref_image and allow_ref_image:
                c.images = [str(safe_join(PATH_ROOMS, ref_image))]
                logger.info("reference_image: %s", c.images[0])

            # for img2img, default to input image size, can zoom
            if c.images:
                zoom = float(unp_vars.get("zoom", 1.0))
                with Image.open(c.images[0]) as img:
                    defaults["width"], defaults["height"] = round(img.width * zoom), round(img.height * zoom)

            for v in defaults:
                if v not in gen_config:
                    gen_config[v] = defaults[v]

            for v in ["seed", "width", "height", "steps", "cfg_scale", "count", "pag", "hires", "hq", "clip_skip", "denoise", "resize", "cfg_scale_raw", "keep", "denoise2", "res_scale"]:
                if v in unp_vars:
                    gen_config[v] = unp_vars[v]
        except Exception as e:
            logger.error("Unprompted error for art agent %r: %s %s", name, type(e).__name__, str(e))
        finally:
            PATH_VISUAL_REQUEST.unlink(missing_ok=True)

    else:
        fulltext2 = fulltext

    if agent.get("hacky_anti_rep"):
        logger.info("hacky_anti_rep: fulltext:\n%s", fulltext2)

    service = agent["type"]

#     logger.info("service: %r", service)

    portal = portals.get_portal(service)

    logger.debug("fulltext: %s", fulltext2)
    logger.debug("config: %r", gen_config)
#     logger.info("portal: %r", str(portal.portal))

    gen_config["user"] = c.responsible_human
    gen_config["room"] = room.name

    logger.debug("gen_config: %r", gen_config)

    # logger.info("agent: %r", agent)
    # logger.info("over: %r", agent.get("over"))

    if agent.get("debug"):
        logger.info("name: %s", agent.name)
        logger.info("system_top: %s", agent.get("system_top"))
        logger.info("system_bottom: %s", agent.get("system_bottom"))

    t0 = datetime.now()

    # can only handle 1 input image, lose any more
    if c.images:
        c.images = c.images[:1]
    response, resp = await client_request(portal, fulltext2, config=gen_config, timeout=LOCAL_AGENT_TIMEOUT, files=c.images)

    # duration = (datetime.now() - t0).total_seconds()

    # try to get image seed from response
    image_seed = None
    image_metadata = {}
    duration = 0
    try:
        # read result.yaml
        data = yaml.safe_load((resp / "result.yaml").read_text(encoding="utf-8"))
        image_seed = data["seed"]
        image_metadata = data["metadata"]
        duration = data.get("duration", 0)
    except (FileNotFoundError, KeyError):
        pass

    image_alt_type = c.config.get("image_alt") or "expanded"

    image_count = 0
    output_count = 0

    # look for attachments, other files in resp/ in sorted order
    # service image_a1111 should return a file name in response

    def sort_by_seed(path):
        match = re.search(r'_(\d+)\.[^.]+$', path.name)
        if match:
            return (0, int(match.group(1)), '')
        return (1, 0, path.name)

    for resp_file in sorted(resp.iterdir(), key=sort_by_seed):
        if resp_file.name in ["new.txt", "request.txt", "config.yaml", "log.txt", "result.yaml"] or resp_file.name.startswith("input_"):
            continue

        # we could rely on metadata extraction to get the prompts now
        # but it's currently in the markdown to HTML postprocess, should be moved earlier so that AIs can see it
        # probably should include in the saved file, but there's an escaping issue to solve first
        text = ""
        if Path(resp_file).suffix in [".png", ".jpg"]:
            if image_seed is not None:
                text = f"#{image_seed} "
                image_seed += 1
            text += agent["name"] + ", "
            show_raw_prompt = re.search(r"\braw\b", image_alt_type) or not resp_file.stem in image_metadata
            show_expanded_prompt = re.search(r"\bexpanded\b", image_alt_type)
            show_final_prompt = re.search(r"\bfinal\b", image_alt_type) and resp_file.stem in image_metadata
            prompts = []
            if show_raw_prompt:
                prompts.append(fulltext)
            if show_expanded_prompt:
                prompts.append(fulltext2)
            if show_final_prompt:
                prompt = image_metadata[resp_file.stem]
                prompt = re.sub(r"^parameters: ", "", prompt)
                prompt = re.sub(r"\n+Steps:.*", "", prompt)
                prompt = re.sub(r"\n+Negative prompt: ", " NEGATIVE ", prompt)
                prompts.append(prompt)
            text += "  ----  ".join(prompts)
            image_count += 1

        output_count += os.path.getsize(resp_file)

        name, _url, _medium, markdown, task = await upload_file(room.name, agent.name, str(resp_file), alt=text or None)
        if task:
            tasks.add_task(task, f"upload post-processing: {name}")
        if response:
            response += " "
        else:
            response += "\n"
        response += markdown

    output_count += len(response)

    discount = GPU_COST_DISCOUNT_BY_ROOM.get(room.name, 1)

    cost = duration * GPU_COST_PER_SECOND * discount

    usage_log(c.responsible_human, t0, duration, service, model_name, agent.name, room.name, input_count, output_count, cost, "")

    await portal.remove_response(resp)

    logger.debug("response: %r", response)

    agent_names = list(c.agents.names())
    history_messages = list(bb_lib.lines_to_messages(c.history))
    all_people = conductor.participants(history_messages)
    people_lc = list(map(str.lower, set(agent_names + all_people)))

    response = chat.trim_response(response, c.args, agent.name, people_lc=people_lc)
    response = chat.fix_response_layout(response, agent)

    if agent.get("code_wrap_output"):
        response = "```\n\t" + response.strip() + "\n\t```"

    if invitation:
        tidy_response = invitation.strip() + "\t" + response.strip()
    else:
        tidy_response = response

    # TODO accept attachments from model

    logger.debug("tidy response: %r", tidy_response)

    logger.debug("Applying output filters, response before:\n%s", tidy_response)
    tidy_response = filters.apply_filters_out(agent, tidy_response)
    logger.debug("Applying output filters, response after:\n%s", tidy_response)

    return tidy_response
