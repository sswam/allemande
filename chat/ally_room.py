#!/usr/bin/env python3-allemande

"""Allemande chat rooms library"""

from pathlib import Path
import os
import re
import shutil
import subprocess
import io
import logging
import enum
from typing import Any
from stat import S_IFMT, S_IFREG, S_IFDIR, S_IROTH, S_IWOTH, S_IFLNK, S_IWGRP, S_IRGRP, S_IWUSR, S_IRUSR
import asyncio
from datetime import datetime
from dataclasses import dataclass

from deepmerge import always_merger
import aiofiles

from settings import EXTENSION, ROOMS_DIR, ADMINS, MODERATORS, PATH_HOME, PATH_USERS, MAX_CONTEXT, MAX_IMAGES, MAX_TEMP, MAX_NAME_LENGTH
from util import backup_file, tree_prune, tac, sanitize_pathname, sanitize_filename, safe_join, ee
from bb_lib import load_chat_messages, save_chat_messages, message_to_text, ChatMessage
from ally.cache import cache  # type: ignore # pylint: disable=wrong-import-order
import filters
import video_compatible  # type: ignore  # pylint: disable=wrong-import-order
import ally_stt


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


image_extensions = ["jpg", "jpeg", "png", "gif", "svg", "webp", "avif", "heic"]
convert_image_extensions = ["heic"]
convert_image_to_extension = "jpg"
audio_extensions = ["mp3", "ogg", "wav", "flac", "aac", "m4a"]
video_extensions = ["mp4", "webm", "ogv", "avi", "mov", "flv", "mkv"]


class Access(enum.Enum):  # pylint: disable=too-few-public-methods
    """Access levels for a room, file, or directory."""

    NONE = 0
    READ = 1
    WRITE = 2
    READ_WRITE = 3
    MODERATE = 4
    MODERATE_READ_WRITE = 7
    ADMIN = 15


class Room:
    """A chat room object."""

    def __init__(self, name: str | None = None, path: Path | str | None = None, file: bool = False):
        """Create a room object."""
        if path:
            assert name is None
            self.path = Path(path)
            self.name = path_to_name(self.path.with_suffix(""))
        else:
            self.name = name
            ext = "" if file else EXTENSION
            self.path = name_to_path(name + ext)
        self.parent = self.path.parent

        # TODO can a disallowed user create directories in this way?
        self.parent.mkdir(parents=True, exist_ok=True)
        self.parent_url = Path("/", self.name).parent

    def touch(self):
        """Touch / poke a room."""
        self.path.touch()

    def append(self, text):
        """Append text to a room."""
        with self.path.open("a", encoding="utf-8") as f:
            f.write(text)

    def exists(self):
        """Check if a room exists."""
        return self.path.exists()

    def write(self, user: str | None, content: str, raw: bool=False) -> None:
        """
        Write a message to a room.
        We don't convert to HTML here, a follower process does that.
        """
        access = self.check_access(user).value
        if not access & Access.WRITE.value:
            raise PermissionError(f"You are not allowed to post to this room: {self.name}, user: {user}")

        options = self.get_options(user)

        # allow specifying a different speaker user with "=speaker: message"
        # or via room options: users.[user].name
        match = re.match(r'^=(.*?):\s(.*)', content, flags=re.DOTALL)
        if match:
            user = user + "=" + match.group(1).strip()
            content = match.group(2).strip()
            logger.info("  as alias (1) %s", user)
        else:
            alias = options.get("users", {}).get(user, {}).get("name")
            if alias:
                user = user + "=" + alias.strip()
                logger.info("  as alias (2) %s", user)

        # support narration by moderators
        if content.startswith("-- ") and access & Access.MODERATE.value == Access.MODERATE.value:
            user = None
            content = content[3:]

        # strip trailing whitespace from each line
        content = "\n".join(line.rstrip() for line in content.rstrip().splitlines())

        if content == "":
            # touch the markdown_file, to poke some attention
            self.touch()
            return

        user_tc: str | None = None

        if user and user == user.lower():
            user_tc = user.title()
        else:
            user_tc = user

        if options.get("hide_user"):
            user_tc = None

        #         # timestamps option
        #         if options.get("timestamps"):
        #             now = datetime.now()
        #             timestamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
        #             human_time = now.strftime("%Y-%m-%d %H:%M:%S")
        #             content = f"""<time datetime="{timestamp}">{human_time}</time>{content}"""

        if not raw:
            # run filters on user output (i.e. post)
            content = filters.apply_user_filters_out(user, content)

        message = {"user": user_tc, "content": content}

        text = message_to_text(message) + "\n"

        self.append(text)

    async def clear(self, user, op="clear", backup=True):
        """Clear a room."""
        access = self.check_access(user).value
        #         if not self.path.exists():
        #             return
        if self.path.exists() and not self.path.is_file():
            raise FileNotFoundError("Room not found.")
        #        empty = self.path.stat().st_size == 0

        is_private = self.name.startswith(user+"/")  # hacky, should use some permission

        # remove .r recap files
        if op in ["archive", "clear"]:
            if not access & Access.MODERATE.value == Access.MODERATE.value:
                raise PermissionError(f"You are not allowed to {op} this room: {self.name}, user: {user}")
            for file in self.path.parent.glob(f"{self.name}.*.r"):
                file.unlink(missing_ok=True)

        if op == "archive":
            # run room-archive script with room name
            # TODO in Python
            # options = self.get_options(user)
            # logger.info("archive options: %r", options)
            result = subprocess.run(["room-archive", self.name], check=True, capture_output=True, text=True)
            room_archived_path = result.stdout.strip()
            logger.info("room_archived_path: %r", room_archived_path)
            if room_archived_path:
                # Append -@Summaries to file, to trigger the summaries tool
                room_archived = Room(path=room_archived_path)
                room_archived.write("root", "-@Summaries")
        elif op == "rotate":
            raise NotImplementedError("Room rotation is not implemented yet.")
            # run room-rotate script with room name
            # TODO in Python, archive half, keep half. Media?
            # subprocess.run(["room-rotate", self.name], check=True)
        elif op == "clear":
            if not is_private:
                raise PermissionError(f"You are not allowed to {op} this room: {self.name}, user: {user}")
            if backup:
                backup_file(str(self.path))
            # If there is a base file, copy it to the room
            # e.g. foo.bb => foo.bb.base
            # else, truncate the file
            # The template can be foo.bb.base or .foo.bb.base
            template_file_1 = self.path.with_suffix(".bb.base")
            template_file_2 = template_file_1.parent / ("." + template_file_1.name)
            for template_file in (template_file_1, template_file_2):
                if template_file.exists():
                    shutil.copy(template_file, self.path)
                    break
            else:
                # self.path.write_text("")
                self.path.unlink(missing_ok=True)
            self.path.with_suffix(".log").unlink(missing_ok=True)
        elif op == "clean":
            await self.clean(user)
        elif op == "render":
            if not access & Access.MODERATE.value == Access.MODERATE.value:
                raise PermissionError(f"You are not allowed to re-render this room: {self.name}, user: {user}")
            content = self.path.read_text(encoding="utf-8")
            await overwrite_file(user, self.name + EXTENSION, content, delay=0.2, noclobber=False)
        else:
            raise ValueError(f"Unknown operation: {op}")

    async def undo(self, user, n=1, backup=True, delay: float = 0.2):
        """Remove the last n messages from a room."""
        # Messages are delimited by blank lines, and the file should end with a blank line.
        if n <= 0:
            return

        access = self.check_access(user).value
        if n > 1 and not access & Access.ADMIN.value == Access.ADMIN.value:
            raise PermissionError(f"You are not allowed to undo multiple messages in this room: {self.name}, user: {user}")

        if not access & Access.MODERATE.value == Access.MODERATE.value:
            raise PermissionError(f"You are not allowed to undo messages in this room: {self.name}, user: {user}")

        count_bytes = 0
        for line in tac(self.path, binary=True, keepends=True):
            if line == b"\n":
                n -= 1
            if n < 0:
                break
            count_bytes += len(line)

        if backup:
            self.backup()

        with open(self.path, "a+b") as f:
            logger.debug("undo truncating file %s", self.path)
            logger.debug("undo truncate %d bytes", count_bytes)
            logger.debug("current file size: %d", f.tell())
            f.truncate(f.tell() - count_bytes)

        if delay:
            await asyncio.sleep(delay)

    def backup(self):
        """Backup a room."""
        backup_file(str(self.path))

    def last(self, n=1):
        """Get the last n messages from a room."""
        if n <= 0:
            return []

        messages = []
        message = ""
        for line in tac(self.path, binary=False, keepends=True):
            if line == "\n" and message:
                messages.append(message)
                message = ""
            if line == "\n":
                n -= 1
            else:
                message = line + message
            if n < 0:
                break
        else:
            if message:
                messages.append(message)

        return list(reversed(messages))

    async def clean(self, user, backup=True):
        """Clean up the room, removing specialist messages"""
        access = self.check_access(user).value
        if not access & Access.MODERATE.value == Access.MODERATE.value:
            raise PermissionError(f"You are not allowed to clean this room: {self.name}, user: {user}")
        messages = load_chat_messages(self.path)
        # TODO don't hard-code the agent names!!!
        # TODO it would be better to do this as a view
        exclude = ["Illu", "Pixi", "Atla", "Chaz", "Brie", "Morf", "Pliny", "Sia", "Sio", "Summar", "Summi"]
        narrators = ["Nova", "Jily", "Hily", "Yoni", "Poni", "Coni", "Boni", "Bigi", "Pigi", "Dily", "Wili", "Bboy", "Coci", "Basp", "Ilus", "Irus"]

        messages = [msg for msg in messages if msg.user not in exclude]

        # remove player messages that start with invoking a specialist
        specialists = set(exclude + narrators)
        name_pattern = re.compile(f'^({"|".join(map(re.escape, specialists))})(,|$)')
        messages = [msg for msg in messages if not name_pattern.match(msg.content)]

        # convert narrator messages to narrative
        for msg in messages:
            if msg.user in narrators:
                msg.user = None

        output = io.StringIO()
        save_chat_messages(messages, output, mode="w")
        await overwrite_file(user, self.name + EXTENSION, output.getvalue(), backup=backup)

    def check_access(self, user: str | None, agent_check: bool = False) -> Access:
        """Check access for a user."""
        return check_access(user, self.name + EXTENSION, agent_check)

    def find_resource_file(self, ext, name=None, create=False, try_room_name=True, try_without_extension=False) -> str|None:
        """Find a resource file for the chat room.
        Tries to find the file in the following order:
        1. room_name.ext
        2. .room_name.ext
        3. room_name_without_number.ext (if applicable)
        4. .room_name_without_number.ext (if applicable)
        5. specified_name.ext (if name provided)
        6. .specified_name.ext (if name provided)
        7. specified_name (if name provided and try_without_extension=True)
        8. .specified_name (if name provided and try_without_extension=True)

        If name starts with '/', the path will be relative to ROOMS_DIR.
        """
        parent = self.path.parent
        stem = self.path.stem
        possible_paths = []

        # Handle absolute paths (relative to ROOMS_DIR)
        if name and name.startswith('/'):
            parent = Path(ROOMS_DIR)
            name = name[1:]

        # Collect all possible paths
        if try_room_name:
            possible_paths.append(parent / f"{stem}.{ext}")
            possible_paths.append(parent / f".{stem}.{ext}")

            # Check stem without number
            stem_no_num = re.sub(r"-\d+$", "", stem)
            if stem_no_num != stem:
                possible_paths.append(parent / f"{stem_no_num}.{ext}")
                possible_paths.append(parent / f".{stem_no_num}.{ext}")

        if name:
            # Try with extension first
            possible_paths.append(parent / f"{name}.{ext}")
            possible_paths.append(parent / f".{name}.{ext}")

        # Then try without extension if requested
        if name and try_without_extension:
            possible_paths.append(parent / name)
            possible_paths.append(parent / f".{name}")

        # Try each path in order
        for path in possible_paths:
            if path.exists():
                return str(path)

        # If create flag is True, return the first non-hidden path even if it doesn't exist
        if create and possible_paths:
            # Find first non-hidden path without number (should include extension when creating)
            for path in possible_paths:
                if path.name.startswith('.') or re.search(r"-\d+$", path.stem):
                    continue
                return str(path)

        return None

    def find_agent_resource_file(self, ext, agent_name=None):
        """Find a resource file for the agent and chat room."""
        parent = self.path.parent
        stem = self.path.stem
        resource = parent / (stem + "." + agent_name + "." + ext)
        if not resource.exists():
            stem_no_num = re.sub(r"-\d+$", "", stem)
            if stem_no_num != stem:
                resource = parent / (stem_no_num + "." + agent_name + "." + ext)
        if not resource.exists():
            resource = parent / (agent_name + "." + ext)
        if not resource.exists():
            resource = None
        return str(resource) if resource else None

    def get_options(self, user) -> dict:
        """Get the options for a room."""
        access = self.check_access(user).value
        if not access & Access.READ.value:
            raise PermissionError(f"You are not allowed to get options for this room: {self.name}, user: {user}")
        if self.path.is_symlink():
            target = self.path.resolve().relative_to(ROOMS_DIR)
            target = Path(str(target).replace("$USER", user))
            if target.suffix == EXTENSION:
                target = target.with_suffix("")
            room2 = Room(str(target))
            access = room2.check_access(user).value
            if not access & Access.READ.value:
                raise PermissionError(f"You are not allowed to get options for this room: {self.name}, user: {user}")
            return {"redirect": str(target)}
        options_file = self.find_resource_file("yml", "options")
        options = {}
        if options_file:
            try:
                options = cache.load(options_file) or {}
            except Exception as e:
                logger.error("Error loading options file %s: %s", options_file, e)

        # validate on load
        validate_options(options)

        return options

    def set_options(self, user, new_options):
        """Set the options for a room."""
        access = self.check_access(user).value
        if not access & Access.MODERATE.value == Access.MODERATE.value:
            raise PermissionError(f"You are not allowed to set options for this room: {self.name}, user: {user}")
        options_file = self.find_resource_file("yml", "options", create=True)

        if not options_file:
            raise FileNotFoundError("Options file not found.")

        # validate new options
        validate_options(new_options)

        # access control for mission option: user setting the mission must have access to the resolved mission file
        # It's a bit wack, because it could resolve to a different file later. But good enough I guess.
        mission_new = new_options.get("mission")
        if mission_new:
            mission_file = self.find_resource_file("m", mission_new, try_room_name=False)
            if not mission_file:
                logger.warning("set_options: mission not resolved: %s", mission_new)
                del new_options["mission"]
            elif not check_access(user, mission_file).value & Access.READ.value:
                logger.warning("set_options: mission access denied: %s", mission_new)
                del new_options["mission"]

        logger.debug("options file: %s", options_file)
        options = cache.load(options_file) or {}
        logger.debug("old options: %r", options)
        logger.debug("new options: %r", new_options)

        # otherwise they double up
        if "mediator" in new_options:
            new_options["mediator"] = []

        always_merger.merge(options, new_options)  # modifies options
        logger.debug("merged options: %r", options)

        # validation to remove old bad options
        validate_options(options)

        options = tree_prune(options)
        logger.debug("pruned options: %r", options)
        cache.save(options_file, options)

    def get_last_room_number(self, user: str) -> str:
        """Get the last room number."""
        access = check_access(user, str(self.parent)+"/").value
        if not access & Access.READ.value:
            raise PermissionError(f"You are not allowed to get the last room number: {self.name}, user: {user}")

        # chop off any number
        name = self.name
        name = re.sub(r"-\d+$", "", name)

        # chop off trailing slash for folders
        name = name.rstrip("/")
        # TODO what happens with top dir?

        path = name_to_path(name)
        basename = path.name

        # list files in parent
        files = list(path.parent.glob(f"{basename}*{EXTENSION}"))

        # cut off room dir and extension
        files = [f.stem for f in files]

        # only this room and its numbered pages
        files = [f for f in files if f == basename or f.startswith(basename + "-")]

        # cut off room name
        files = [re.sub(rf"^{re.escape(basename)}-?", "", f) or "-1" for f in files]

        # convert to integers
        files = [int(f) for f in files if re.match(r'[0-9]+$', f)]

        # find the maximum
        last = max(files, default=-1)

        last = "" if last == -1 else str(last)

        return last

    def get_messages(self, user: str) -> list[ChatMessage]:
        """Get messages in a list"""
        access = self.check_access(user).value
        if not access & Access.READ.value == Access.READ.value:
            raise PermissionError(f"You are not allowed to read this room: {self.name}, user: {user}")
        messages = load_chat_messages(self.path)
        return messages


def option_limit_range(options, key, low, high, frac=False):
    val = options.get(key)
    if val in ["", None]:
        return
    if not (isinstance(val, int) or (frac and isinstance(val, float))):
        del options[key]
        return
    if low is not None:
        val = max(val, low)
    if high is not None:
        val = min(val, high)
    options[key] = val


def option_limit_length(options, key, max_length):
    val = options.get(key)
    if val in ["", None]:
        return
    if not isinstance(val, str):
        del options[key]
        return
    options[key] = val[:max_length]


def validate_options(options):
    if "agents" in options:
        for _a, ao in options["agents"].items():
            option_limit_range(ao, "context", 0, MAX_CONTEXT)
            option_limit_range(ao, "images", 0, MAX_IMAGES)
            option_limit_range(ao, "lines", 0, None)
            option_limit_range(ao, "temp", 0, MAX_TEMP, frac=True)
            option_limit_length(ao, "art_model", MAX_NAME_LENGTH)

    if "users" in options:
        for _u, uo in options["users"].items():
            option_limit_length(uo, "name", MAX_NAME_LENGTH)

    option_limit_length(options, "artist", MAX_NAME_LENGTH)
    option_limit_length(options, "writer", MAX_NAME_LENGTH)


def check_access(user: str | None, pathname: Path | str, agent_check: bool = False) -> Access:
    """Check if the user has access to the path, and log the access."""
    if isinstance(pathname, Path):
        pathname = str(pathname)
    try:
        access, _reason = _check_access_2(user, pathname, agent_check)
    except PermissionError as _e:
        access, _reason = Access.NONE, "PermissionError"
    logger.debug("check_access: User: %s, pathname: %s, Access: %s, Reason: %s", user, pathname, access, _reason)

    # experiment: allow anyone who can write to moderate
    if access.value & Access.WRITE.value:
        access = Access(access.value | Access.MODERATE_READ_WRITE.value)

    return access


@dataclass
class FileStatus:
    exists: bool
    is_file: bool
    is_symlink: bool
    is_dir: bool
    stats: os.stat_result | None


def _get_file_status(path: Path) -> FileStatus:
    try:
        stats = path.lstat()
        exists = True
        is_dir = S_IFMT(stats.st_mode) == S_IFDIR
        is_file = S_IFMT(stats.st_mode) == S_IFREG
        is_symlink = S_IFMT(stats.st_mode) == S_IFLNK
    except FileNotFoundError:
        exists = False
        stats = None
        is_dir = False
        is_file = True
        is_symlink = False

    file_status = FileStatus(exists, is_file, is_symlink, is_dir, stats)

    # logger.info("_get_file_status: %s %r", path, file_status)

    return file_status


def _check_access_2(user: str | None, pathname: str, agent_check: bool = False) -> tuple[Access, str]:
    """
    Check if the user has access to the path
    Returns a tuple of (Access, reason)
    """
    pathname = _normalize_pathname(pathname)
    is_dir = pathname.endswith("/") or pathname == ""

    if result := _check_path_validity(pathname):
        return result

    path, dir_path = _setup_paths(pathname, is_dir)
    access_conf, users, agent_names = _load_configurations(pathname, path, dir_path, agent_check)

    user = user.lower() if user is not None else None
    logger.debug("check_access: User: %s, pathname: %s, Path: %s", user, pathname, path)

    if result := _check_special_access(user, pathname):
        return result

    if result := _check_user_specific_access(user, pathname, access_conf):
        return result

    file_status = _get_file_status(path)
    if not file_status.exists and file_status.is_dir:
        return Access.NONE, "dir_not_found"

    if user and (result := _check_symlink_access(user, path, file_status.is_symlink)):
        return result

    if result := _check_moderator_and_user_access(
        user, pathname, file_status, access_conf, agent_names
    ):
        return result

    if result := _check_root_access(pathname, file_status):
        return result

    # Check parent directories' execute permissions
    if result := _check_parent_dirs_executable(path):
        return result

    if result := _check_shared_folder_access(
        dir_path, file_status.exists, file_status.is_dir, access_conf, user
    ):
        return result

    # logger.info("path %r st_mode %o", path, file_status.stats.st_mode if file_status.stats else None)
    return _check_default_public_access(file_status.stats.st_mode)


def _check_parent_dirs_executable(path: str) -> tuple[Access, str] | None:
    """
    Check if all parent directories up to root have execute permission for others.
    Returns None if all directories are executable, otherwise returns (Access.NONE, reason).
    """
    current_path = Path(path)
    top_path = Path(ROOMS_DIR).resolve()

    # Start from the parent directory and move up to root
    while current_path != current_path.parent and current_path.resolve() != top_path:
        try:
            stats = current_path.parent.stat()
            # Check if others have execute permission (0o1 = execute bit)
            if not bool(stats.st_mode & 0o1):
                return Access.NONE, "parent_dir_not_executable"
        except (PermissionError, FileNotFoundError):
            return Access.NONE, "parent_dir_access_denied"

        current_path = current_path.parent

    return None


def _load_users_and_agents(pathname: str, path: Path, agent_check: bool = False) -> tuple[list[str], list[str], set[str]]:
    """Load users and agent lists, handle overlapping names"""
    users = cache.load(str(PATH_USERS)).strip().split("\n")
    agent_names = read_agents_lists(path)
    overlapping_names = set(agent_names).intersection(set(users))

    if overlapping_names:
        logging.warning(f"Found overlapping agent and user names: {', '.join(sorted(overlapping_names))}")

    if not agent_check:
        agent_names = list(set(agent_names) - set(users))
    return users, agent_names, overlapping_names


def _check_path_validity(pathname: str) -> tuple[Access, str] | None:
    """Validate pathname and create safe path"""
    if sanitize_pathname(pathname) != pathname:
        return Access.NONE, "invalid_path_hidden_or_not_sanitized"

    try:
        _ = safe_join(Path(ROOMS_DIR), Path(pathname))
    except ValueError:
        return Access.NONE, "invalid_path"
    return None


def _check_special_access(user: str | None, pathname: str) -> tuple[Access, str] | None:
    """Check for admin, moderator, and denied access"""
    if user in ADMINS:
        return Access.ADMIN, "admin"

    if user in MODERATORS and pathname == "":
        return Access.MODERATE_READ_WRITE, "moderator"

    return None


def _check_user_specific_access(user: str | None, pathname: str, access_conf: dict) -> tuple[Access, str] | None:
    """Check user-specific access rules"""
    if user in access_conf.get("deny", []):
        return Access.NONE, "deny"

    if (user is not None and
        (pathname == user or
        pathname.startswith(f"{user}/"))):
        return Access.ADMIN, "user_dir"

    if user is not None and re.match(rf"{user}\.[a-z]+$", pathname, flags=re.IGNORECASE):
        return Access.ADMIN, "user_top"

    return None


def _check_symlink_access(user: str, path: Path, is_symlink: bool) -> tuple[Access, str] | None:
    """Check symlink-specific access rules"""
    if is_symlink:
        try:
            target = path.resolve().relative_to(ROOMS_DIR)
            target = Path(str(target).replace("$USER", user))
        except ValueError:
            return None
        except FileNotFoundError:
            return Access.NONE, "broken_symlink"

        if target and not check_access(user, str(target)).value & Access.READ.value:
            return Access.NONE, "symlink_target unreadable"
    return None


def _check_moderator_and_user_access(user: str | None, pathname: str, file_status: FileStatus, access_conf: dict, agent_names: list[str]) -> tuple[Access, str] | None:
    """Check moderator and regular user access rules"""
    if user in MODERATORS and not "/" in pathname and (file_status.is_file or file_status.is_symlink):
        return Access.MODERATE_READ_WRITE, "moderator_top"

    writable = not file_status.exists or file_status.stats.st_mode & S_IWUSR

    if not writable or "write" in access_conf:
        user_access = Access.READ
    else:
        user_access = Access.READ_WRITE

    if writable and user in access_conf.get("write", []):
        user_access = Access.READ_WRITE

    if access_conf.get("allow_agents") and user in agent_names:
        agent_access = Access.READ_WRITE if writable else Access.READ
        return agent_access, "allow_agents"

    if user in access_conf.get("allow", []):
        return user_access, "allow"
    elif "allow" in access_conf:
        return Access.NONE, "not in allow"

    return None


def _normalize_pathname(pathname: str) -> str:
    if pathname == "/":
        return ""
    if pathname == ROOMS_DIR:
        return ""
    if pathname.startswith(ROOMS_DIR + "/"):
        return pathname[len(ROOMS_DIR) + 1:]
    return pathname


def _setup_paths(pathname: str, is_dir: bool) -> tuple[Path, Path]:
    path = safe_join(Path(ROOMS_DIR), Path(pathname))
    dir_path = path if is_dir else path.parent
    return path, dir_path


def _load_configurations(pathname: str, path: Path, dir_path: Path, agent_check: bool = False) -> tuple[dict, list, list]:
    access_conf = load_config(dir_path, "access.yml")
    users, agent_names, _ = _load_users_and_agents(pathname, path, agent_check)
    return access_conf, users, agent_names


def _check_root_access(pathname: str, file_status: FileStatus) -> tuple[Access, str] | None:
    if pathname == "":
        return Access.READ, "root"
    if not "/" in pathname and (file_status.is_file or file_status.is_symlink):
        access = Access.READ.value

        # Only allow write if owner writable
        if file_status.stats is None or file_status.stats.st_mode & S_IWUSR:
            access |= Access.WRITE.value

        return Access(access), "user_root_file"
    return None


def _check_shared_folder_access(
        dir_path: Path, exists: bool, is_dir: bool, access_conf: dict, user: str
) -> tuple[Access, str] | None:
    """Check access for shared public writable folders"""
    try:
        user_access = Access.READ
        if "write" not in access_conf or user in access_conf.get("write"):
            user_access = Access.READ_WRITE

        dir_stat = dir_path.lstat()
        if not is_dir and dir_stat.st_mode & S_IWGRP:
            return user_access, "shared_public_writable"
        if not exists:
            return user_access, "new_file"
    except FileNotFoundError:
        return Access.NONE, "dir_not_found"
    return None


def _check_default_public_access(mode: int) -> tuple[Access, str]:
    """Check default public access based on file mode"""
    access = Access.NONE.value

    # Only allow read if world readable
    if mode & S_IROTH:
        access |= Access.READ.value

    # Only allow write if world writable
    if mode & S_IWOTH:
        access |= Access.WRITE.value

    return Access(access), "shared_public"


def load_config(dir_path: Path, filename: str, check_hidden=True) -> dict[str, Any]:
    """Load YAML configuration from files."""
    if filename.startswith("."):
        check_hidden = False

    # list of folders from dir_path up to ROOMS_DIR
    rel_path = dir_path.relative_to(ROOMS_DIR)
    folders = [rel_path] + list(rel_path.parents)
    # Go top-down from ROOMS_DIR to the folder containing the file
    config_all = {}

    for folder in reversed(folders):
        # Check regular file
        config_path = ROOMS_DIR / folder / filename
        hidden_config_path = ROOMS_DIR / folder / f".{filename}"

        paths_to_check = [config_path]
        if check_hidden:
            paths_to_check.append(hidden_config_path)

        logger.debug("load_config: checking: %r", paths_to_check)

        for path in paths_to_check:
            if not path.exists():
                continue
            config = cache.load(path)
            logger.debug("  loaded config: %s: %r", path, config)
            if config is None:
                continue
            if config.get("reset"):
                logger.debug("  reset config_all")
                config_all = config
            else:
                # We only merge at the top level
                config_all.update(config)
                logger.debug("  updated config_all: %r", config_all)
    return config_all


def read_agents_dict(path, include_human=False) -> dict:
    """Read the agents dict from a file."""
    if not path.exists():
        return {}
    agents_dict = cache.load(path)
    if not isinstance(agents_dict, dict):
        raise ValueError("Invalid agents dict")

    agents = {k.lower(): v for k, v in agents_dict.items()}

    if not include_human:
        agents = { k: v for k, v in agents.items() if v.get("type") != "human" }

    return agents


def read_agents_dicts(path, include_human=False) -> dict:
    """Read and merge agents dicts from a path up to the top directory, with deeper dirs taking precedence."""
    top_dir = Path(os.environ["ALLEMANDE_ROOMS"])

    room_dir = path
    # if not a dir, go to parent
    if not room_dir.is_dir():
        room_dir = room_dir.parent
    if top_dir != room_dir and top_dir not in room_dir.parents:
        raise ValueError(f"Invalid room directory: {room_dir}")

    # Collect dirs from room up to top
    dirs = []
    current = room_dir
    while True:
        dirs.append(current)
        if current == top_dir:
            break
        current = current.parent

    # Process from top down (global first, then top_dir, then closer dirs),
    # so deeper dirs take precedence by overwriting
    agents = read_agents_dict(top_dir / ".agents_global.yml", include_human=include_human)
    for d in reversed(dirs):
        agents.update(read_agents_dict(d / ".agents.yml", include_human=include_human))

    return agents


def read_agents_lists(path, include_human=False) -> list[str]:
    """Read the de-duplicated list of agent names from a path up to the top directory."""
    return list(read_agents_dicts(path, include_human=include_human).keys())


# pylint: disable=too-many-arguments, too-many-positional-arguments
async def overwrite_file(user: str | None, file: str, content: str, backup: bool = True, delay: float = 0.2, noclobber: bool = False, remove_empty=False):
    """Overwrite a file with new content."""
    logger.warning("overwrite_file: %s", file)
    path = str(name_to_path(file))
    file = None  # be safe
    logger.warning("  path: %s", path)
    access = check_access(user, path).value
    if not access & Access.WRITE.value:
        raise PermissionError(f"You are not allowed to overwrite this file: user: {user}, path: {path}, access: {access}")
    exists = Path(path).exists()
    if exists and Path(path).is_dir():
        raise ValueError(f"Cannot overwrite a directory: {path}")
    if exists and noclobber:
        raise ValueError(f"File already exists, will not overwrite: {path}")
    if backup:
        backup_file(path)
    if path.endswith(".bb"):
        html_path = path[:-3] + ".html"
        logger.warning("  html_file: %s", html_path)
        if Path(html_path).exists():
            # We unlink the HTML file to trigger a full rebuild of the HTML
            os.unlink(html_path)
        # We unlink the .bb file before writing, to avoid triggering an AI response to an edit
        try:
            os.unlink(path)
        except FileNotFoundError:
            pass
        if delay:
            await asyncio.sleep(delay)
    with open(path, "w", encoding="utf-8") as f:
        f.write(content)
    # if the file is now empty, remove it (optional)
    if remove_empty and not content:
        os.unlink(path)


def move_file(user, source, dest, clobber=False, mode="move"):
    """Move a file to a new location."""
    source_path = name_to_path(source)
    dest_path = name_to_path(dest)
    access = check_access(user, source_path).value
    if not access & Access.WRITE.value:
        raise PermissionError(f"You are not allowed to move this file: user: {user}, path: {source_path}, access: {access}")
    access = check_access(user, dest_path).value
    if not access & Access.WRITE.value:
        raise PermissionError(f"You are not allowed to move to this location: user: {user}, path: {dest_path}, access: {access}")
    if not clobber and dest_path.exists() and dest_path.stat().st_size != 0:
        raise ValueError(f"Destination already exists: {dest_path}")

    # hack: if moving to a folder, the user would have to be able to write to a file within the proposed destination folder
    if dest.endswith("/"):
        dest_example_file = dest_path / ("chat" + EXTENSION)
        access = check_access(user, dest_example_file).value
    if not access & Access.WRITE.value:
        raise PermissionError(f"You are not allowed to write to this location: user: {user}, path: {dest}, access: {access}")

    try:
        # move html files for chat rooms too
        # should I move config files too? not right now
        if source_path.suffix == EXTENSION and dest_path.suffix == EXTENSION:
            source_html = source_path.with_suffix(".html")
            dest_html = dest_path.with_suffix(".html")
            if source_html.exists():
                # ok to overwrite the html file
                if mode == "move":
                    shutil.move(source_html, dest_html)
                elif mode == "copy":
                    shutil.copy(source_html, dest_html)
                else:
                    raise ValueError(f"Unknown mode: {mode}")

        if mode == "move":
            shutil.move(str(source_path), str(dest_path))
        elif mode == "copy":
            if source_path.is_dir():
                shutil.copytree(str(source_path), str(dest_path), dirs_exist_ok=clobber)
            else:
                shutil.copy(str(source_path), str(dest_path))
    except (shutil.Error, OSError) as e:
        raise PermissionError(f"Error moving file: {e}") from e


def name_to_path(name: str) -> Path:
    """Convert a filename under ROOMS_DIR to a path."""
    name = sanitize_pathname(name)
    assert isinstance(name, str)
    assert not name.startswith("/")
    assert not name.endswith("/")
    return Path(ROOMS_DIR) / name


def path_to_name(path: Path) -> str:
    """Convert a path to a filename relative to ROOMS_DIR."""
    return path.relative_to(ROOMS_DIR).as_posix()


def relname_to_path(relname: str, room: Room) -> tuple[Path, str]:
    """Convert a filename relative to room to a path."""
    if relname.startswith("/"):
        path = Path(ROOMS_DIR) / relname[1:]
    else:
        path = (room.path.parent / relname)
        # Resolve '..' and '.' components without following symlinks
        path = Path(os.path.normpath(path))
    return path, path_to_name(path)


def safe_path_for_local_file(file: str, url: str) -> tuple[str, str]:
    """Resolve a local file path, ensuring it's safe and within the rooms directory."""
    room = Room(path=Path(file))
    if url.startswith("/"):
        path2 = Path(url[1:])
    else:
        path2 = (Path(room.name).parent) / url
    safe_path = safe_join(Path(ROOMS_DIR), path2)
    rel_path = safe_path.relative_to(Path(ROOMS_DIR))
    safe_path_s = str(safe_path)
    rel_path_s = str(rel_path)
    if url.endswith("/"):
        safe_path_s += "/"
        rel_path_s += "/"
    return safe_path_s, rel_path_s


# pylint: disable=too-many-arguments, too-many-positional-arguments, too-many-locals, too-many-branches, too-many-statements
async def upload_file(room_name, user, filename, file=None, alt=None, to_text=""):
    """Upload a file to a room."""
    # enable upload to a folder
    if room_name.endswith("/"):
        room_name += "chat"

    room = Room(name=room_name)

    if not room.check_access(user).value & Access.WRITE.value:
        raise PermissionError("You are not allowed to upload files to this room.")

    name = sanitize_filename(os.path.basename(filename))

    # replace bad characters in name, especially ) which messes with markdown for images
    name = re.sub(r"[ ()]", "_", name)

    stem, ext = os.path.splitext(name)

    # support temporary upload for STT without audio pass-through
    temp_upload = "stt" in to_text and "pass" not in to_text

    if temp_upload:
        stem = "." + stem

    i = 1
    suffix = ""
    while True:
        name = stem + suffix + ext
        file_path = room.parent / name
        if not file_path.exists():
            break
        i += 1
        suffix = "_" + str(i)

    # TODO track which user uploaded which files?

    url = (room.parent_url / name).as_posix()

    # logger.info("Uploading %s to %s by %s: file_path=%s url=%s", name, room.name, user, file_path, url)

    await save_uploaded_file(filename, str(file_path), file=file)

    task = None

    ext = ext.lower().lstrip(".")

    # Handle image format conversion if needed
    if ext in convert_image_extensions:
        name = stem + suffix + "." + convert_image_to_extension
        new_image_path = str(room.parent / name)
        await convert_image_format(str(file_path), new_image_path)
        # Update URL and extension for new format
        url = (room.parent_url / name).as_posix()
        ext = convert_image_to_extension

    if ext in image_extensions:
        medium = "image"
    elif ext in audio_extensions:
        medium = "audio"
    elif ext in video_extensions:
        # webm can be audio or video
        result = await video_compatible.check(file_path)
        if result["video_codecs"]:
            medium = "video"
        else:
            medium = "audio"
        def recode_task():
            return video_compatible.recode_if_needed(file_path, result=result, replace=True)
        task = recode_task
    else:
        medium = "file"

    relurl = name

    # view options for PDFs
    append = ""
    if ext == "pdf":
        append = "#toolbar=0&navpanes=0&scrollbar=0"
    url += append
    relurl += append

    # convert to text if wanted
    try:
        # if to_text and medium in ("audio", "video"):
        if to_text and medium == "audio":
            alt = await ally_stt.convert_audio_to_text(file_path)
        elif to_text and medium == "image":
            alt = await image_to_text.convert_image_to_text(file_path)  # TODO image_to_text
        else:
            alt = alt or stem
    except Exception as e:  # pylint: disable=broad-except
        logger.error("Error converting to text: %r, %r, %r", medium, file_path, e)
        alt = ""

    if temp_upload or (to_text and medium == "audio" and alt == ""):
        file_path.unlink()

    # alt text
    alt = re.sub(r"\s+", " ", alt)

    logger.info("upload: medium: %s, to_text: %s", medium, to_text)

    # markdown to embed or link to the file
    if medium == "image":
        alt = ee(alt, quote=False)
        markdown_tag = f"![{alt}]({relurl})"
    elif medium == "audio" and to_text:
        markdown_tag = ee(alt, quote=False)
        logger.info("speech to text: alt: %s", alt)
        if alt and not temp_upload:
            markdown_tag += " " + av_element_html("audio", stem, relurl, controls=False)
    elif medium == "audio":
        if temp_upload:
            markdown_tag = ""
        else:
            markdown_tag = av_element_html("audio", alt, relurl)
    elif medium == "video":
        markdown_tag = av_element_html("video", alt, relurl)
    else:
        alt = ee(alt, quote=False)
        markdown_tag = f"[{alt}]({relurl})"

    return name, url, medium, markdown_tag, task


async def save_uploaded_file(from_path, to_path, file=None):
    """Save an uploaded file."""
    if not file:
        shutil.move(from_path, to_path)
        return
    chunk_size = 64 * 1024
    async with aiofiles.open(to_path, "wb") as ostream:
        while chunk := await file.read(chunk_size):
            await ostream.write(chunk)


async def convert_image_format(from_path: str, to_path: str) -> int:
    """Convert image to another format."""
    try:
        process = await asyncio.create_subprocess_exec(
            'convert', from_path, to_path,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE
        )
        _, stderr = await process.communicate()
        if process.returncode != 0:
            logger.error("convert_image_format failed: %s", stderr.decode().strip())
        return process.returncode
    except Exception as e:
        logger.error("convert_image_format exception: %s", e)
        return 1


def av_element_html(tag, label, url, controls=True):
    """Return an audio or video element."""

    controls_attr = " controls" if controls else ""
    return f'<{tag} src="{ee(url)}"{controls_attr}></{tag}>'
    # return f'<{tag} aria-label="{ee(label)}" src="{ee(url)}"{controls_attr}></{tag}>'
