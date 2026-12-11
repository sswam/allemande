import { Output, WebMOutputFormat, BufferTarget, EncodedAudioPacketSource, EncodedPacket } from 'https://cdn.jsdelivr.net/npm/mediabunny@latest/+esm';

let config = null;  // set to modules.config early in init
const embed = window.parent !== window.self;

const ROOMS_URL =
  location.protocol + "//" + location.host.replace(/^chat\b/, "rooms");
const SITE_URL =
  location.protocol + "//" + location.host.replace(/^.*?\./, "") + "/";
const MAX_ROOM_NUMBER = 9999;
const EXTENSION = ".bb";
const CONFIRM_ARCHIVE = false;
let START_URL = "/start.html";
let PRIVATE_ROOM = ""; // will be updated below
const HOLD_ALT = false;
const SIMPLE_MODE_ENABLE = false;

const $head = $("head");
const $body = $("body");
const $room = $id("room");
const $content = $id("content");
const $math_input = $id("math_input");
const $messages_iframe = $id("messages_iframe");
const $title = $("title");
const $inputrow = $id("inputrow");
const $edit = $id("view_edit");
const $auto = $id('mod_auto');
const $messages_overlay = $id("messages_overlay");
const simple_mode_allowed = false;

let messages_iframe_src = null;
let user_nsfw = false;
let is_private = false;
let room_nsfw = false;
let access_denied = false;
let icons;
let folder_reload = false;
let editing_message = null;
let editing_message_prev_content = null;

// const narrator = "Nova";
// const illustrator = "Illu";

const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
// const isFirefox = navigator.userAgent.includes('Firefox');
// const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
// const isOpera = /Opera|OPR\//.test(navigator.userAgent);
const iOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
const isMac = /Macintosh|MacIntel|MacPPC|Mac68K|MacOS/i.test(navigator.userAgent);
// const Alt = isOpera ? "Ctrl" : isMac ? "Option" : "Alt";
const Alt = isMac ? "Option" : "Alt";

async function detectIncognito() {
  if ('storage' in navigator && 'estimate' in navigator.storage) {
    const {quota} = await navigator.storage.estimate();
    return quota < 120000000;
  }
  return false;
}
const incognito = await detectIncognito();

/*
function confirm_except_iOS(message) {
  if (iOS) return true;
  return confirm(message);
}
*/

let lastMessageId = null;

let help_room, qa_room, help_url, qa_url;

const image_size_default = 6;
const font_size_default = 4;
let simple = false;

const VIEW_OPTIONS_DEFAULT = {
  beta_test: "simple2",
  update: 0,
  ids: 0,
  images: 1,
  reacts: 1,
  alt: 0,
  source: 1,
  details: 0,
  canvas: 0,
  toc: 1,
  clean: 0,
  columns: 0,
  compact: 0,
  history: 0,
  extra: 0,
  image_size: image_size_default,
  font_size: font_size_default,
  input_row_height: 72, // 48 // 32 // 72
  theme: "day",
  details_changed: true,
  highlight: 1,
  highlight_theme_light: "a11y-light",
  highlight_theme_dark: "a11y-dark",
  fullscreen: 0,
  advanced: 1,
  voice_all: 1,
  voice_stt: 0,
  voice_tts: 0,
  voice_vad: 0,
  voice_auto: 0,
  voice_pass_through: 0,
  voice_send: 0,
  voice_starred: 0,
  help: 0,
  embed: 0,
  dir_sort: "time",
  filter: null,
  edit_advanced: 0,
};

export let view_options = {};
function view_options_reset() {
  const preserve = {};
  const preserve_settings = ["theme", "source", "font_size", "image_size", "images", "highlight", "history", "dir_sort", "filter", "toc", "alt", "ids"];
  for (const key of preserve_settings) {
    if (view_options[key] !== undefined)
      preserve[key] = view_options[key];
  }
  view_options = { ...VIEW_OPTIONS_DEFAULT, ...preserve };
}
view_options_reset();

let mode_options = {
  select: 0,
};

let view_options_embed = {
  alt: 0,
  source: 3,
  details: 0,
  canvas: 0,
  toc: 1,
  clean: 0,
  columns: 0,
  compact: 0,
  history: 0,
  image_size: 10,
  input_row_height: 60,
  details_changed: true,
  fullscreen: 0,
  help: 0,
  embed: 1,
  advanced: 1,
};

// let tts_voice_options = [
//   'alloy',
//   'ash',
//   'ballad',
//   'coral',
//   'echo',
//   'fable',
//   'nova',
//   'onyx',
//   'sage',
//   'shimmer',
// ];

let view_image_size_delta = 1;
let view_font_size_delta = 1;

// beautiful fonts -----------------------------------------------------------

const beautiful_fonts = [
	['Playfair Display', 'serif', [400], 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700&display=swap'],
	['Quicksand', 'sans-serif', [300, 500], 'https://fonts.googleapis.com/css2?family=Quicksand:wght@300;500&display=swap'],
	['Dancing Script', 'cursive', [400], 'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@400;700&display=swap'],
	['Cormorant Garamond', 'serif', [300], 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;600&display=swap'],
	['Raleway', 'sans-serif', [200, 400], 'https://fonts.googleapis.com/css2?family=Raleway:wght@200;400&display=swap'],
	['Great Vibes', 'cursive', [400], 'https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap'],
	['Montserrat', 'sans-serif', [300], 'https://fonts.googleapis.com/css2?family=Montserrat:wght@300&display=swap'],
	['Josefin Sans', 'sans-serif', [300, 400], 'https://fonts.googleapis.com/css2?family=Josefin+Sans:wght@300;400&display=swap'],
];

async function load_beautiful_font() {
  const [name, family, weights, font_url] = fort(beautiful_fonts);
  const weight = fort(weights);
  await $style('beautiful-font', font_url);
  return `font-family: '${name}', ${family}; font-weight: ${weight};`
}

// background image ----------------------------------------------------------

const simple_welcome_show_background = true;

// function load_background_image(i) {
//
// }

const simple_welcome_1 = [
  "Welcome, $user. How can I help you today?",
  "Hey! What's on your mind?",
  "Good to see you, $user. Where shall we begin?",
  "Hi there, $user. I'm ready when you are.",
  "Welcome. What would you like to explore?",
];

const simple_welcome_2 = [
  "A blank canvas awaits. What shall we create?",
  "Every story needs a first line, $user. What's ours?",
  "Is there a thought you'd like to untangle today?",
  "Shall we follow a thread of curiosity, $user?",
  "What if we built something new?",
  "Have an idea looking for a spark, $user?",
  "Let's chart a new course. Where are we headed?",
  "What problem could we look at from a different angle, $user?",
  "Is there a world you'd like to imagine with me?",
  "The stage is set. What's the scene?",
];

const simple_welcome_3 = [
  "Feeling lyrical? We could write a poem or a song.",
  "Shall we sketch out a scene with words and see what comes to life, $user?",
  "Have a number to crunch or an equation to solve?",
  "How about a bit of humor? We could trade jokes or write a short comedy sketch.",
  "Shall we map out an idea or visualize some data, $user?",
  "Thinking about a new character? We can invent their story together.",
  "Want to untangle some logic, $user? We could work through some code.",
  "Curious what's happening in the world? We can discuss the latest events.",
  "Have a big idea, $user? Let's brainstorm some possibilities.",
  "Ready for an adventure? We could begin a roleplaying story.",
];

let welcome_message;

async function welcome() {
  // count how many visits in local storage
  // shuffle based on same seed each time, to avoid repetition
  let visit = +localStorage.getItem("visits");
  let seed = localStorage.getItem("seed") ?? (Math.random() * 2147483647) % 2147483647;
  localStorage.setItem("seed", seed);
  localStorage.setItem("visits", visit + 1);
  if (!simple)
    return;
  const rand = srand(seed);
  const m1 = shuf([...simple_welcome_1], rand)[visit % simple_welcome_1.length];
  const m2 = shuf([...simple_welcome_2], rand)[visit % simple_welcome_2.length];
  const m3 = shuf([...simple_welcome_3], rand)[visit % simple_welcome_3.length];

  for (let i = 0; i < visit; i++)
    rand();

  welcome_message = m1;
  if (incognito || visit >= 5)
    if (rand() < 0.5)
      welcome_message = m2;
  if (incognito || visit >= 15)
    if (rand() < 0.5)
      welcome_message = m3;

  const name = user.replace(/\b./g, c => c.toUpperCase());
  welcome_message = welcome_message.replace(/\$user/g, name);

  const css_text = await load_beautiful_font();
  // console.log("font css:", css_text);
  const $welcome = $id("welcome");
  $welcome.style.cssText = css_text;
  // console.log("welcome:", $welcome);

  $welcome.classList.add("invisible");
  $welcome.innerText = welcome_message;
  await $wait(500);
  $welcome.classList.remove("invisible");

  // console.log("welcome:", $welcome);

  // we send the welcome message as narrative with first message, if room is simple.empty
}


// simple messages to keep the conversation going
const random_message = [
  "ok",
  "okay",
  "sure",
  "yes",
  "Okay",
  "I see",
  "I understand",
  "I agree",
  "that's right",
  "that's true",
  "I know",
  "that's interesting",
  "I like that",
  "I love that",
  "what happened next?",
  "I'm listening",
  "tell me more",
  "*listens*",
  "*nods*",
  "*smiles*",
  "go on",
  "and then?",
  "what happened?",
  "what's next?",
  "wow",
  "please continue",
  "tell me more",
];

let VERSION;
export let DEBUG = true;

export let room;
export let type;
export let user;
let admin = false;
let dev = false;
let early = false;
let controls = "input_main";
let top_controls = "top_main";
let view = "messages";
let notify_status = [null, null];

let room_ready = false;
let theme;
let last_users = [];

const ADMIN = "admin";
const DEFAULT = "default";

// developer functions -------------------------------------------------------

const real_console_log = console.log;

function set_debug(debug) {
  DEBUG = debug;
  console.log = DEBUG ? real_console_log : () => {};
  active_set("debug", DEBUG);
}

function setup_dev_early() {
  dev = config.DEVS.includes(user);
  early = config.EARLY.includes(user);
  if (dev)
    $body.classList.add("dev");
  // else
  //   DEBUG = false;
  if (early)
    $body.classList.add("early");
  set_debug(DEBUG);
  $on($id("debug"), "click", () => set_debug(!DEBUG));
}

// send a message ------------------------------------------------------------

function set_content(content, allow_undo) {
  if (allow_undo) {
    content_replace(content);
  } else {
    $content.value = content;
  }
  message_changed();
}

async function send_form_data(formData) {
  active_inc("send");

  const response = await fetch("/x/post", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error("send failed");
  }

  const data = await response.json();

  if (data.error) {
    throw new Error(data.error);
  }

  return data;
}

async function send(ev, prepend, button) {
  if (ev)
    ev.preventDefault();

  button = button || "send";

  if (await get_file_type($room.value) !== "room") {
    flash($id(button), "error");
    return;
  }

  auto_play_back_off();

  // if shift or ctrl is pressed, change the active count
  // TODO this is weird, especially adding to it, maybe don't?  Just shift-click could clear it.
  // could be useful to block auto-play though... ???
  if (ev && ev.shiftKey)
    return active_inc(button);
  if (ev && ev.ctrlKey)
    return active_dec(button);

  // if alt is pressed, send an empty message (poke)
  if (ev && ev.altKey)
    return await poke();

  const formData = new FormData();
  formData.append("op", "post");
  formData.append("room", room);
  const message = $content.value;
  set_content("");

  if (editing_message !== null) {
    prepend = `<ac edit="${editing_message}">` + (prepend||"");
  }

  if (prepend) {
    formData.append("content", prepend + message);
  } else {
    formData.append("content", message);
  }

  try {
    await send_form_data(formData);
  } catch (err) {
    console.error(err.message);
    set_content(message);
    error(button);
  }

  $content.placeholder = "";

  if (editing_message !== null)
    edit_message_cancel();
}

async function artist(ev) {
  if (ev)
    ev.preventDefault();
  await invoke_agent($id("opt_artist").value, "artist", "Please make an image prompt, but NO chat for this one!");
}

async function writer(ev) {
  if (ev)
    ev.preventDefault();
  await invoke_agent($id("opt_writer").value, "writer");
}

async function invoke_agent(name, button, prompt) {
  if ($content.value) {
    let message = `+@${name}, `;
    if (prompt)
      message += `${prompt} `;
    return await send(null, message, button);
  } else {
    let message = prompt ? `+@${name}, ${prompt}` : `-@${name}`;
    try {
      return await send_text(message);
    } catch (err) {
      console.error(err.message);
      error(button);
    }
  }
}

// could use alt to toggle nsfw or 2ndary artist perhaps

// const prompt = "@+image";
// if (ev && ev.altKey || $content.value == "") {
//   return await send_text("-@+image");
// }
// return await send_text("@+image " + $content.value);


async function send_text(text) {
  const formData = new FormData();
  formData.append("room", $room.value);
  formData.append("content", text);
  await send_form_data(formData);
}

async function poke(ev) {
  if (ev)
    ev.preventDefault();
  await send_text("");
}

function clear_content(ev) {
  if (ev)
    ev.preventDefault();
  set_content("");
}

function focus_content_on_pc() {
  // show a backtrace of this function being called
  // const err = new Error();
  // const stack = err.stack.split("\n").slice(1).map(line => line.trim());
  // console.log("focus_content_on_pc", stack);

  if (!isMobile)
    focus_content();
}

function focus_content() {
  $content.focus();
}

export async function send_random_message() {
  const message = random_message[Math.floor(Math.random() * random_message.length)];
  await send_text(message);
}

export async function send_continue(n) {
  // nth from the end of the last_users array
  n = n || 1;
  if (n > last_users.length) return;
  const message = "-@" + last_users[last_users.length - n];
  await send_text(message);
}


// error indicator for buttons -----------------------------------------------

async function flash($el, className, count = 1) {
  for (let i = 0; i < count; i++) {
    $el.classList.add(className);
    await $wait(300);
    $el.classList.remove(className);
    if (i < count - 1) await $wait(300);
  }
}

export async function error(id) {
  const $e = $id(id);
  if (!$e)
    return;
  await flash($e, "error");
}

// active indicator for buttons ----------------------------------------------

const active_counts = {};
const active_max_class = 20;

function active_get(id) {
  let count = active_counts[id] || 0;
  if (!count && $id(id).classList.contains("active")) {
    count = active_counts[id] = count = 1;
  }
  return count;
}

export function active_set(id, new_count) {
  if (new_count === undefined) {
    new_count = 1;
  }
  new_count = +new_count;
  let count = active_get(id);
  const $el = $id(id);
  if (count != 0)
    $el.classList.remove(`active-${Math.min(count, active_max_class)}`);
  count = active_counts[id] = new_count;
  if (count == 0) {
    $el.classList.remove("active");
  } else {
    $el.classList.add("active");
    $el.classList.add(`active-${Math.min(count, active_max_class)}`);
  }
}

function active_add(id, delta, max) {
  let count = active_get(id) + delta;
  if (max !== undefined) {
    count = Math.min(count, max);
  }
  // constrains > 0 for now
  count = Math.max(count, 0);
  active_set(id, count);
}

function active_inc(id, max) {
  active_add(id, 1, max);
}

function active_dec(id) {
  active_add(id, -1);
}

export function active_reset(id) {
  active_set(id, 0);
}

function active_toggle(id) {
  const active = active_get(id) ? 0 : 1;
  active_set(id, active);
  return active;
}

// new chat message ----------------------------------------------------------

function new_chat_message(message) {
  // console.log("new_chat_message");
  if (!at_end)
    active_set("scroll_end_2");
  auto_play_back_off();
  const message_user_lc = message.user?.toLowerCase();
  if (message_user_lc != user) {
    active_dec("send");
    if (message.user) {
      // This doesn't quite work right, perhaps we don't receive the messages in order?
      // remove any existing entry
      last_users = last_users.filter(u => u != message.user);
      last_users.push(message.user);
      if (last_users.length > 10)
        last_users.shift();
    }
  }
  // FIXME some issue where it's null sometimes...
  lastMessageId = message.lastMessageId;
  // console.log("new_chat_message", lastMessageId);
  // $body.classList.toggle("empty", lastMessageId === null);
  $body.classList.remove("empty");
}

// insert text ---------------------------------------------------------------

function content_insert(text, pos) {
  textarea_insert($content, text, pos);
}

function content_replace(text) {
  textarea_replace($content, text);
}

function textarea_insert(textarea, text, pos) {
  if (pos == -1)
    pos = textarea.value.length;
  if (pos !== undefined)
    textarea.setSelectionRange(pos, pos);
  textarea.focus();
  document.execCommand('insertText', false, text);
  message_changed();
}

function textarea_replace(textarea, text) {
  textarea.focus();
  textarea.select();
  document.execCommand('delete', false);
  document.execCommand('insertText', false, text);
  message_changed();
}

// insert tabs and indent ----------------------------------------------------

function content_insert_tab(ev) {
  textarea_indent($content, ev.shiftKey);
}

function edit_indent(ev) {
  textarea_indent($edit, ev.shiftKey);
}

function edit_dedent(ev) {
  textarea_indent($edit, true);
}

function edit_auto_indent(ev) {
//  ev.preventDefault();
  const textarea = ev.target;
  if (textarea == $edit && editor_file.endsWith(".yml"))
    edit_auto_indent_yaml(textarea)
  else
    edit_auto_indent_chat(textarea)
  return true;
}

function get_line_indent_yaml(line) {
  const match = line.match(/^((?:  )*)/);
  return match ? match[1] : '';
}

function edit_auto_indent_yaml(textarea) {
  const { value, selectionStart, selectionEnd } = textarea;

  // Get the start of the selection (selected text will be replaced by textarea_insert)
  const start = Math.min(selectionStart, selectionEnd);

  // Split all lines to find previous, current, and next lines
  const lines = value.split('\n');

  // Find which line index the cursor is on
  let charCount = 0;
  let currentLineIndex = 0;
  for (let i = 0; i < lines.length; i++) {
    const lineLength = lines[i].length + 1; // +1 for the '\n'
    if (charCount + lineLength > start) {
      currentLineIndex = i;
      break;
    }
    charCount += lineLength;
  }

  // Get indents of previous, current, and next lines (if they exist)
  const indents = [];

  if (currentLineIndex > 0) {
    indents.push(get_line_indent_yaml(lines[currentLineIndex - 1]));
  }

  indents.push(get_line_indent_yaml(lines[currentLineIndex]));

  if (currentLineIndex < lines.length - 1) {
    indents.push(get_line_indent_yaml(lines[currentLineIndex + 1]));
  }

  // Use the largest indent (by length)
  const indent = indents.reduce((a, b) => a.length >= b.length ? a : b, '');

  // Insert newline + largest indent
  // Do this after the newline is naturally inserted, so the textarea can scroll.
  setTimeout(() => textarea_insert(textarea, indent), 0);
}

function edit_auto_indent_chat(textarea) {
  const { value, selectionStart, selectionEnd } = textarea;

  // Get the start of the selection (selected text will be replaced by textarea_insert)
  const start = Math.min(selectionStart, selectionEnd);

  // Get the text before the cursor/selection-start to determine current line's indent
  const textBefore = value.substring(0, start);

  // Find the beginning of the current line
  const lineStart = textBefore.lastIndexOf('\n') + 1;
  const currentLine = textBefore.substring(lineStart);

  // Count total number of tabs in the current line
  const tabCount = (currentLine.match(/\t/g) || []).length;
  const indent = '\t'.repeat(tabCount);

  // Insert newline + same indent
  // textarea_insert(textarea, '\n' + indent);
  // Do this after the newline is naturally inserted, so the textarea can scroll.
  setTimeout(() => textarea_insert(textarea, indent), 0);
}

function textarea_indent(textarea, dedent = false) {
  const ind = textarea == $edit && editor_file.endsWith(".yml") ? "  " : "\t";
  const indlen = ind.length;
  // If no selection, handle single tab insertion/removal
  textarea.focus();
  if (textarea.selectionStart === textarea.selectionEnd) {
    if (dedent) {
      // For shift-tab with no selection, remove previous tab if it exists  // FIXME not ideal
      const pos = textarea.selectionStart;
      if (pos >= indlen && textarea.value.slice(pos - indlen, pos) === ind) {
        setRangeText(textarea, '', pos - indlen, pos);
        textarea.selectionStart = textarea.selectionEnd = pos - indlen;
      }
    } else {
      // For tab with no selection, insert a tab at caret
      setRangeText(textarea, ind, textarea.selectionStart, textarea.selectionEnd);
      const newPos = textarea.selectionStart;
      textarea.selectionStart = textarea.selectionEnd = newPos;
    }
    return;
  }

  // Save initial selection
  const selStart = textarea.selectionStart;
  const selEnd = textarea.selectionEnd;

  // Get the text content
  const text = textarea.value;

  // Find start of first line
  let blockStart = selStart;
  while (blockStart > 0 && text[blockStart - 1] !== '\n') {
    blockStart--;
  }

  // Find end of last line
  let blockEnd = selEnd;
  while (blockEnd < text.length && text[blockEnd] !== '\n') {
    blockEnd++;
  }
  // Do not include the trailing newline

  // Split the selected block into lines
  const selectedText = text.slice(blockStart, blockEnd);
  const lines = selectedText.split('\n');

  // Process each line
  const processedLines = [];
  if (dedent) {
    // Remove one tab if it exists at the start
    for (const line of lines) {
      if (line.startsWith(ind)) {
        processedLines.push(line.slice(indlen));
      } else if (line.startsWith('\t')) {
        processedLines.push(line.slice(1));
      } else if (line.startsWith('    ')) {
        processedLines.push(line.slice(4));
      } else if (line.startsWith('  ')) {
        processedLines.push(line.slice(2));
      } else if (line.startsWith(' ')) {
        processedLines.push(line.slice(1));
      } else {
        processedLines.push(line);
      }
    }
  } else {
    for (const line of lines) {
      // Add a tab
      processedLines.push(ind + line);
    }
  }

  // Join the lines back together
  const newText = processedLines.join('\n');

  // Replace the text
  setRangeText(textarea, newText, blockStart, blockEnd);

  // Calculate new selection positions
  const deltaLength = newText.length - (blockEnd - blockStart);
  const newSelStart = selStart + (selStart > blockStart ? deltaLength : 0);
  const newSelEnd = selEnd + deltaLength;

  // Restore selection
  textarea.setSelectionRange(newSelStart, newSelEnd);
}

function setRangeText(textarea, newText, blockStart, blockEnd) {
  textarea.focus();

  // Store original selection
  const selStart = textarea.selectionStart;
  const selEnd = textarea.selectionEnd;

  // console.log(selStart, selEnd);

  // Make the replacement
  textarea.setSelectionRange(blockStart, blockEnd);
  const oldText = textarea.value.slice(blockStart, blockEnd);
  document.execCommand('insertText', false, newText);

  // Calculate how the replacement affected positions
  const lengthDiff = newText.length - (blockEnd - blockStart);

//   console.log(oldText, newText);
//   console.log(oldText.length, newText.length);
//   console.log(lengthDiff);

  // Restore selection, adjusting for text length changes
  const adjustedStart = selStart < blockStart ? selStart :
            selStart > blockEnd ? selStart + lengthDiff :
            blockEnd + lengthDiff;

  const adjustedEnd = selEnd < blockStart ? selEnd :
            selEnd > blockEnd ? selEnd + lengthDiff :
            blockEnd + lengthDiff;

//   console.log(selStart, selEnd);
//   console.log(blockStart, blockEnd);
//   console.log(adjustedStart, adjustedEnd);

  textarea.setSelectionRange(adjustedStart, adjustedEnd);
}

// handle message change -----------------------------------------------------

function rem_to_px(rem) {
  return rem * parseFloat(getComputedStyle(document.documentElement).fontSize);
}

function on_room_ready(fn, ...args) {
  if (room_ready)
    fn(...args);
  else
    add_hook("room_ready", () => fn(...args));
}

function message_changed(ev) {
  const $send = $id("send");
  $send.classList.toggle("okay", editing_message !== null);
  if (editing_message !== null) {
    $send.innerHTML = icons["edit_message_save"];
    setTitle($send, `update the message: ctrl+enter`);
  } else if ($content.value == "") {
    $send.innerHTML = icons["poke"];
    setTitle($send, `poke the chat: ${Alt}+enter`);
  } else {
    $send.innerHTML = icons["send"];
    setTitle($send, "send your message" + (simple ? "" : ": ctrl+enter"));
  }
  if (simple) {
    const old_flexBasis = $inputrow.style.flexBasis;
    $inputrow.style.flexBasis = "0";
    // read the var(--pad) * 2
    const pad = getComputedStyle(document.body).getPropertyValue("--pad");
    const pad_px = rem_to_px(parseFloat(pad));
    const new_height = $content.scrollHeight + pad_px;
    if (new_height != view_options.input_row_height) {
      view_options.input_row_height = new_height;
      on_room_ready(view_options_apply);
    } else {
      $inputrow.style.flexBasis = old_flexBasis;
    }
  }

  /*
  if (embed) {
    // make the send/poke button smaller
    const $send_icon = $("#send > svg");
    $send_icon.classList.add("i35");
    $send_icon.classList.remove("i40");
  }
  */

  // save input content to local storage for this room in case of page reload, etc
  save_content();
}

function save_content() {
  const content = $content.value;
  const key = "content_" + room;
  if (content) {
    localStorage.setItem(key, content);
  } else {
    localStorage.removeItem(key);
  }
}

export function restore_content() {
  // restore input content from local storage
  if ($content.value) {
    // console.log("content already present, not restoring");
    return;
  }
  const key = "content_" + room;
  // console.log("restoring content for", key);
  const content = localStorage.getItem("content_" + room);
  // console.log("restoring content:", content);
  if (content) {
    $content.value = content;
  } else {
    // console.log("no saved content to restore");
  }
}

function content_keydown(ev) {
  auto_play_back_off();
}

// change room ---------------------------------------------------------------

function messages_iframe_set_src(url) {
  // console.log("messages_iframe_set_src", url);
  // console.log("  current value", messages_iframe_src);
  if (url === messages_iframe_src) {
    // console.log("  already same src")
    return;
  }
  $messages_iframe.contentWindow.location.replace(url);
  messages_iframe_src = url;
  room_ready = false;
}

function help_iframe_set_src(url) {
  $id("help-frame").contentWindow.location.replace(url);
}

function reload_messages() {
  reload_page();
  // because the following does not work reliably...
  // clear_messages_box();
  // setTimeout(() => set_room(), 1);
}

export function clear_messages_box() {
  messages_iframe_set_src("about:blank");
}

async function get_file_type(name) {
  if (name.match(/\/$/))                                    // ends with /
    return "dir";
  else if (name.match(/(^|\/)access.yml$/))                 // .yml access control
    return "access";
  else if (name.match(/(^|\/)agents\/.*\.yml$/))            // .yml under agents dir
    return "agent";
  else if (name.match(/\.yml$/))                            // other .yml
    return "options";
  else if (name.match(/\.[^\/]*$/) && await check_cannot_edit(name))  // has an extension, not editable
    return "media";
  else if (name.match(/\.[^\/]*$/))                         // has an extension, editable
    return "file";
  else
    return "room";                                // no extension
}

export async function set_room(room_new, no_history) {
  // check if room_new was passed
  if (room_new === undefined) {
    $room.value = $room.value.trim();
    room_new = $room.value;
  }

  // check if we're already in the room
  if (room === room_new) {
    // console.log("already in room", room);
    active_reset("room_ops_move");
    active_reset("room_ops_copy");
    focus_content_on_pc();
    return;
  }

  $messages_iframe.setAttribute("scrolling", "no");

  if (editing_message !== null) {
    edit_message_cancel();
  }

  // fix top-level dir not in lower case
  if (room_new.includes("/")) {
    const top_dir = room_new.split("/")[0].toLowerCase();
    if (!room_new.startsWith(top_dir + "/"))
      room_new = top_dir + room_new.slice(top_dir.length);
  }

  is_private = room_new.startsWith(user + "/");
  room_nsfw = room_new.startsWith("nsfw/") || (user_nsfw && is_private);

  $body.classList.toggle("private", is_private);
  $body.classList.toggle("nsfw_zone", room_nsfw);
  $id("mod_clear").classList.toggle("hidden", !is_private);

  // check if we're moving / copying a room or file
  if (active_get("room_ops_move") || active_get("room_ops_copy")) {
    const mode = active_get("room_ops_move") ? "move" : "copy";
    if (room_new = await move(room, room_new, mode)) {
      active_reset("room_ops_move");
      active_reset("room_ops_copy");
      // continue browsing to the new name, will do a reload unfortunately
    } else {
      // move / copy was rejected
      $room.value = room;
      error(`room_ops_${mode}`);
      // stay in move / copy mode
      select_room_basename();
      return;
    }
  }

//  if (view === "view_edit" && type == "dir" && !edit_close()) {
//    // reject browsing to a directory if we have unsaved changes in the editor
  if ((view === "view_edit" || view === "view_edit_agent") && !await edit_close()) {
    // reject browsing if we have unsaved changes in the editor
    $room.value = room;
    history.forward();  // typically we would get here from the back button?  and this doesn't hurt if not
    error("room");
    return;
  }

  type = await get_file_type(room_new);

  if (type != "room")
    $body.classList.remove("empty");

  room = $room.value = room_new;
  set_title_hash(room, no_history);
  $id("nav").href = location.pathname + location.hash;

  if (!room) {
    clear_messages_box();
    return;
  }

  const get_options_notify_only = type != "room";
  try {
    await get_options(get_options_notify_only);  // can throw if access denied
  } catch (err) {
    console.error("get_options failed", err);
    await setup_all_link_buttons();
    return;
  }

  notify_show_status();

  // who();

  access_denied = false;

  await setup_all_link_buttons();
  setup_admin();

  nsfw_zone_room_changed();

  remove_current_room_from_notifications();

  // if (view === "view_edit" && !edit_changed()) {
  //   // just change room, exit the editor
  //   view = "messages";
  if (view === "view_edit") {
    editor_file = room_new;
    if (type == "room")
      editor_file += EXTENSION;
    editor_text_orig = null;
  } else if (type == "file" || type == "access" || type == "agent" || type == "options") {
    // start editing the file
    await edit(room_new);
  }

  if (view === "view_edit" || view === "view_edit_agent") {
    view_options_apply();
  } else {
    reset_ui();
    // if (view_options.advanced)
    //   set_top("top_scroll");
  }

  if (type == "room" || type == "dir") {
    let param_append = "";
    if (type == "dir" && folder_reload) {
      folder_reload = false;
      const now = Date.now();
      param_append = "&_=" + now;
    }

    messages_iframe_set_src(room_url() + "?stream=1" + param_append);

    // console.log("set_room, calling check_for_updates");
    check_for_updates();
  } else if (type == "media") {
    // media, e.g. PDF, just view
    messages_iframe_set_src(room_url());
    $messages_iframe.removeAttribute("scrolling");
    set_controls("input_media");
  }
}

function room_url() {
  // const type = await get_file_type(room);
  let url = ROOMS_URL + "/" + room;
  if (type == "room") {
    url += ".html";
  }
  return url;
}

async function setup_all_link_buttons() {
//  setup_help_links();
  setup_user_button();
  await setup_nav_buttons(); // also sets access_denied
  show_room_privacy();
}

function show_room_privacy() {
  const $privacy = $id("privacy");
  if (access_denied && simple)
    return go_home();
  if (access_denied) {
    $privacy.innerHTML = icons["access_denied"];
    setTitle($privacy, "denied");
    clear_messages_box();
  } else if (is_private) {
    $privacy.innerHTML = icons["access_private"];
    setTitle($privacy, "private");
  } else {
    $privacy.innerHTML = icons["access_public"];
    setTitle($privacy, "public");
  }

  if (is_private) {
    $privacy.href = "/" + query_to_hash(config.PUBLIC_ROOM);
  } else {
    $privacy.href = "/" + query_to_hash(user + "/chat");
  }
}

/*
function setup_help_links() {
  const show_nsfw = room.startsWith("nsfw/") && !access_denied;
  const $help_links = $id("help-widget-links");
  show("intro_link", !show_nsfw);
  show("intro_link_nsfw", show_nsfw);
  show("guide_nsfw", show_nsfw);
}
*/

// move, copy or delete a room or file ---------------------------------------

function move_mode(mode) {
  if (typeof mode === "object")
    mode = null;
  mode = mode || "move";
  // button was clicked, toggle move mode
  if (active_toggle(`room_ops_${mode}`)) {
    select_room_basename();
  } else {
    focus_content_on_pc();
  }
}

function copy_mode() {
  return move_mode("copy");
}

async function media_delete() {
  if ((view === "view_edit" || view === "view_edit_agent"))
    return await edit_clear();
  if (!await Prompts.confirm("Delete this file?")) return false;

  const formData = new FormData();
  formData.append("room", room);
  formData.append("op", "clear");
  formData.append("file", 1);

  const my_error = async (error_message) => {
    console.error(error_message);
    await error(`media_delete`);
  };

  const response = await fetch("/x/clear", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    return await my_error(`${op} failed`);
  }

  const data = await response.json();

  if (data.error) {
    return await my_error(data.error);
  }

  if (history.length > 1)
    history.back();
  else
    nav_up();
}

async function move(source, dest, mode) {
  const source_type = await get_file_type(source);
  if (source_type == "dir" && !dest.match(/\/$/))
    dest += "/";
  if (dest.endsWith(EXTENSION)) {
    dest = dest.slice(0, -EXTENSION.length);
  }
  const dest_type = await get_file_type(dest);
  if (source_type != dest_type) {
    return false;
  }

  const dest_name_to_return = dest;

  // console.log("dest_name_to_return", dest_name_to_return);

  // add extension to room names
  if (source_type == "room") {
    source += EXTENSION;
    dest += EXTENSION;
  }

  // remove trailing / from directories
  if (source_type == "dir") {
    source = source.replace(/\/$/, "");
    dest = dest.replace(/\/$/, "");
  }

  // call the server to do the move
  const formData = new FormData();
  formData.append("source", source);
  formData.append("dest", dest);
  formData.append("mode", mode);

  const my_error = async (error_message) => {
    console.error(error_message);
    await error(`move`);
    return false;
  };

  const response = await fetch("/x/move", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    return await my_error("move failed");
  }
  return dest_name_to_return;
}

// send a message to the room iframe -----------------------------------------

function send_to_room_iframe(message) {
  on_room_ready(() => {
    $messages_iframe.contentWindow.postMessage(message, ROOMS_URL);
  })
}

function send_to_help_iframe(message) {
  $id("help-frame").contentWindow.postMessage(message, config.ALLYCHAT_CHAT_URL);
}

// navigation ----------------------------------------------------------------

function nav_click(ev) {
  if (ev.button !== 0 || ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey)
    // let the browser do the default action, e.g. open this same page in another tab
    return true;
  ev.preventDefault();
  set_top_left("top_left_nav");
}

function nav_close_menu_on_normal_click(ev) {
  if (ev.button !== 0 || ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey)
    // leave the menu open on 'alternative' clicks
    return true;
  set_top_left();
  return true;
}

function nav_up(ev) {
  let new_room;
  if (room == "/") {
    new_room = config.PUBLIC_ROOM;
  } else if (room.match(/\/$/)) {
    new_room = room.replace(/[^\/]*\/$/, "");
    if (new_room == "") {
      new_room = "/";
    }
  } else {
    new_room = room.replace(/[^\/]+$/, "") || "/";
  }
  set_room(new_room);
}

/* copied from scroll.js */
const SCROLL_THRESHOLD = 24; // pixels from bottom to consider "at bottom"
function scroll_is_at_end($e) {
  return view_options.columns
    ? Math.abs($e.scrollWidth - $e.scrollLeft - $e.clientWidth) < SCROLL_THRESHOLD
    : Math.abs($e.scrollHeight - $e.scrollTop - $e.clientHeight) < SCROLL_THRESHOLD;
}

function scroll_home_end(ev, p) {
  ev.preventDefault();
  if(!editor_file) {
    send_to_room_iframe({ type: "scroll_home_end", p });
  } else {
    if (p == 2)
      p = scroll_is_at_end($edit) ? 0 : 1;
    $edit.scrollTop = p * $edit.scrollHeight;
    update_room_status({scroll_at_end: p});
    // TODO ugh!
  }
}

function scroll_pages(ev, d) {
  ev.preventDefault();
  if(!editor_file) {
    send_to_room_iframe({ type: "scroll_pages", d });
  } else
    $edit.scrollTop += d * $edit.clientHeight;
}

// pages ---------------------------------------------------------------------

function pages_click(ev) {
  if (ev.button !== 0 || ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey)
    // let the browser do the default action, e.g. open this same page in another tab
    return true;
  ev.preventDefault();
  set_top_left("top_left_pages");
}

// user info and settings ----------------------------------------------------

async function theme_loaded() {
  const $body = document.body;
  // console.log("theme_loaded");
  const theme_mode = getComputedStyle(document.documentElement).getPropertyValue("--theme-mode");
  // console.log("theme_mode", theme_mode);
  if (theme_mode == "dark") {
    $body.classList.add("dark");
    $body.classList.remove("light");
//    $body.setAttribute("theme", "dark");
  } else {
    $body.classList.add("light");
    $body.classList.remove("dark");
//    $body.setAttribute("theme", "light");
  }
}

function load_theme() {
  const now = Date.now();  /* XXX this is not ideal */
  const $old_link = $id("theme");
  const $new_link = $old_link.cloneNode();
  if (theme) {
    $new_link.href = "/themes/" + theme + ".css?_=" + now;
  } else {
    $new_link.href = "/users/" + user + "/theme.css?_=" + now;
  }
  $new_link.id = "theme";
  $on($new_link, "load", theme_loaded);
  $old_link.replaceWith($new_link);
}

async function load_user_files() {
  const user_dir = "/users/" + user;
//  const [_, userScript, nag_response] = await Promise.all([
//    $style("user_styles", user_dir + "/styles.css"),
  const [userScript, nag_response, notify_response] = await Promise.all([
    $import("user_script", user_dir + "/script.js"),
    fetch(user_dir + "/nag.html?" + Date.now()), // prevent caching
    fetch(user_dir + "/notifications.txt?" + Date.now()), // prevent caching
  ]);
  let nag = nag_response.ok ? await nag_response.text() : "";
  // title case
  let name = user.replace(/\b./g, c => c.toUpperCase());
  name = name.replace(/\..*/, "");
  nag = nag.replace(/\$USER\b/g, encode_entities(name));
  nag = nag.replace(/\$CONTACT\b/g, config.CONTACT);
  nag = nag.replace(/\$PATREON\b/g, config.PATREON);
  setup_system_message(nag);

  const notify = notify_response.ok ? await notify_response.text() : "";
  await setup_notifications(notify);

//  modules.user_script = userScript; // XXX isn't that automatic?
}

// hash change ---------------------------------------------------------------

let new_hash = "";
let new_title = "";

function query_to_title(query) {
  return query;
}

function query_encode(query) {
  return encodeURIComponent(query).replace(/%20/g, "+").replace(/%2F/g, "/");
}

function query_to_hash(query) {
  return "#" + query_encode(query);
}

function set_title_hash(query, no_history) {
  // console.log("set_title_hash", query);
  new_hash = query_to_hash(query);
  new_title = query_to_title(query);

  if (location.hash !== new_hash) {
    if (no_history) {
      // Replace current history entry without creating a new one
      location.replace('#' + new_hash.substring(1));
    } else {
      // Create new history entry (default behavior)
      location.hash = new_hash;
    }
  }

  $title.innerText = new_title;
}

async function on_hash_change() {
  $title.innerText = query_to_title(hash_to_room(location.hash));
  let h = location.hash;
  // console.log("on_hash_change", h, "vs", new_hash);
  if (h == "" || h == "#")
    return go_home();
  if (h == "#~")
    h = "#" + PRIVATE_ROOM;
  if (h == "#-" && h != new_hash)
    clear_messages_box();
  if (h != new_hash) {
    let query = hash_to_room(h);
    $room.value = query;
    // console.log("hash change to", query);
    set_room();
  }
}

function hash_to_room(hash) {
  let query = hash.replace(/\+|%20/g, " ");
  if (query.length)
    query = query.substr(1);
  // replace #.* with empty string
  query = decodeURIComponent(query);
  query = query.replace(/#.*/, "");
  return query;
}

function go_home() {
  // set_room(DEFAULT_ROOM);
  window.location.replace(START_URL);
}

function change_room() {
  if ($room === document.activeElement) {
    // check if selection covers entire input
    if ($room.selectionStart === 0 && $room.selectionEnd === $room.value.length) {
      go_home();
    } else {
      // select the entire input
      $room.select();
    }
  } else {
    select_room_basename();
  }
  return false;
}

function select_room_basename() {
  $room.focus();
  const value = $room.value;
  const lastSlashIndex = value.lastIndexOf('/');

  let start = 0;
  if (value.endsWith('/')) {
    // folder view, don't select the folder
    return;
    // // If ends with /, find the previous slash
    // const previousSlashIndex = value.lastIndexOf('/', lastSlashIndex - 1);
    // if (previousSlashIndex !== -1) {
    //   // If there's a previous slash, select from there to end
    //   start = previousSlashIndex + 1;
    // }
  } else if (lastSlashIndex !== -1) {
    // If there's a slash (not at the end), select from after it to end
    start = lastSlashIndex + 1;
  }
  $room.setSelectionRange(start, value.length);
}

function escape() {
  if (active_get("add_math"))
    return;
  if (view == "view_usage")
    return usage();
  if (editing_message !== null)
    return edit_message_cancel();

  set_fullscreen(0);

  // escape from the full-screen canvas! or any canvas
  if (view_options.canvas > 0) {
    view_options.canvas--;
    view_options_apply();
    return;
  }

  let acted = false;
  if (active_get("room_ops_move") || active_get("room_ops_copy")) {
    $room.value = room;
    active_reset("room_ops_move");
    active_reset("room_ops_copy");
    focus_content_on_pc();
    acted = true;
  }
  if (controls !== "input_main") {
    set_top_left();
    set_top();
    set_controls();
    set_view();
    acted = true;
  }
  if (!acted) {
    change_room();
  }
}

// room numbers --------------------------------------------------------------

function room_set_number(n) {
  let new_room;
  if (n === "") {
    new_room = room.replace(/-\d+$/, "");
    return new_room;
  }
  if (n < 0) {
    n = 0;
  }
  if (n > MAX_ROOM_NUMBER) {
    n = MAX_ROOM_NUMBER;
  }
  new_room = room.replace(/-\d+$|$/, "-" + n);
  return new_room;
}

function room_get_number() {
  if (room.endsWith("/"))
    return null;
  const match = room.match(/(\d+)$/);
  return match ? match[1] : -1;
}

/*
function room_random() {
  room_set_number(Math.floor(Math.random() * (MAX_ROOM_NUMBER + 1)));
}
*/

function room_next() {
  let num = room_get_number();
  if (num === null) {
    return null;
  } else {
    num = +num + 1;
  }
  return room_set_number(num);
}

function room_prev() {
  let num = room_get_number();
  if (num === null || num === -1) {
    return null;
  } else if (num === "0") {
    return room_set_number("");
  } else {
    num = +num - 1;
  }
  return room_set_number(num);
}

function room_first() {
  let num = room_get_number();
  if (num === null)
    return null;
  return room_set_number("");
}

async function room_last(i) {
  i = i || 0;
  // fetch the last number from the server
  const room_enc = query_encode(room);
  const response = await fetch(`/x/last?room=${room_enc}`);
  if (!response.ok)
    return null;
  const data = await response.json();
  if (data.error)
    return null;
  // console.log("room_last", data.last);
  if (i <= 0 && data.last === "")
    return room_set_number("");
  if (data.last === "")
    i -= 1;
  return room_set_number(+data.last + i);
}

// Keyboard shortcuts --------------------------------------------------------

export const shortcuts = {};

function shortcuts_clear() {
  shortcuts.global = {};
  shortcuts.message = {};
  shortcuts.room = {};
  shortcuts.filter = {};
  shortcuts.edit = {};
};

shortcuts_clear();

function shortcuts_to_dict(shortcuts) {
  const dict = {};
  for (const [key, fn, desc, admin, with_default] of shortcuts) {
    dict[key] = { fn, desc, admin, with_default };
  }
  return dict;
}

export function add_shortcuts(shortcuts, shortcuts_list) {
  Object.assign(shortcuts, shortcuts_to_dict(shortcuts_list));
}

function dispatch_shortcut(ev, shortcuts) {
  if (!ev.key)  // needed for input with datalist
    return;
  const key = ev.key.toLowerCase();
  if (key !== "alt" && ev.altKey)
    view_option_skip_alt = true;
  const combo = [
    ev.ctrlKey ? 'ctrl+' : '',
    ev.shiftKey ? 'shift+' : '',
    ev.altKey ? 'alt+' : '',
    ev.metaKey ? 'meta+' : '',
    key,
  ].join('');

  const shortcut = shortcuts[combo];

  if (shortcut?.admin && !admin) {
    return false;
  }

  if (shortcut && !ev.repeat) {
    if (!shortcut?.with_default)
      ev.preventDefault();
    shortcut.fn(ev);
    return true;
  }
  return false;
}

function setup_main_ui_shortcuts() {
  add_shortcuts(shortcuts.global, [
    ['escape', escape, 'Go back, change or leave room'],
  ]);

  add_shortcuts(shortcuts.message, [
    ['ctrl+enter', () => send(), 'Send message'],
  ]);

  // simple mode
  if (view_options.advanced < 0) {
    if (!isMobile) {
      add_shortcuts(shortcuts.message, [
        ['enter', () => send(), 'Send message'],
      ]);
    }
    // return;
    // will try with all shortcuts in simple mode too...
  }

  add_shortcuts(shortcuts.global, [
    ['ctrl+;', change_room, 'Change room'],
    ["ctrl+[", () => set_room(room_first()), "Go to first room"],
    ['ctrl+.', () => set_room(room_next()), 'Go to next room'],
    ['ctrl+,', () => set_room(room_prev()), 'Go to previous room'],
    ['ctrl+]', async () => set_room(await room_last()), 'Go to last room'],
    ['ctrl+\\', async () => set_room(await room_last(1)), 'Go beyond last room'],
  ]);

  add_shortcuts(shortcuts.message, [
    ['alt+enter', poke, 'Poke the chat'],
    ['alt+s', send, 'Send message'],
    ['alt+p', poke, 'Poke the chat'],
    ['alt+t', content_insert_tab, 'Insert tab'],
    ['shift+alt+t', content_insert_tab, 'Insert tab'],
    ['alt+backspace', clear_content, 'Clear content'],
    ['alt+u', nav_up, 'Browse up'],
    ['alt+i', view_images, 'View images'],
    ['alt+a', view_alt, 'View alt text'],
    ['shift+alt+c', view_clean, 'View clean'],
    ['alt+j', view_canvas, 'View canvas'],
    ['alt+f', view_fullscreen, 'View fullscreen'],
    ['shift+alt+m', add_math, 'Add math'],
    ['alt+m', move_mode, 'Move mode', ADMIN],
    ['alt+c', copy_mode, 'Copy mode', ADMIN],

    ['alt+z', undo, 'Undo last message', ADMIN],
    ['ctrl+alt+z', (ev) => undo(ev, true), 'Erase last message', ADMIN],
    ['alt+r', retry, 'Retry last action', ADMIN],
    ['ctrl+alt+r', (ev) => retry(ev, true), 'Retry last action', ADMIN],
    ['alt+x', clear_chat, 'Clear messages', ADMIN],
    ['shift+alt+a', archive_chat, 'Archive chat', ADMIN],
//    ['shift+alt+c', clean_chat, 'Clean up the room', ADMIN],
    ['shift+alt+e', () => edit(), 'Edit file', ADMIN],
//    ['alt+e', () => edit_my_last_message(), 'Edit your last message'], // couldn't get this working yet!
    ['alt+e', () => edit_last_message(), 'Edit last message'],
    ['shift+alt+h', rerender_html, 'Re-render HTML', ADMIN],
    ['alt+h', view_history, 'show history of deleted messages', ADMIN],

    ['alt+v', artist, 'Invoke the illustrator'],
    ['alt+n', writer, 'Invoke the narrator'],
    ['alt+/', () => invoke("anyone"), 'Invoke anyone randomly'],
    ['shift+alt+/', () => invoke("everyone"), 'Invoke everyone'],
    ['ctrl+alt+a', (ev) => content_insert("α"), 'Insert alpha: α'],
  ]);

  add_shortcuts(shortcuts.room, [
    ['enter', focus_content, 'Focus message input'],
    ['shift+alt+m', move_mode, 'Move mode', ADMIN],
    ['shift+alt+c', copy_mode, 'Copy mode', ADMIN],
  ]);

  // add_shortcuts(shortcuts.filter, [
  //   ['enter', filter_changed, 'Change image filter'],
  // ]);

  add_shortcuts(shortcuts.edit, [
    ['alt+t', edit_indent, 'Insert tab / indent'],
    ['shift+alt+t', edit_dedent, 'dedent'],
    ['enter', edit_auto_indent, 'newline', false, DEFAULT],
    ['escape', edit_close_back, 'Close edit'],
    ['ctrl+s', edit_save, 'Save edit'],
    ['ctrl+enter', edit_save_and_close, 'Save edit and close'],
    ['alt+z', edit_reset, 'Reset edit'],
    ['alt+x', edit_clear, 'Clear edit'],
    ['alt+m', move_mode, 'Move mode', ADMIN],
    ['alt+c', copy_mode, 'Copy mode', ADMIN],
  ]);
}

// handle messages from the messages iframe ----------------------------------

function handle_message(ev) {
		// FIXME, too much power for scripts in the room?
  if (embed && ev.origin == config.ALLYCHAT_CHAT_URL) {  /* TODO support other host sites */
    if (ev.data.type == "theme_changed")
      return set_theme(ev.data.theme);
    if (ev.data.type == "set_view_options") {
      delete ev.data.type;
      return set_view_options(ev.data);
    }
    if (ev.data.type == "op") {
      if (ev.data.op == "undo")
        return undo();
      if (ev.data.op == "retry")
        return retry();
      if (ev.data.op == "archive")
        return archive_chat();
      if (ev.data.op == "clear")
        return clear_chat();
    }
  }
  if (ev.origin != ROOMS_URL) {
    console.error("ignoring message from", ev.origin);
    return;
  }

  if (ev.data.type == "init") {
    messages_iframe_src = ev.data.src;
    return;
  }

  if (ev.data.type == "go_home")
    return go_home();

  if (ev.data.type == "new_message") {
    new_chat_message(ev.data.message);
    return;
  }

  // console.log("chat handle_message", ev.data);

  if (ev.data.type == "ready" && !room_ready) {
    // console.log("room ready");
    room_ready = true;
    theme = ev.data.theme;
    run_hooks("room_ready");
    return;
  }

  if (ev.data.type == "overlay") {
    set_overlay(ev.data.overlay);
    return;
  }

  if (ev.data.type == "status") {
    update_room_status(ev.data);
    return;
  }

  if (ev.data.type == "copy") {
    navigator.clipboard.writeText(ev.data.text);
    return;
  }

  if (ev.data.type == "undo") {
    const id = ev.data.message_id;
    const force = ev.data.force;
    const msgUser = ev.data.msgUser;
    undo_message(id, force, msgUser);  // async
    return;
  }

  if (ev.data.type == "react") {
    const id = ev.data.message_id;
    const comment = ev.data.comment;
    const reaction = ev.data.reaction;
    const reaction_old = ev.data.reaction_old;
    const prefill = ev.data.prefill;
    react_to_message(id, comment, reaction, reaction_old, prefill);  // async
    return;
  }

  if (ev.data.type == "msg_edit") {
    const id = ev.data.message_id;
    edit_message(id);  // async
    return;
  }

  if (ev.data.type == "msg_copy") {
    const id = ev.data.message_id;
    copy_message(id);  // async
    return;
  }

  if (ev.data.type == "drop") {
    drop_from_iframe(ev.data.text, ev.data.x, ev.data.y);
    return;
  }

  if (ev.data.type == "notify") {
    setup_notifications();
    return;
  }

  /*
  if (ev.data.type == "size_change") {
    console.log("size_change", ev.data);
    document.documentElement.style.setProperty("--messages-width", ev.data.width + "px");
    document.documentElement.style.setProperty("--messages-height", ev.data.height + "px");
  }
  */

  $content.focus();

  // detect F5 or ctrl-R to reload the page
  if (
    ev.data.type == "keydown" &&
    (ev.data.key == "F5" ||
      (ev.data.ctrlKey && ev.data.key.toLowerCase() == "r"))
  ) {
    return reload_page();
  }

  // sending on the event cannot enter text in the input,
  // but it's useful for other events we handle such as ctrl-.
  ev.data.view = window;
  ev.data.bubbles = true;
  ev.data.cancelable = true;

  if (ev.data.type == "keypress" || ev.data.type == "keydown") {
    // can we simulate this same keypress on this document?
    // ev.data.key, ev.data.ctrlKey, ev.data.altKey, ev.data.shiftKey;
    const okay = $content.dispatchEvent(
      new KeyboardEvent(ev.data.type, ev.data)
    );
  }
}

async function undo_message(id, force, msgUser) {
  if (!force) {
    const query = msgUser ? `Remove message ${id} from ${msgUser}?`
      : `Remove narrative message ${id}?`;
    if (!await Prompts.confirm(query))
      return;
  }
  await send_text(`<ac rm=${id}>`);
  active_dec("send");  // FIXME this is wonky
}

function set_overlay(overlay) {
  // set the iframe to fill the window
  if (overlay) {
    $messages_iframe.classList.add("overlay");
    $content.placeholder = ""; // it interferes with the overlay in Chrome
  } else {
    $messages_iframe.classList.remove("overlay");
  }
}

// authentication ------------------------------------------------------------

function logout_confirm(ev) {
  ev.preventDefault();
  // if (confirm_except_iOS("Log out?"))
  logoutChat();
}

function go_to_main_site() {
    if (document.referrer == SITE_URL) {
        history.back();
    } else {
        window.location.replace(SITE_URL);
    }
}

async function authChat() {
  await $script("auth", config.ALLEMANDE_LOGIN_URL + "/auth.js");
  if ($id("logout"))
    $on($id("logout"), "click", logout_confirm);
  userData = getJSONCookie("user_data");
  if (!userData) {
    // console.log("going back to main site");
    go_to_main_site();
    throw new Error("Setup error: Not logged in");
  }
  return userData;
}

// set the user button text and href -----------------------------------------

function setup_user_button() {
  const $user = $id("user");
  $user.innerText = user;
  // go from main directory to public room
  if (room == "/") $user.href = "/" + query_to_hash(config.PUBLIC_ROOM);
  // go from public user chat to main directory
  else if (room == user) $user.href = "/" + query_to_hash("/")
  // fo from users's folder to user's public room
  else if (room == user + "/") $user.href = "/" + query_to_hash(user);
  // go from private user chat to user's folder
  else if (room == user + "/chat") $user.href = "/" + query_to_hash(user) + "/";
  // from anywhere else, go to private user chat
  else $user.href = "/" + query_to_hash(user) + "/chat";
}

// set the nav button href ---------------------------------------------------

async function setup_nav_buttons() {
  // Setup nav_up button ----------------------
  const $nav_up = $id("nav_up");
  let room_up;
  if (room == "/") {
    room_up = config.PUBLIC_ROOM;
  } else if (room.match(/\/$/)) {
    room_up = room.replace(/[^\/]*\/$/, "");
    if (room_up == "") {
      room_up = "/";
    }
  } else {
    room_up = room.replace(/[^\/]+$/, "") || "/";
  }
  $nav_up.href = "/" + query_to_hash(room_up);

  // Setup allychat button --------------------
  const $nav_allychat = $id("nav_allychat");
  $nav_allychat.href = "/" + query_to_hash(config.PUBLIC_ROOM);

  // Setup nsfw buttons --------------------
  const $nav_nsfw = $id("nav_nsfw");
  const nsfw_button_go_to_sfw = room == config.NSFW_ROOM;
  const target_room = nsfw_button_go_to_sfw ? config.PUBLIC_ROOM : config.NSFW_ROOM;
  const target_room_desc = nsfw_button_go_to_sfw ? "SFW" : "NSFW";
  $nav_nsfw.href = "/" + query_to_hash(target_room);
  setTitle($nav_nsfw, `Go to the main ${target_room_desc} room: ${target_room}`);

  // Setup porch button --------------------
  const $nav_porch = $id("nav_porch");
  $nav_porch.href = "/" + query_to_hash(user);

  // Setup home button --------------------
  const $nav_home = $id("nav_home");
  $nav_home.href = "/" + query_to_hash(user + "/chat");

  // Setup agents button --------------------
  const $nav_agents = $id("nav_agents");
  if (room.startsWith(user + "/")) {
    $nav_agents.href = "/" + query_to_hash(user + "/agents/");
  } else if (room.startsWith("nsfw/")) {
    $nav_agents.href = "/" + query_to_hash("agents/nsfw/" + user + "/");
  } else {
    $nav_agents.href = "/" + query_to_hash("agents/" + user + "/");
  }

  // Setup first page button --------------------
  const $pages_first = $id("pages_first");
  const page_first = room_first();
  if (page_first && page_first != room) {
    $pages_first.href = query_to_hash(page_first);
  } else {
    $pages_first.removeAttribute("href");
  }

  // Setup prev room button --------------------
  const $pages_prev = $id("pages_prev");
  const page_prev = room_prev();
  if (page_prev) {
    $pages_prev.href = "/" + query_to_hash(page_prev);
  } else {
    $pages_prev.removeAttribute("href");
  }

  // Setup next room button --------------------
  const $pages_next = $id("pages_next");
  const page_next = room_next();
  if (page_next) {
    $pages_next.href = "/" + query_to_hash(page_next);
  } else {
    $pages_next.removeAttribute("href");
  }

  // Setup last room button --------------------
  // TODO this is heavy, avoid unless clicked?
  const $pages_last = $id("pages_last");
  const page_last = await room_last();
  // console.log("page_last", page_last);
  if (page_last) {
    $pages_last.href = "/" + query_to_hash(page_last);
  } else {
    $pages_last.removeAttribute("href");
    access_denied = true;
  }

  active_set("pages", page_last != page_first);
}

// Wrapper function to initialize drag controls for the input row ------------

function resizedInputRow(height) {
  view_options.input_row_height = height;
  view_options_apply();
}

function initDragControls() {
  const resizer = new DragResizer({
    element: $inputrow,
    direction: 'up',
    overlay: $messages_overlay,
    notify: resizedInputRow,
  });

  return (e) => resizer.initDrag(e);
}

// file attachments ----------------------------------------------------------

// plan:
// 1. user clicks on the attach button
// 2. user selects a file
// 3. file is uploaded to the server
// 4. server responds with a URL
// 5. URL is inserted into the message box as markdown or HTML (link, image, audio, video)
// 6. user sends the message
// 7. server receives the message and the URL

function file_clicked() {
  $id("files").click();
}

async function files_changed(ev) {
  const files = ev.target.files;
  upload_files(files, false);  // in the background
  // clear the file input so we can upload the same file again
  ev.target.value = "";
  // set_controls();
}

// upload: drag and drop, paste ----------------------------------------------

function content_dragover(event) {
  event.preventDefault();
  // Add visual feedback for drag over, e.g., change border color
  $content.classList.add("drop_target");
}

function content_dragleave(event) {
  // Remove visual feedback when drag leaves
  $content.classList.remove("drop_target");
}

function content_drop(event) {
  event.preventDefault();
  $content.classList.remove("drop_target");
  const files = event.dataTransfer.files;
  upload_files(files, false);
}

function drop_from_iframe(text, x, y) {
  // console.log("drop_from_iframe", text, x, y);

  // Get the iframe's position relative to the parent window
  const iframeRect = $messages_iframe.getBoundingClientRect();

  if (x !== undefined) { // && !isMobile) {
    // Translate iframe coords to window coords
    const windowX = x + iframeRect.left;
    const windowY = y + iframeRect.top;

    // console.log("  window coords", windowX, windowY);

    // Find the element under those coords
    const element = document.elementFromPoint(windowX, windowY);

    // console.log("  element under drop", element);
    if (element !== $content)
      return;
  }

  // also copy to clipboard
  navigator.clipboard.writeText(text);

  // ensure 2 newlines gap, or 1 space gap after element > or )
  const t = $content.value;
  if (t && t.match(/[>)] *$/)) {
    const count = t.match(/ *$/)[0].length;
    text = " ".repeat(Math.max(0, 1 - count)) + text;
  } else if (t) {
    const count = t.match(/\n*$/)[0].length;
    text = "\n".repeat(Math.max(0, 2 - count)) + text;
  }

  content_insert(text, -1);
}

function content_paste(event) {
  const items = event.clipboardData.items;
  const files = [];
  for (const item of items) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file) {
        // Extract extension from mime type or original name
        const ext = file.name.includes('.')
          ? file.name.split('.').pop()
          : file.type.split('/').pop();

        const newName = `${file.name.replace(/\.[^/.]+$/, '')}_${Math.floor(Date.now() / 1000)}.${ext}`;

        const renamedFile = new File([file], newName, {
          type: file.type,
          lastModified: file.lastModified,
        });

        files.push(renamedFile);
      }
    }
  }
  if (files.length > 0) {
    event.preventDefault();
    upload_files(files, false);
  }
}

async function upload_files(files, to_text) {
  // upload in parallel
  active_add("add_file", files.length);
  const promises = [];
  for (const file of files) {
    promises.push(upload_file(file, file.name, to_text));
  }

  set_controls();

  // TODO messing with the textarea value kills undo

  // make sure the message content ends with whitespace
  if (/\S$/.test($content.value)) {
    $content.value += "\n";
  }

  // but we insert the links in order
  for (const promise of promises) {
    if (!await add_upload_file_link(promise)) {
      await error("add_file");
    }
    active_dec("add_file");
  }
}

export async function add_upload_file_link(promise) {
  const data = await promise;
  if (!data)
    return false;
  const { name, url, medium, markdown } = data;

  if (!markdown)
    return false;

  if (/\S$/.test($content.value)) {
    $content.value += " ";
  }

  $content.value += markdown;
  message_changed();
  return true;
}

export async function upload_file(file, filename, to_text) {
  // upload in the background using fetch
  const formData = new FormData();
  formData.append("room", room);
  formData.append("file", file, filename);
  formData.append("to_text", to_text);

  const response = await fetch("/x/upload", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    return null;
  }

  const data = await response.json();

  return data;
}

// admin functions -----------------------------------------------------------

function setup_admin() {
  // if first component of room path is user's name
  // or user is a global admin, then user is an admin here
  // this includes a top-level room being the user's name
  const components = room.split("/");
  const top_dir = components[0];
  admin = config.GLOBAL_MODERATORS.includes(user) || top_dir == user;
  // experiment: allow anyone who can write to moderate
  admin = true;
  if (admin) document.body.classList.add("admin");
  else document.body.classList.remove("admin");
}

async function clear_chat(ev, op) {
  if (!op) op = "clear";

  let confirm_message = "";
  if (op === "clear")
    confirm_message = "Clear the chat?";
  else if (op === "rotate")
    confirm_message = "Save and clear the first half of the chat?";
  else if (op === "archive" && CONFIRM_ARCHIVE)
    confirm_message = "Archive the chat?  You can go to it later with ctrl-].";
  else if (op == "clean")
    confirm_message = "Clean up the room?  Removes messages from specialists.";
  else if (op == "render")
    confirm_message = null;
  // TODO it would be better to hide them from everyone, with a switch
  // else
  //   throw new Error("invalid op: " + op);

  if (confirm_message && !await Prompts.confirm(confirm_message)) return;

  if (ev)
    ev.preventDefault();
  const formData = new FormData();
  formData.append("room", room);
  formData.append("op", op);

  const my_error = async (error_message) => {
    console.error(error_message);
    await error(`mod_${op}`);
  };

  const response = await fetch("/x/clear", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    return await my_error(`${op} failed`);
  }

  const data = await response.json();

  if (data.error) {
    return await my_error(data.error);
  }

  $body.classList.add("empty");

  reset_ui();
}

async function archive_chat(ev) {
  await clear_chat(ev, "archive");
  await setup_nav_buttons(); // because page_last changes with archive; also sets access_denied
}

async function rotate_chat(ev) {
  await clear_chat(ev, "rotate");
}

async function clean_chat(ev) {
  await clear_chat(ev, "clean");
}

async function rerender_html(ev) {
  await clear_chat(ev, "render");
}

async function undo_last_message(room) {
  const formData = new FormData();
  formData.append("room", room);

  const response = await fetch("/x/undo", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error("Undo request failed");
  }

  const data = await response.json();
  if (data.error) {
    throw new Error(data.error);
  }

  return data;
}

async function undo(ev, hard, verb) {
  if (ev)
    ev.preventDefault();

  if (!verb)
    verb = "Undo";

  hard = hard || (ev && ev.ctrlKey);
  auto_play_back_off();

  // if (!(ev && (ev.key || ev.shiftKey) || confirm_except_iOS(`${verb} the last message?\n(hold shift to skip this confirmation next time, or use keyboard shortcuts)`)))
  // return false;

  if (hard) {
    try {
      await undo_last_message(room);
      // TODO should clear immediately for other users too, not just the current user
      // reload_messages();
      return true;
    } catch (err) {
      console.error(err.message);
      await error("mod_undo");
    }
  } else if (lastMessageId !== null) {
    await send_text(`<ac rm=${lastMessageId}>`);
    active_dec("send");  // FIXME this is wonky
    return true;
  }

  return false;
}

async function retry(ev, hard) {
  try {
    if (!await undo(ev, hard, "Retry"))
      return;
    await $wait(100);
    await poke();
  } catch (err) {
    console.error(err.message);
    await error("retry");
  }
}

// input controls ------------------------------------------------------------

function reset_ui() {
  set_controls();
//  set_top();
//  set_top_left();
  set_view();
  active_reset("send");
  active_reset("add_file");
  active_reset("edit_save");
  stop_auto_play();
  view_options_apply();
  // TODO stop any current recording
}

let view_theme_original_text;

export function set_controls(id) {
  id = id || "input_main";
  const $el = $id(id);
  if ($el.classList.contains("hidden")) {
    hide($("#inputrow > .controls:not(.hidden)"));
    show($id(id));
  }
  if (id === "input_main") {
    setTimeout(() => focus_content_on_pc());
  }
  if (id === "input_opt") {
    if (view_theme_original_text) {
      $id("view_theme").textContent = view_theme_original_text;
    } else {
      view_theme_original_text = $id("view_theme").textContent;
    }
    $on($id("view_theme"), "mouseover", show_theme_name);
    $on($id("view_theme"), "touchstart", show_theme_name);
  }
  controls = id;
  focus_content_on_pc();

  const large_options = id == "input_opt";
  const cl = document.body.classList;
  cl.toggle("large_options", large_options);
}

// top controls --------------------------------------------------------------

// TODO think about and combine controls functions

function set_top(id) {
  id = id || "top_main";
  const $el = $id(id);
  if ($el.classList.contains("hidden")) {
    hide($("#top > .top_controls:not(.hidden)"));
    show($el);
  }
  top_controls = id;
  if (!isMobile && id == "top_filter")
    $id('filter_query').focus();
  else
    focus_content_on_pc();
}

function set_top_left(id) {
  id = id || "top_left_main";
  const $el = $id(id);
  if ($el.classList.contains("hidden")) {
    hide($("#top > .top_left_controls:not(.hidden)"));
    show($el);
  }
  top_controls = id;
  focus_content_on_pc();
}

// auto play -----------------------------------------------------------------

let auto_play_interval_timer = null;
let auto_play_interval = null;
const auto_play_interval_options = [null, 1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 45, 60, 90, 120, 180, 300, 600, 1200, 1800, 3600];


function fmt_duration(seconds) {
  let s = seconds % 60;
  let m = Math.floor(seconds / 60) % 60;
  let h = Math.floor(seconds / 3600);

  if (h) return `${h}h${m ? ` ${m}m` : ''}`;
  if (m) return `${m}m${s ? ` ${s}s` : ''}`;
  return `${s}s`;
}

function auto_play_poke() {
  // don't poke if we're already waiting for a response
  if (!active_get("send"))
    poke();
}

function set_auto_play(delta) {
  if (auto_play_interval_timer) {
    clearInterval(auto_play_interval_timer);
    auto_play_interval_timer = null;
  }
  const max = auto_play_interval_options.length - 1;
  active_add("mod_auto", delta, max);
  auto_play_interval = auto_play_interval_options[active_get("mod_auto")];
  if (!auto_play_interval)
    return stop_auto_play();
  auto_play_interval_timer = setInterval(auto_play_poke, auto_play_interval * 1000);
  $auto.textContent = fmt_duration(auto_play_interval);
}

function stop_auto_play() {
  if (auto_play_interval_timer)
    clearInterval(auto_play_interval_timer);
  auto_play_interval_timer = null;
  auto_play_interval = null;
  $auto.innerHTML = icons["mod_auto"];
  active_set("mod_auto", 0);
}

function auto_play(ev) {
  if (auto_play_interval && ev.shiftKey) {
    set_auto_play(1);
  } else if (auto_play_interval && ev.ctrlKey) {
    set_auto_play(-1);
  } else if (auto_play_interval) {
    stop_auto_play();
  } else {
    auto_play_poke();
    set_auto_play(auto_play_interval_options.indexOf(15));
  }
  controls_resized();
}

function auto_play_back_off() {
  // If auto-play is active, reset its timer
  if (auto_play_interval) {
    set_auto_play(0);
  }
}

// edit file -----------------------------------------------------------------

const EDITABLE_EXTENSIONS = [
  // plain text
  "bb", "m", "base", "txt", "md", "markdown", "r", "s",
  // web files
  "html", "htm", "css",
  // textual data
  "json", "xml", "yaml", "yml", "ini", "cfg", "conf", "log",
  // program code
  "js", "py", "sh", "c", "rb", "lua", "ts", "make", "sql",
  // tabular data
  "csv", "tsv",
];

const DISALLOWED_EXTENSIONS = [
  // images
  "jpg", "jpeg", "png", "gif", "bmp", "webp", "avif", "svg", "ico", "tiff", "tif", "psd", "xcf", "eps", "ai", "indd", "eps", "svg", "svgz", "wmf", "emf",
  // audio
  "mp3", "wav", "ogg", "flac",
  // video
  "mp4", "webm", "avi", "mov", "flv", "mkv", "wmv", "m4v", "mpg", "mpeg", "3gp", "3g2", "vob", "ogv", "qt", "divx", "xvid", "rm", "rmvb", "asf", "swf",
  // non-text documents
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf",
  // archives
  "zip", "gz", "rar", "7z", "tar", "bz2", "xz", "lz", "cab", "iso", "tgz",
  // binary executables
  "exe", "msi", "dmg", "app", "apk", "jar", "deb", "rpm", "bin", "dll", "class",
  // fonts
  "ttf", "otf", "woff", "woff2", "eot", "svg", "svgz",
  // other
  "torrent",
];

async function check_mime_type(file) {
  // FIXME: this doesn't work due to a CORS access control issue
  return "";
  /*
  const response = await fetch(ROOMS_URL + "/" + file, {
    method: "HEAD",
    mode: "cors",
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error("HEAD request failed: " + file);
  }
  const mime = response.headers.get("Content-Type");
  return mime;
  */
}

async function check_cannot_edit(file) {
  // don't edit folders, editing in /
  if (file.match(/\/$/)) {
    return "cannot edit folder: " + file;
  }

  const basename = file.replace(/^.*\//, "");
  const ext = basename.replace(/^.*\.|.*/, "").toLowerCase();

  if (DISALLOWED_EXTENSIONS.includes(ext)) {
    return "disallowed extension: " + ext;
  }

  const check_mime = !EDITABLE_EXTENSIONS.includes(ext);

  if (check_mime) {
    // console.log("checking mime type for file:", file);
    const mime = await check_mime_type(file);
    if (!mime.startsWith("text/")) {
      return "disallowed mime type for file: " + file + " (" + mime + ")";
    }
  }

  return '';
}

async function fetch_file(file) {
  const response = await fetch(`${ROOMS_URL}/${file}?_=${Math.random()}`, {
    credentials: 'include',
    cache: 'no-cache',
  });
  if (!response.ok) {
    throw new Error("GET request failed: " + file);
  }
  const text = await response.text();

  return text;
}

async function put_file(file, text, noclobber) {
  let url = "/x/put/" + file;
  if (noclobber) {
    url += "?noclobber=1";
  }
  const response = await fetch(url, {
    method: "PUT",
    body: text,
  });
  if (!response.ok) {
    throw new Error("PUT request failed: " + file);
  }
  const data = await response.json();
  if (data.error) {
    throw new Error(data.error);
  }
  return data;
}

// TODO edit tabular data in a table, not as plain text

function set_view(id) {
  // default to messages view
  id = id || "messages";
  const $el = $id(id);
  if ($el.classList.contains("hidden")) {
    hide($(".view:not(.hidden)"));
    show($id(id));
  }
  view = id;
}

let editor_file;
let editor_text_orig;
let editor_text;
let editor_file_orig;

function edit_set_text(text) {
  $edit.value = text;
  editor_text = text;
}

function edit_get_text() {
  editor_text = $edit.value;
  return editor_text;
}

async function edit_changed() {
  if (edit_agent_mode())
    await edit_agent_update_text();
  const changed = edit_get_text() !== editor_text_orig;
  // if (changed) {
  //   console.log("editor_text_orig [", editor_text_orig, "]");
  //   console.log("editor_text  [", editor_text, "]");
  // }
  return changed;
}

async function edit(file) {
  stop_auto_play();

  if (file === undefined) {
    file = room + EXTENSION;
  }

  const err = await check_cannot_edit(file);
  if (err) {
    console.error(err);
    return await error("mod_edit");
  }

  editor_file = editor_file_orig = file;
  try {
    editor_text_orig = await fetch_file(file);
  } catch (err) {
    editor_text_orig = "";
    console.error(err.message);
    await error("mod_edit");
  }

  set_controls("input_edit");

  const agent_mode = edit_agent_mode();

  show("edit_indent", !agent_mode);
  show("edit_dedent", !agent_mode);
  if (agent_mode)
    return await edit_agent();

  edit_set_text(editor_text_orig);
  set_view("view_edit");
  $edit.focus();
  // set caret at end
  $edit.selectionStart = $edit.selectionEnd = $edit.value.length;
}

async function edit_save(mode) {
  if (!editor_file) {
    error("edit_save");
    return false;
  }

  if (edit_agent_mode() && mode !== "clear")
    await edit_agent_update_text();

  edit_get_text();

  // if it's a chat room file, and not empty, ensure it ends with a double newline
  if (editor_file.endsWith(EXTENSION) && editor_text && !editor_text.match(/[^\n]\n\n$/)) {
    edit_set_text(editor_text.replace(/\n*$/, "\n\n"));
  }

  // Allow to save unchanged to force a re-render */
  /*
  if (editor_text === editor_text_orig) {
    error("edit_save");
    return false;
  }
  */

  active_inc("edit_save");

  const noclobber = editor_file !== editor_file_orig;

  try {
    // force the folder view to reload only if add/remove the file
    folder_reload = Boolean(editor_text_orig) != Boolean(editor_text);
    // console.log("folder_reload check", Boolean(editor_text_orig), Boolean(editor_text), folder_reload);
    await put_file(editor_file, editor_text, noclobber);
    editor_text_orig = editor_text;
  } catch (err) {
    console.error(err.message);
    active_dec("edit_save");
    await error("edit_save");
    folder_reload = false;
    return false;
  }

  active_dec("edit_save");
  return true;
}

async function edit_save_and_close(mode) {
  if (await edit_save(mode))
    edit_close_back();
}

async function edit_reset() {
  if (await edit_changed())
    if (!await Prompts.confirm("Discard changes?")) return;
  if (edit_agent_mode())
    return edit_agent_reset();
  edit_set_text(editor_text_orig);
}

async function edit_clear() {
  if (!await Prompts.confirm("Delete this file?")) return false;
  edit_set_text("");
  if (edit_agent_mode()) {
    // reset to blank, without losing the real orig text
    const editor_text_orig_real = editor_text_orig;
    editor_text_orig = "";
    await edit_agent_reset();
    editor_text_orig = editor_text_orig_real;
  }
  await edit_save_and_close("clear");
}

async function edit_close_back(ev) {
  if (ev)
    ev.stopPropagation();
  // if ends with EXTENSION, strip it off
  const stem = editor_file.replace(new RegExp(quotemeta(EXTENSION)+"$"), "");
  const type = await get_file_type(stem);
  if (await edit_close() && (type == "file" || type == "access" || type == "agent" || type == "options")) {
    // if can't go back, go to parent folder
    if (history.length > 1)
      history.back();
    else
      nav_up();
  }
}

async function edit_close(ev) {
  if (ev)
    ev.stopPropagation();
  if (await edit_changed())
    if (!await Prompts.confirm("Discard changes?")) return false;
  // const type = await get_file_type(editor_file);
  // // const leafname = editor_file.replace(/.*\//, "");
  // let dirname;
  // // check if '/' in editor_file
  // if (editor_file.includes("/"))
  //   dirname = editor_file.replace(/\/[^\/]*$/, "") + "/";
  // else
  //   dirname = "/";
  // // const dont_change = ["access.yml", "options.yml"];
  // // let change_to_room = type == "file" && !dont_change.includes(leafname) && editor_file.replace(/\.[^\/]*$/, "");

  // let change_to_room;
  // if (type == "file" && editor_file.endsWith(EXTENSION))
  //   change_to_room = editor_file.replace(/\.[^\/]*$/, "");
  // else
  //   change_to_room = dirname;

  editor_text = editor_text_orig = null;
  editor_file = null;
  $edit.value = "";
  set_view();
  set_controls();

  // if (change_to_room)
  //   set_room(change_to_room);
  return true;
}

// agent editor --------------------------------------------------------------

async function agent_new() {
  const name = await Prompts.prompt("Agent name?");
  if (name) {
    set_room(`${room}${name}.yml`);
  } else {
    await error(`agent_new`);
  }
}

function edit_agent_mode() {
  return type == "agent" && !view_options.edit_advanced;
}

async function edit_agent() {
  set_view("view_edit_agent")

  edit_agent_reset();

  $id("ea_name").focus();
}

async function edit_agent_reset() {
  const ym = await $import("ym");

  let agent = ym.parse(editor_text_orig);
  agent = convert_agent_for_simple_editor(agent);
  editor_text_orig = ym.format(agent);
  // console.log(agent);

  const name = editor_file.replace(/.*\//, "").replace(/\.[^/.]+$/, "");
  let model = (agent.base ?? [])[1] ?? "";
  if (model && model.match(/M$/)) {
    const model2 = model.replace(/M$/, "");
    if (is_value_in_datalist(model2, $id("ea_model_options"))) {
      model = model2;
    }
  }
  $id("ea_name").value = name;
  $id("ea_type").value = (agent.base ?? [])[0] ?? "";
  $id("ea_model").value = model;
  $id("ea_description").value = blank_to_dash(agent.description);
  const age = $id("ea_age").value = blank_to_dash(agent.age);
  $id("ea_visual_person").value = blank_to_dash(agent.visual?.person);
  $id("ea_visual_clothes").value = blank_to_dash(agent.visual?.clothes);
  $id("ea_visual_emo").value = blank_to_dash(agent.visual?.emo);
  $id("ea_voice").value = blank_to_dash(ea_voice_abbrev(agent.voice));
  $id("ea_art_model").value = blank_to_dash(agent.art_model);
  $id("ea_ref_image").value = ea_ref_image_from_visual_person(agent.visual?.person || "");
  const visual_age = $id("ea_visual_age").value = blank_to_dash(agent.visual?.age);

  const show_visual_age = visual_age !== calc_visual_age_from_age(age);
  show($id("ea_visual_age"), show_visual_age);
}

function ea_voice_abbrev(voice) {
  if (!voice)
    return voice;
  voice = voice.replace(/^voice\//, "");
  return voice;
}

function ea_voice_expand(voice) {
  if (!voice)
    return voice;
  if (!voice.match(/\/|,/))
    voice = "voice/" + voice;
  return voice;
}

function ea_ref_image_from_visual_person(visual) {
  const match = visual.match(/\bREF="([^"]*)"/);
  let ref = match ? match[1] : "";
  const dir = editor_file.replace(/[^\/]*$/, "");
  if (ref.startsWith(dir))
    ref = ref.substr(dir.length);
  return ref;
}

function blank_to_dash(s) {
  if (s === undefined)
    return ""
  if (s === "")
    return "-"
  return s;
}

function dash_to_blank(s) {
  if (s === "")
    return undefined;
  if (s === "-")
    return "";
  return s;
}

function convert_agent_for_simple_editor(agent) {
  if (!agent.description) {
    const l_top = (agent.system_top ?? "").length;
    const l_bot = (agent.system_bottom ?? "").length;
    let old_key, new_value;
    if (l_bot > l_top) {
      old_key = "system_bottom";
      new_value = agent.system_bottom.replace(/^\+\s*|\s*\+$/, "");
    } else if (l_top) {
      old_key = "system_top";
      new_value = agent.system_top.replace(/^\+\s*|\s*\+$/, "");
    }
    if (old_key) {
      // preserve order of keys, while renaming the key
      agent = Object.fromEntries(
        Object.entries(agent).map(([key, value]) =>
          [
            key === old_key ? "description" : key,
            key === old_key ? new_value : value
          ]
        )
      );
    }
  }

  // extract type and model from agent.base array
  let base = agent.base ?? "";
  base = typeof base === 'string' ? [base] : base;
  let type, model;
  if (base.length == 1) {
    type = "Base";
    model = base[0];
  } else {
    [type, model] = base;
  }

  // migrate aliases
  if (model == "NaughtyAI" || model == "NaughtierAI")
    model = "MediumAI";
  if (model == "SmallAI") {
    type = "Char";
    model = "Medium"; // removed Small at the moment
  } else if (model == "MediumAI") {
    type = "Char";
    model = "Medium";
  } else if (model == "StrongAI") {
    type = "Agent";
    model = "Strong";
  } else if (model == "StrongestAI") {
    type = "Agent";
    model = "Strong";
  // } else if (model && model.match(/M$/)) {
  //   model = model.replace(/M$/, "");
  } else if (base.length == 1) {
    type = model;
    model = "";
  }

  if (model)
    agent.base = [type, model];
  else if (type)
    agent.base = [type];
  else
    delete agent.base;

  return agent;
}

function is_value_in_datalist(str, datalist) {
  return Array.from(datalist.options).some(option => option.value === str);
}

function ea_type_changed() {
  const type = $id("ea_type").value;
  if (type == "Visual" || type == "Human")
    $id("ea_model").value = "";
}

async function edit_agent_update_text() {
  const ym = await $import("ym");

  const agent = ym.parse(editor_text_orig);
  agent.visual ??= {};

  let type = $id("ea_type").value;
  let model = $id("ea_model").value;
  if (type == "Visual" || type == "Human")
    model = "";
  if (model && !["Small", "Medium", "Strong"].includes(model) && is_value_in_datalist(model, $id("ea_model_options")))
    model += "M";

  agent.base = []
  if (type && type !== "-")
    agent.base.push(type);
  if (model && model !== "-")
    agent.base.push(model);
  if (!agent.base.length) {
    delete agent.base;
  }
  agent.description = dash_to_blank($id("ea_description").value);
  agent.age = dash_to_blank($id("ea_age").value);
  agent.visual.person = dash_to_blank($id("ea_visual_person").value);
  agent.visual.clothes = dash_to_blank($id("ea_visual_clothes").value);
  agent.visual.emo = dash_to_blank($id("ea_visual_emo").value);
  agent.voice = ea_voice_expand(dash_to_blank($id("ea_voice").value));
  agent.art_model = dash_to_blank($id("ea_art_model").value);

  if ($id("ea_visual_age").classList.contains("hidden")) {
    agent.visual.age = dash_to_blank(calc_visual_age_from_age(agent.age));
  } else {
    agent.visual.age = dash_to_blank($id("ea_visual_age").value);
  }

  // remove .visual if no defined keys
  if (Object.values(agent.visual).every(v => v === undefined)) {
    delete agent.visual;
  }

  $edit.value = ym.format(agent);
}

function is_number(n) {
  return !isNaN(parseFloat(n)) && isFinite(n);
}

function calc_visual_age_from_age(age) {
  if (!is_number(age) || age < 0)
    return "";
  const word =
    age >= 60 ? "old adult" :
    age >= 30 ? "mature adult" :
    age >= 18 ? "adult" :
    age >= 13 ? "teenager" :
    age >= 4 ? "child" :
    age >= 1 ? "toddler" :
    "baby";
  return `${word} ${age} years old`;
}

function ea_ref_image_upload() {
  $id("ea_ref_image_file").click();
}

async function ea_ref_image_file_changed(ev) {
  const files = ev.target.files;
  // sanity check
  if (files.length != 1) {
    console.log("ea_ref_image_file_changed: files.length != 1:", files.length);
    return;
  }
  active_inc("ea_ref_image_upload")
  const file = files[0];
  const ext = file.name.replace(/[^\/]*[^.]*/, "");
  const name = $id("ea_name").value + (ext ? "." + ext : ".jpg");
  const data = await upload_file(file, name);  // TODO use agent name? force overwrite
  if (!data) {
    await error("ea_ref_image_upload");
  } else {
    edit_agent_set_ref_image(data.name);
  }
  active_dec("ea_ref_image_upload")
  // clear the file input so we can upload the same file again
  ev.target.value = "";
}

function ea_ref_image_changed() {
  edit_agent_set_ref_image($id("ea_ref_image").value);
}

function edit_agent_set_ref_image(name) {
  let path;
  if (name === "")
    path = null;
  else if (name.match(/\//))
    path = name.replace(/^\//, "");
  else {
    const dir = editor_file.replace(/[^\/]*$/, "");
    path = dir + name;
  }
  $id("ea_ref_image").value = name;
  let visual = $id("ea_visual_person").value;
  visual = visual.replace(/\s*REF=".*?"/, "");
  const ref_image_art_models = ["Krome", "Krie", "Xrie", "Klein", "Xlein", "Qwin"];
  if (path) {
    visual += ` REF="${path}"`;
    // also set ea_art_model
    if (!ref_image_art_models.includes($id("ea_art_model").value))
      // $id("ea_art_model").value = user_nsfw ? "Xrie" : "Krie";
      $id("ea_art_model").value = ref_image_art_models[0];
  } else {
    // also clear ea_art_model if it's a ref image one
    if (ref_image_art_models.includes($id("ea_art_model").value))
      $id("ea_art_model").value = "";
  }
  $id("ea_visual_person").value = visual;
}

// voice activity detection (VAD) --------------------------------------------

let myvad = null;
let myvad_init_promise = null;  // cope with concurrent calls to vad_start_or_pause
let vad_typing = false;
let vad_disable_while_typing_timeout = null;
const vad_disable_while_typing_interval = 1000;
const voice_send_interval = 2000;
let voice_send_timeout = null;
let voice_send_pending = false;

const vad_options = {
  redemptionMs: 1400,
  preSpeechPadMs: 800,
  positiveSpeechThreshold: 0.5,
  negativeSpeechThreshold: 0.45,
  minSpeechMs: 400,
  onSpeechStart: () => {
    console.log("Speech start detected");
    active_set("content", 1);
    send_to_room_iframe({ type: "vad_active", active: true });
    if (voice_send_timeout) {
      defer_voice_send_timeout();
    }
  },
  onSpeechEnd: (audio) => {
    console.log("Speech end detected");
    active_set("content", -1);
    send_to_room_iframe({ type: "vad_active", active: false });
    if (voice_send_timeout) {
      defer_voice_send_timeout();
    }
    vad_trim_encode_and_upload_audio(audio);  // don't wait
  },
  onVADMisfire: () => {
    console.log("VAD misfire");
    active_set("content", 0);
    send_to_room_iframe({ type: "vad_active", active: false });
    if (voice_send_pending)
      start_voice_send_timeout();
  },
  onnxWASMBasePath:
    "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/",
  baseAssetPath:
    "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.29/dist/",
};

async function init_myvad() {
  if (myvad_init_promise)
    return await myvad_init_promise;
  myvad_init_promise = vad.MicVAD.new(vad_options);
  myvad = await myvad_init_promise;
}

async function vad_start_or_pause() {
  const vad_should_be_on = Boolean(view_options.voice_vad && is_input_active_and_focused() && !vad_typing);
  const vad_is_on = Boolean(myvad && myvad.listening);
  if (vad_is_on == vad_should_be_on)
    return;
  if (vad_should_be_on) {
    console.log("VAD listening");
    await init_myvad();
    myvad.start();
  } else {
    console.log("VAD paused");
    active_set("content", 0);
    myvad.pause();
    clear_voice_send_timeout();
  }
}

function is_input_active_and_focused() {
  // Returns true ONLY if the element is active AND the browser window is focused
  return $content === document.activeElement && document.hasFocus();
}

function content_focus_changed() {
  vad_start_or_pause();
}

function vad_disable_while_typing() {
  vad_typing = true;
  vad_start_or_pause();
  clearTimeout(vad_disable_while_typing_timeout);
  vad_disable_while_typing_timeout = setTimeout(() => {
    vad_disable_while_typing_timeout = null;
    vad_typing = false;
    vad_start_or_pause();
  }, vad_disable_while_typing_interval);
}

async function vad_trim_encode_and_upload_audio(audio) {
  // audio is a Float32Array of audio samples at sample rate 16000
  // const wavBuffer = vad.utils.encodeWAV(audio);
  //
  // // Create a playable audio URL or Blob
  // const mediaBlob = new Blob([wavBuffer], { type: "audio/wav" });
  const trimmed_audio = vad_trim_audio(audio);
  const mediaBlob = await encodeToWebM(trimmed_audio);
  // const audioUrl = URL.createObjectURL(mediaBlob);
  console.log("encoded audio to WebM:", mediaBlob);

  // a little dup code from record.js
  let speech_to_text = "";
  if (chat.view_options.voice_pass_through) {
      speech_to_text = "stt,pass";
  } else {
      speech_to_text = "stt";
  }

  const fileName = `${chat.user}_audio.webm`;

  const added_text = await add_upload_file_link(upload_file(mediaBlob, fileName, speech_to_text));

  active_set("content", 0);

  // auto-send after a timeout, if enabled; also clear this on typing or losing focus
  if (!(added_text || voice_send_pending))
    return;
  voice_send_pending = false;
  if (!view_options.voice_send)
    return;

  start_voice_send_timeout();
}

function start_voice_send_timeout() {
  clearTimeout(voice_send_timeout);
  voice_send_timeout = setTimeout(() => {
    send();
    voice_send_timeout = null;
  }, voice_send_interval);
  voice_send_pending = false;
}

function clear_voice_send_timeout() {
  clearTimeout(voice_send_timeout);
  voice_send_timeout = null;
  voice_send_pending = false;
}

function defer_voice_send_timeout() {
  console.log("deferring auto-send until more speech has been collected");
  clearTimeout(voice_send_timeout);
  voice_send_timeout = null;
  voice_send_pending = true;
}

function vad_trim_audio(audio) {
  const sampleRate = 16000;

  // 2. Define safety "fudge factor" cushions (in milliseconds)
  const frontCushionMs = 500; // Leave this much context at the start
  const tailCushionMs = 250;  // Leave this much context at the end

  // 3. Calculate sample positions to slice
  // Calculate how many samples to strip off the start
  const msToTrimFront = Math.max(0, vad_options.preSpeechPadMs - frontCushionMs);
  const startSample = Math.floor((msToTrimFront / 1000) * sampleRate);

  // Calculate how many samples to strip off the end
  const msToTrimTail = Math.max(0, vad_options.redemptionMs - tailCushionMs);
  const tailSamplesToTrim = Math.floor((msToTrimTail / 1000) * sampleRate);
  const endSample = Math.max(startSample, audio.length - tailSamplesToTrim);

  // 4. Extract the cleanly isolated audio window instantly using subarray
  const trimmedAudio = audio.subarray(startSample, endSample);

  return trimmedAudio;
}

async function encodeToWebM(float32Array, sampleRate = 16000) {
  // 1. Prepare the Mediabunny output targets
  const bufferTarget = new BufferTarget();

  const output = new Output({
    format: new WebMOutputFormat(),
    target: bufferTarget
  });

  const audioSource = new EncodedAudioPacketSource("opus");
  output.addAudioTrack(audioSource);

  await output.start(); // Init the container format

  // 2. Configure the browser's native hardware/low-level encoder
  const encoder = new AudioEncoder({
    output: async (chunk, metadata) => {
      // Feed WebCodecs binary chunks directly to the muxer layout
      await audioSource.add(EncodedPacket.fromEncodedChunk(chunk), metadata);
    },
    error: (e) => console.error("WebCodecs Error:", e)
  });

  encoder.configure({
    codec: 'opus', // High-fidelity speech compression
    sampleRate: sampleRate,
    numberOfChannels: 1,
    bitrate: 32000 // Small file footprint, standard for speech
  });

  // 3. Wrap raw Float32Array data inside an AudioData object
  const audioData = new AudioData({
    format: 'f32',
    sampleRate: sampleRate,
    numberOfFrames: float32Array.length,
    numberOfChannels: 1,
    timestamp: 0,
    data: float32Array
  });

  // 4. Fire the encoder and force an absolute drain instantly
  encoder.encode(audioData);
  await encoder.flush();
  await output.finalize();

  // 5. Fetch the final compressed webm file out of memory
  const webmBuffer = bufferTarget.buffer;
  return new Blob([webmBuffer], { type: 'audio/webm' });
}

// view options --------------------------------------------------------------

function setup_view_options() {
  // persist from local storage JSON
  // if not present, set to default
  let view_options_str = localStorage.getItem("view_options");
  if (view_options_str) {
    const view_options_loaded = JSON.parse(view_options_str);
    for (const key in view_options_loaded) {
      view_options[key] = view_options_loaded[key];
    }
    view_options.fullscreen = 0;
    simple = view_options.advanced < 0;
  }
  if (embed) {
    for (const key in view_options_embed) {
      view_options[key] = view_options_embed[key];
    }
  }
  // set_default_room();
  run_view_options_updates();
  // view_options_apply();
  on_room_ready(view_options_apply);
}

function get_filter_default() {
  return user_nsfw ? config.FILTER_DEFAULT_NSFW : config.FILTER_DEFAULT_SFW;
}

function run_view_options_updates() {
  // update 1-15: set default filters
  // update 16: remove a bad key from localStorage
  // update 17: remove a bad key from localStorage, set default filters (clear)
  // if (view_options.update <= 15) {
  //   $id('filter_query').value = get_filter_default();
  //   save_filter();
  //   view_options.update = 16;
  // } else if (view_options.update == 16) {
  //   localStorage.removeItem("content_undefined")
  //   $id('filter_query').value = get_filter_default();
  //   save_filter();
  //   view_options.update = 17;
  // }
}

function set_view_options(new_view_options) {
  for (const key of Object.keys(new_view_options))
    view_options[key] = new_view_options[key];
  view_options_apply();
}

async function view_options_apply() {
  // console.log("view_options_apply");
  view_options.advanced = 1;  // only this mode for now

  // const type = await get_file_type(room);
  simple = view_options.advanced < 0;
  // if (view_options.advanced < 1) {
  //   simple = false;
  //   view_options.advanced = 1;
  // }

  // set_default_room();

  // temporarily avoid simple mode! XXX
  // if (view_options.advanced < 0)
  //   view_options.advanced = 0

  // includes audio options
  // save to local storage
  if (!embed)
    localStorage.setItem("view_options", JSON.stringify(view_options));

  // Reset UI in simple mode
  if (simple) {
    set_top();
    set_top_left();
    set_controls();
    set_view();
    $body.classList.remove("option");
  }

  // Don't allow boffin mode except for devs and early-access users
  if (!dev && !early && view_options.advanced >= 2)
    view_options.advanced = 1;

  // Don't allow full-screen canvas except in boffin mode:
  // It makes it look like the app is broken!
  if (view_options.canvas == 2 && view_options.advanced < 2)
    view_options.canvas = 1;

  // view TOC contradicts view canvas
  if (view_options.toc)
    view_options.canvas = 0;

  // set voice_all if all component options are set
  if (view_options.voice_tts && view_options.voice_stt && view_options.voice_vad && view_options.voice_auto && view_options.voice_send) {
    view_options.voice_all = 1;
  } else {
    view_options.voice_all = 0;
  }

  // update buttons
  // TODO simplify / de-dup this code
  active_set("view_ids", view_options.ids);
  active_set("view_images", view_options.images);
  active_set("view_reacts", view_options.reacts);
  active_set("view_alt", view_options.alt);
  active_set("view_source", view_options.source);
  active_set("view_highlight", view_options.highlight);
  active_set("view_details", view_options.details);
  active_set("view_canvas", view_options.canvas);
  active_set("view_toc", view_options.toc);
  active_set("view_clean", view_options.clean);
  active_set("view_image_size", view_options.image_size - image_size_default);
  active_set("view_font_size", view_options.font_size - font_size_default);
  active_set("view_columns", view_options.columns);
  active_set("view_compact", view_options.compact);
  active_set("view_history", view_options.history);
  active_set("view_fullscreen", view_options.fullscreen);
  active_set("view_extra", view_options.extra);
  $id("view_items").value = view_options.items ?? "";
  active_set("view_advanced", view_options.advanced > 1);
  active_set("view_standard", view_options.advanced >= 0);
  $inputrow.style.flexBasis = view_options.input_row_height + "px";
  active_set("voice_all", view_options.voice_all);
  active_set("voice_stt", view_options.voice_stt);
  active_set("voice_tts", view_options.voice_tts);
  active_set("voice_vad", view_options.voice_vad);
  active_set("voice_auto", view_options.voice_auto);
  active_set("voice_pass_through", view_options.voice_pass_through);
  active_set("voice_send", view_options.voice_send);
  active_set("voice_starred", view_options.voice_starred);
  active_set("edit_advanced", view_options.edit_advanced > 0);

  $id("help").classList.toggle("back", view_options.help > 0);
  $id("help").href = view_options.advanced ? qa_url : help_url;

  // show different simple / advanced / boffin icons
  // TODO this is getting confusing, needs a renumber and clean up
  const $view_advanced = $id("view_advanced");
  const $view_standard = $id("view_standard");
  if (view_options.advanced == -1) {
    $view_standard.innerHTML = icons["view_mode_simple"]
    setTitle($view_standard, "simple mode: click for standard mode");
  } else if (view_options.advanced == 0) {
    // NOTE: not currently a thing
    $view_advanced.innerHTML = icons["view_mode_not_advanced"]
    $view_standard.innerHTML = icons["view_mode_standard"]
    setTitle($view_advanced, "standard mode: click for advanced mode");
    setTitle($view_standard, "standard mode");
  } else if (view_options.advanced == 1) {
    // $view_advanced.innerHTML = icons["view_mode_advanced"]
    $view_standard.innerHTML = icons["view_mode_standard"]
    setTitle($view_standard, "advanced mode");
    $view_advanced.innerHTML = icons["view_mode_boffin_off"]
    setTitle($view_advanced, "advanced mode: click for boffin mode");
  } else {
    $view_advanced.innerHTML = icons["view_mode_boffin"]
    setTitle($view_advanced, "boffin mode");
  }

  const $edit_advanced = $id("edit_advanced");
  if (view_options.edit_advanced > 0) {
    $edit_advanced.innerHTML = icons["edit_advanced"];
    setTitle($edit_advanced, "advanced editor");
  } else {
    $edit_advanced.innerHTML = icons["edit_simple"];
    setTitle($edit_advanced, "simple editor");
  }

  const cl = document.body.classList;
  cl.toggle("simple", view_options.advanced == -1);
  cl.toggle("standard", view_options.advanced == 0);
  cl.toggle("advanced", view_options.advanced == 1);
  cl.toggle("boffin", view_options.advanced >= 2);
  cl.toggle("compact", view_options.compact >= 1);
  cl.toggle("compact2", view_options.compact == 2);
  cl.toggle("embed", embed);
  cl.toggle("extra", view_options.extra);

  // help embed
  show("help-widget", view_options.help > 0);
  if (view_options.help) {
    let i = 1;
    for (const $l of [...$$("#help-widget-header a")].filter(is_showing)) {
      $l.classList.toggle("link_active", i == view_options.help);
      if (i == view_options.help)
        help_iframe_set_src($l.href);
      ++i;
    }

    ensure_embed_scripts();
  } else {
    // help_iframe_set_src("");
  }

  // input placeholder in standard mode, before first message sent in this session
  let input_placeholder = "";
  let hold_or_press = HOLD_ALT ? "Hold" : "Press";
  if (simple && $content.placeholder != "") {
    if (isMobile)
      input_placeholder += `Swipe here for options.`;
    else
      input_placeholder += `${hold_or_press} ${Alt} for options.`;
  } else if (simple) {
    input_placeholder = " ";
  }
  // else if ($content.placeholder != "" && view_options.advanced == 0) {
  //   if (!isMobile)
  //     input_placeholder += "Ctrl+Enter to Send. ";
  //   // input_placeholder += "Send an empty message to Poke the chat. ";
  //   if (isMobile)
  //     input_placeholder += "Swipe for simple mode.";
  //   else
  //     input_placeholder += `${Alt} for simple mode.`;
  //   input_placeholder += " { } for prompts.";
  // }
  $content.placeholder = input_placeholder;
  if (input_placeholder != "")
    setTimeout(() => { $content.placeholder = ""; }, 10000);

  if (view_options.image_size >= 10)
    view_image_size_delta = -1;
  if (view_options.image_size <= 1)
    view_image_size_delta = 1;
  const image_size_icon = view_image_size_delta > 0 ? "expand" : "contract";
  $id("view_image_size").innerHTML = icons[image_size_icon];

  if (view_options.font_size >= 10) {
    view_font_size_delta = -1;
  }
  if (view_options.font_size <= 1) {
    view_font_size_delta = 1;
  }
  const font_size_icon = view_font_size_delta > 0 ? "font_expand" : "font_contract";
  $id("view_font_size").innerHTML = icons[font_size_icon];

  const zoom = 1.15**(view_options.font_size-font_size_default);
  const font_size = Math.round(16*zoom);
  document.documentElement.style.setProperty("--font-size", font_size + "px");
  const font_size_code = 12 * Math.round(zoom);
  document.documentElement.style.setProperty("--font-size-code", font_size_code + "px");

  view_options.details_changed = false;

  if (view_options.fullscreen >= 1)
    go_fullscreen();
  else
    exit_fullscreen();

  set_overlay(view_options.fullscreen == 2);

  // show dir sort
  if (type === "dir") {
    const sort_icon = "sort_" + view_options.dir_sort;
    const $dir_sort = $id("dir_sort");
    $dir_sort.innerHTML = icons[sort_icon];
    setTitle($dir_sort, "sort: " + view_options.dir_sort);
  }
  show("dir_sort", type === "dir");
  show("pages", type !== "dir");

  // show agent_new
  show("agent_new", type === "dir" && room.match(/(^|\/)agents\//));

  // turn VAD on or off
  vad_start_or_pause();

  // console.log("view options applied:", view_options);

  // send message to the rooms iframe to apply view options
  send_to_room_iframe({
    type: "set_view_options",
    ...view_options,
    // filter: view_options.filter ?? get_filter_default(),
  });

  controls_resized();
}

function set_fullscreen(fullscreen) {
  view_options.fullscreen = fullscreen;
  view_options_apply();
}

function fullscreenchange() {
  view_options.fullscreen = is_fullscreen() ? 1 : 0;
  view_options_apply();
}

function view_ids(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  view_options.ids = (view_options.ids + delta + 3) % 3;
  view_options_apply();
}

function view_images(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  view_options.images = (view_options.images + delta + 3) % 3;
  view_options_apply();
}

function view_reacts(ev) {
  view_options.reacts = !view_options.reacts;
  view_options_apply();
}

function view_alt(ev) {
  view_options.alt = !view_options.alt;
  view_options_apply();
}

function view_source(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  if (view_options.advanced)
    view_options.source = (view_options.source + delta + 3) % 3;
  else
    view_options.source = view_options.source ? 0 : 2;
  view_options_apply();
}

function view_highlight(ev) {
  view_options.highlight = !view_options.highlight;
  view_options_apply();
}

function view_details(ev) {
  view_options.details = !view_options.details;
//  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
//  view_options.details = (view_options.details + delta + 4) % 4;
  view_options.details_changed = true;
  view_options_apply();
}

function view_canvas(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  view_options.canvas = (view_options.canvas + delta + 3) % 3;
  // view canvas contradicts view toc
  if (view_options.canvas)
    view_options.toc = 0;
  view_options_apply();
}

function view_toc(ev) {
  view_options.toc = !view_options.toc;
  view_options_apply();
}

function view_clean(ev) {
  view_options.clean = !view_options.clean;
  view_options_apply();
}

function view_columns(ev) {
  view_options.columns = !view_options.columns;
  view_options_apply();
}

function view_compact(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  view_options.compact = (view_options.compact + delta + 3) % 3;
  view_options_apply();
}

function view_fullscreen(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  view_options.fullscreen = (view_options.fullscreen + delta + 3) % 3;
  view_options_apply();
}

function view_history(ev) {
  view_options.history = !view_options.history;
  view_options_apply();
}

function view_extra(ev) {
  view_options.extra = !view_options.extra;
  view_options_apply();
}

function dir_sort(ev) {
  ev.preventDefault();
  view_options.dir_sort = view_options.dir_sort === "alpha" ? "time" : "alpha";
  view_options_apply();
}

function view_advanced(ev) {
  // -1 simple  (not from this button)
  // 0 standard - skip this now
  // 1 advanced
  // 2 boffin
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  const max = (dev||early) ? 3 : 2;
  view_options.advanced = (view_options.advanced + delta + max) % max;
  if (view_options.advanced == 0)
    view_options.advanced = (view_options.advanced + delta + max) % max;
  view_options_apply();
}

function view_standard(ev) {
  // -1 simple
  // 0 standard - skip this now
  // 1 advanced
  view_options.advanced = view_options.advanced >= 0 ? -1 : 1;
  console.log("view_standard", view_options.advanced);
  if (view_options.advanced >= 0)
    view_option_skip_alt = true;
  else
    view_options_reset();
  view_options_apply();
  shortcuts_clear();
  setup_main_ui_shortcuts();
  message_changed();
}

async function edit_advanced(ev) {
  const file = editor_file;
  if (!await edit_close())
    return;
  view_options.edit_advanced = (view_options.edit_advanced + 1) % 2;
  view_options_apply();
  await edit(file);
}

function clamp(num, min, max) { return Math.min(Math.max(num, min), max); }

function view_image_size(ev) {
  // range from 1 to 10
  const reset = ev.ctrlKey;
  if (reset || ev.shiftKey)
    view_image_size_delta = 1;
  if (reset) {
    view_options.image_size = image_size_default;
  } else {
    const neg = ev.shiftKey ? -1 : 1;
    const delta = neg * view_image_size_delta;
    // view_options.image_size = ((view_options.image_size || image_size_default) + delta + 9) % 10 + 1;
    view_options.image_size = clamp((view_options.image_size || image_size_default) + delta, 1, 10);
  }
  view_options_apply();
}

function view_font_size(ev) {
  // range from 1 to 10
  const reset = ev.ctrlKey;
  if (reset) {
    view_options.font_size = font_size_default;
    view_font_size_delta = 1;
  } else {
    const neg = ev.shiftKey ? -1 : 1;
    const delta = neg * view_font_size_delta;
    view_options.font_size = ((view_options.font_size || font_size_default) + delta + 9) % 10 + 1;
  }
  view_options_apply();
  if (!$id("help-widget").classList.contains("hidden"))
    send_to_help_iframe({ type: "set_view_options", font_size: view_options.font_size });
}

function view_items(ev) {
  let items = ev.target.value;
  items = items === "" ? "" : +items;
  view_options.items = items;
  view_options_apply();
}

// invoke someone ------------------------------------------------------------

async function invoke(who) {
  await send_text(`-@${who}`);
}

// themes --------------------------------------------------------------------

async function fetch_themes_options() {
  // add current time ms
  const response = await fetch("/themes/?_=" + Date.now());  /* XXX not ideal */
  if (!response.ok) {
    throw new Error("GET themes request failed");
  }
  const data = await response.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(data, 'text/html');
  const links = [...doc.getElementsByTagName('a')];
  links.shift();
  const hrefs = links.map(link => link.getAttribute('href'));
  const themes_css = hrefs.filter(href => href.endsWith('.css'));
  const themes = themes_css.map(href => href.replace(/\.css$/, ''));
  return themes;
}

async function set_settings(settings) {
  const response = await fetch("/x/settings", {
    method: "POST",
    contentType: "application/json",
    body: JSON.stringify(settings),
  });

  if (!response.ok) {
    throw new Error("POST settings request failed");
  }

  const data = await response.json();
  if (data.error) {
    throw new Error(data.error);
  }

  return data;
}

async function change_theme(ev) {
  const themes = await fetch_themes_options();
  if (!themes.length) {
    return;
  }
  // basic and standard mode, just toggle light and dark
  if (simple) {
    theme = theme === "day" ? "night" : "day";
    return set_theme(theme);
  }

  const index = themes.indexOf(theme);
  const mode = ev.shiftKey ? "prev" : ev.ctrlKey ? "random" : ev.altKey ? "day_night" : "next";
  if (mode === "next") {
    theme = themes[(index + 1) % themes.length];
  } else if (mode === "prev") {
    theme = themes[(index - 1 + themes.length) % themes.length];
  } else if (mode === "random") {
    do {
      theme = themes[Math.floor(Math.random() * themes.length)];
    } while (theme === view_options.theme && themes.length > 1);
  } else if (mode === "day_night") {
    theme =  theme == "night" ? "day" : "night";
  }
  set_theme(theme);
}

function set_theme(theme_new) {
  theme = theme_new;
  if (!embed)
    show_theme_name();
  set_settings({ theme: theme });
  load_theme();
  send_to_room_iframe({ type: "theme_changed", theme });

  // If help is open, reload it for the new theme
  if (!$id("help-widget").classList.contains("hidden"))
    send_to_help_iframe({ type: "theme_changed", theme });
}

let hide_theme_timeout;

function create_theme_overlay() {
  const overlay = document.createElement('div');
  overlay.id = 'theme-overlay';
  document.body.appendChild(overlay);
  return overlay;
}

function show_theme_name() {
  let overlay = $id('theme-overlay');
  if (!overlay) {
    overlay = create_theme_overlay();
  }

  overlay.textContent = theme;
  overlay.style.opacity = '1';

  clearTimeout(hide_theme_timeout);
  hide_theme_timeout = setTimeout(() => {
    hide_theme_timeout = null;
    overlay.remove();
    overlay = null;
  }, 1000);
}

// options -------------------------------------------------------------------

async function get_options(notify_only) {
  // TODO include this with x/stream response?
  notify_only = notify_only ? "1" : "0";
  const query = new URLSearchParams({
    room,
    notify_only,
  });
  const response = await fetch("/x/options?" + query, { cache: "no-cache" });
  if (!response.ok) {
    access_denied = true;
    throw new Error("GET options request failed");
  }
  const data = await response.json();
  // console.log("get_options", data);

  notify_status = data["notify_status"];

  if (notify_only == "1")
    return;

  if (data.redirect) {
    set_room(data.redirect, true);
    return;
  }

  const context = data?.agents?.all?.context ?? "";
  const code = data?.agents?.all?.code_limit ?? "";
  const lines = data?.agents?.all?.lines ?? "";
  const images = data?.agents?.all?.images ?? "";
  const temp = data?.agents?.all?.temp ?? "";
  const mission = data?.mission === "" ? "-" : data?.mission ?? "";
  const name = data?.users?.[user]?.name ?? "";
  const art_model = data?.agents?.all?.art_model ?? (room_nsfw ? config.ART_MODEL_NSFW : config.ART_MODEL_SFW);
  const artist = data?.artist ?? (room_nsfw ? config.ARTIST_NSFW : config.ARTIST_SFW);
  const writer = data?.writer ?? (room_nsfw ? config.WRITER_NSFW : config.WRITER_SFW);
  const show = data?.agents?.all?.show ?? 1;
  const think = data?.agents?.all?.think ?? false;
  const short = data?.agents?.all?.short ?? false;

  // recall button is complex
  const recap = data?.agents?.all?.recap ?? false;
  const recent = (data?.agents?.all?.recall ?? false) && (data?.agents?.all?.recall_recent ?? false);
  const relevant = (data?.agents?.all?.recall ?? false) && (data?.agents?.all?.recall_relevant ?? false);

  let recall;
  if (recap && recent && relevant) recall = 3;
  else if (recap && recent) recall = 2;
  else if (recap) recall = 1;
  else recall = 0;

  const memorize = (data?.agents?.all?.memorize ?? false) ? 1 : 0;

  $id("opt_context").value = context;
  $id("opt_code").value = code;
  $id("opt_lines").value = lines;
  $id("opt_images").value = images;
  $id("opt_temp").value = temp;
  $id("opt_mission").value = mission;
  $id("opt_name").value = name;
  $id("opt_art_model").value = art_model;
  $id("opt_artist").value = artist;
  $id("opt_writer").value = writer;
  active_set("opt_show", show);
  active_set("opt_think", think);
  active_set("opt_short", short);
  active_set("opt_recall", recall);
  active_set("opt_memorize", memorize);

  opt_recall_update_button(recall);
  opt_show_update_button(show);
  opt_artist_changed();
  opt_writer_changed();
  opt_images_apply();

  return data;
}

async function set_options(options) {
  const response = await fetch("/x/options", {
    method: "POST",
    body: JSON.stringify(options),
  });

  if (!response.ok) {
    throw new Error("POST options request failed");
  }

  const data = await response.json();
//  if (data.error) {
//    throw new Error(data.error);
//  }
}

async function opt_context(ev) {
  // console.log("opt_context", ev.target.value.trim());
  let context = ev.target.value.trim();
  context = context === "" ? null : +context;
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          context
        }
      }
    }
  });
}

async function opt_code(ev) {
  let code = ev.target.value.trim();
  code = code === "" ? null : +code;
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          code_limit: code
        }
      }
    }
  });
}

async function opt_lines(ev) {
  let lines = ev.target.value.trim();
  lines = lines === "" ? null : +lines;
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          lines
        }
      }
    }
  });
}

async function opt_images(ev) {
  let images = ev.target.value.trim();
  images = images === "" ? null : +images;
  if (images !== null) {
    if (!await Prompts.confirm("Don't leave vision turned on too long, it'll be slow and costly! Continue?")) {
      images = null;
      ev.target.value = "";
    }
  }
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          images
        }
      }
    }
  });
  opt_images_apply();
}

function opt_images_apply() {
  let images = $id("opt_images").value.trim();
  images = images === "" ? null : +images;
  $id("opt_images").classList.toggle("error", images !== null);
  $id("opt").classList.toggle("error", images !== null);
}

async function opt_temp(ev) {
  let temp = ev.target.value.trim();
  temp = temp === "" ? null : +temp;
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          temp
        }
      }
    }
  });
}

async function opt_mission(ev) {
  let mission = ev.target.value.trim();
  mission = mission === "" ? null : mission === "-" ? "" : mission.trim();
  await set_options({
    room: room,
    options: {
      mission
    }
  });
}

async function opt_name(ev) {
  let name = ev.target.value.trim();
  name = name === "" ? null : name.trim();
  await set_options({
    room: room,
    options: {
      users: {
        [user]: {
          name
        }
      }
    }
  });
}

async function opt_artist(ev) {
  let artist = ev.target.value.trim();
  const artist_default = room_nsfw ? config.ARTIST_NSFW : config.ARTIST_SFW;
  artist = artist === artist_default ? null : artist.trim();
  await set_options({
    room: room,
    options: {
      artist
    }
  });
  opt_artist_changed();
}

async function opt_writer(ev) {
  let writer = ev.target.value.trim();
  const writer_default = room_nsfw ? config.WRITER_NSFW : config.WRITER_SFW;
  writer = writer === writer_default ? null : writer.trim();
  await set_options({
    room: room,
    options: {
      writer
    }
  });
  opt_writer_changed();
}

async function opt_art_model(ev) {
  let art_model = ev.target.value.trim();
  art_model = art_model === "" ? null : art_model;
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          art_model
        }
      }
    }
  });
}

function opt_artist_changed() {
  if (embed) return;
  const artist = $id("opt_artist").value;
  $id("artist").classList.toggle("hidden", artist === "");
}

function opt_writer_changed() {
  if (embed) return;
  const writer = $id("opt_writer").value;
  $id("writer").classList.toggle("hidden", writer === "");
}


async function opt_show(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  let show = active_get("opt_show");
  show = (show + delta + 3) % 3;
  active_set("opt_show", show)
  opt_show_update_button(show);
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          show: show,
        }
      }
    }
  });
}

function opt_show_update_button(show) {
  const $opt_show = $id('opt_show');
  if (show == 0) {
    setTitle($opt_show, "characters don't show images");
  } else if (show == 1) {
    setTitle($opt_show, "characters sometimes show images");
  } else if (show == 2) {
    setTitle($opt_show, "characters always show images");
  }
}

async function opt_think(ev) {
  const think = active_toggle("opt_think")
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          think: Boolean(think),
        }
      }
    }
  });
}

async function opt_short(ev) {
  const short = active_toggle("opt_short")
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          short: Boolean(short),
        }
      }
    }
  });
}

async function opt_recall(ev) {
  const delta = ev.shiftKey || ev.ctrlKey ? -1 : 1;
  let recall = active_get("opt_recall");
  recall = (recall + delta + 4) % 4;
  active_set("opt_recall", recall);
  opt_recall_update_button(recall);
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          recap: recall >= 1,
          recall: recall >= 2,
          recall_recent: recall >= 2,
          recall_relevant: recall == 3,
        }
      }
    }
  });
}

function opt_recall_update_button(recall) {
  const $opt_recall = $id('opt_recall');
  if (recall == 0) {
    $opt_recall.innerHTML = icons["opt_recall"]
    setTitle($opt_recall, "recall: none");
  } else if (recall == 1) {
    $opt_recall.innerHTML = icons["opt_recall_1"]
    setTitle($opt_recall, "recall: recap of this chat");
  } else if (recall == 2) {
    $opt_recall.innerHTML = icons["opt_recall_2"]
    setTitle($opt_recall, "recall: recap of this chat, and recent chats");
  } else if (recall == 3) {
    $opt_recall.innerHTML = icons["opt_recall_3"]
    setTitle($opt_recall, "recall: recap of this chat, recent chats, and relevant older chats");
  }
}

async function opt_memorize(ev) {
  const memorize = active_toggle("opt_memorize")
  await set_options({
    room: room,
    options: {
      agents: {
        all: {
          memorize: Boolean(memorize),
        }
      }
    }
  });
}

async function voice_all(ev) {
  view_options.voice_all = !view_options.voice_all;
  view_options.voice_tts = view_options.voice_stt = view_options.voice_vad = view_options.voice_auto = view_options.voice_send = view_options.voice_all;
  view_options_apply();
}

async function voice_tts(ev) {
  view_options.voice_tts = !view_options.voice_tts;
  if (!view_options.voice_tts) {
    view_options.voice_auto = 0;
  }
  view_options_apply();
}

async function voice_stt(ev) {
  view_options.voice_stt = !view_options.voice_stt;
  if (!view_options.voice_stt) {
    view_options.voice_pass_through = 0;
    view_options.voice_vad = 0;
    view_options.voice_send = 0;
  }
  view_options_apply();
}

async function voice_vad(ev) {
  view_options.voice_vad = !view_options.voice_vad;
  if (view_options.voice_vad) {
    view_options.voice_stt = 1;
  }
  view_options_apply();
}

async function voice_auto(ev) {
  view_options.voice_auto = !view_options.voice_auto;
  if (view_options.voice_auto) {
    view_options.voice_tts = 1;
  }
  view_options_apply();
}

async function voice_pass_through(ev) {
  view_options.voice_pass_through = !view_options.voice_pass_through;
  if (view_options.voice_pass_through) {
    view_options.voice_stt = 1;
  }
  view_options_apply();
}

async function voice_send(ev) {
  view_options.voice_send = !view_options.voice_send;
  if (view_options.voice_send) {
    view_options.voice_stt = 1;
    view_options.voice_vad = 1;
  }
  view_options_apply();
}

async function voice_starred(ev) {
  view_options.voice_starred = !view_options.voice_starred;
  view_options_apply();
}

async function setup_icons() {
  await $import("icons");
  icons = modules.icons.icons;
  for (const prefix of ["mod", "add", "opt", "nav", "pages", "scroll", "select", "room_ops"]) { //, "filter"]) {
    icons[`${prefix}_cancel`] = icons[prefix]; // icons["x"];
  }
//  icons["edit_close"] = icons["x"];
  for (const prefix of ["edit", "help"]) {
    icons[`${prefix}_close`] = icons[prefix];
  }
  // icons["edit_close"] = icons["edit"];
  icons["help_close"] = icons["x"]; // icons["help"];
  icons["system_message_close"] = icons["x"];
  icons["notifications_list_clear"] = icons["x"];
  for (const prefix of ["rec", "rec_preview"]) {
    icons[`${prefix}_cancel`] = icons["x_large"];
  }
  for (const id of ["rec_save", "rec_preview_save", "edit_save"]) {
    icons[id] = icons["tick"];
  }
  icons["mod_undo"] = icons["x_large"];
  icons["mod_clean"] = icons["view_clean"];
  icons["mod_retry"] = icons["undo"];
  icons["edit_reset"] = icons["undo"];
  icons["edit_clear"] = icons["mod_clear"];
  icons["media_delete"] = icons["mod_clear"];
  icons["mod_edit"] = icons["edit"];
//  icons["room_ops_move"] = icons["select_move"];
  icons["access_denied"] = icons["x_large"];
  icons["add_file_2"] = icons["add_file"];
  icons["font_contract"] = icons["font_expand"];
  icons["mod_auto"] = icons["auto"];

  icons["help_undo"] = icons["x_large"];
  icons["help_retry"] = icons["undo"];
  icons["help_archive"] = icons["mod_archive"];
  icons["mod_archive_2"] = icons["mod_archive"];
  icons["help_clear"] = icons["mod_clear"]

  icons["view_advanced"] = icons["view_mode_standard"]; // XXX check this
  icons["view_standard"] = icons["view_mode_simple"];

//  icons["room_ops_copy"] = icons["copy"];  // TODO remove this
  icons["select_copy"] = icons["copy"];

  icons["filter_2"] = icons["filter"];
  icons["scroll_end_2"] = icons["scroll_end"];

  for (const id in icons) {
    let el = $id(id);
    if (el)
      setup_icon(id, el);
    else
      for (el of $$("."+id))
        setup_icon(id, el);
  }
}

function setup_icon(id, el) {
  const text = el.textContent;
  el.title = el.title || text;
  el.innerHTML = icons[id];
}

// math input ----------------------------------------------------------------

async function add_math_input(ev) {
  if (ev.inputType === "insertLineBreak")
    await add_math(ev);
}

async function add_math(ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }
  await $script("script_mathlive", "https://unpkg.com/mathlive");
  MathfieldElement.soundsDirectory = null;
  MathfieldElement.keypressVibration = null;
  // hide normal input, show the <math-field> container
  if (active_toggle("add_math")) {
    // if any text in selected in content, put it in the math input
    // TODO perhaps expand from caret to the surrounding math delimiters :/
    let selected_text = $content.value.substring($content.selectionStart, $content.selectionEnd);
    // strip $ from both ends
    selected_text = selected_text.replace(/^\$|\$$/g, "");
    $math_input.value = selected_text;
    hide($content);
    show($math_input);
    $math_input.focus();
  } else {
    hide($math_input);
    show($content);
    $content.focus();

    // insert $id("math-input").value into the content field at the cursor
    let tex_math = $math_input.value.trim();
    if (tex_math)
      tex_math = "$" + tex_math + "$";
    $math_input.value = "";
    setRangeText($content, tex_math, $content.selectionStart, $content.selectionEnd);
  }
}

// printing ------------------------------------------------------------------

async function print_chat(ev) {
  ev.preventDefault();  /* doesn't! WTF */
  // TODO: view options! could save them in local storage in the room, maybe?
  const url = room_url() + "?snapshot=1#print";
  window.location.href = url;
}

// embedding e.g. help overlay -----------------------------------------------

function setup_embed_vs_main_ui() {
  if (embed)
    return setup_embed_ui();
  return setup_main_ui();
}

function setup_main_ui() {
  // show all UI controls
  show("top");
  show("inputrow");
  setup_main_ui_shortcuts();
}

function setup_embed_ui() {
  // hide main controls other than the send button
  for (const $e of $$("#input_main > button:not(#send)"))
    hide($e);
  show("inputrow");

  add_shortcuts(shortcuts.message, [
    ['ctrl+enter', () => send(), 'Send message'],
    ['alt+z', undo, 'Undo last message', ADMIN],
    ['ctrl+alt+z', (ev) => undo(ev, true), 'Erase last message', ADMIN],
    ['alt+r', retry, 'Retry last action', ADMIN],
    ['ctrl+alt+r', (ev) => retry(ev, true), 'Retry last action', ADMIN],
    ['alt+x', clear_chat, 'Clear messages', ADMIN],
    ['shift+alt+a', archive_chat, 'Archive chat', ADMIN],
    ['shift+alt+h', rerender_html, 'Re-render HTML', ADMIN],
  ]);
  return;
}

// help and info -------------------------------------------------------------

function setup_help() {
  help_room = `${user}/help`;
  qa_room = `${user}/qa`;
  help_url = config.ALLYCHAT_CHAT_URL + `/#${help_room}`;
  qa_url = config.ALLYCHAT_CHAT_URL + `/#${qa_room}`;
  $id("help_link").href = help_url;
  $id("qa_link").href = qa_url;

  $on($id("help"), "click", help_click);

  $on($id("help_close"), "click", () => help_click());
  $on($id("help_undo"), "click", () => help_op("undo"));
  $on($id("help_retry"), "click", () => help_op("retry"));
  $on($id("help_archive"), "click", () => help_op("archive"));
  $on($id("help_clear"), "click", () => help_op("clear"));

  for (const $e of $$("#help-widget-header a")) {
    $on($e, "click", handleHelpLinkClick);
  }
}

async function help_click(ev) {
  // if shift, ctrl pressed, do the default action
  if (ev && (ev.shiftKey || ev.ctrlKey))
    return;
  if (ev)
    ev.preventDefault();
  // if alt pressed, open in this window
  if (ev && (ev.altKey)) {
    await set_room(view_options.advanced > 0 ? qa_room : help_room);
    return;
  }
  // for normal click, we open a magic embedded chat on the help room!!
  view_options.help = view_options.help ? -view_options.help : 1;
  view_options_apply();
}

function help_op(op) {
  send_to_help_iframe({ type: "op", op: op });
}

async function ensure_embed_scripts() {
  await Promise.all([
    $script("script_embed", "/embed.js"),
    $style("style_embed", "/embed.css"),
  ]);
}

function handleHelpLinkClick(event) {
  const linkElement = this;
  const targetHref = linkElement.href;

  if (event.shiftKey || event.ctrlKey)
    return true;

  event.preventDefault();

  if (event.altKey) {
    window.top.location.href = targetHref;
    return false;
  }

  let i = 1;
  for (const $l of [...$$("#help-widget-header a")].filter(is_showing)) {
    if ($l === linkElement && i != view_options.help) {
      view_options.help = i;
      view_options_apply()
      break;
    }
    ++i;
  }

  const targetIframe = $id('help-frame');
  targetIframe.contentWindow.location.replace(targetHref);

  return false;
}

// controls layout hack; Firefox and Safari don't do flex wrap properly ------

export function controls_resized(entry) {
  // if (!(isFirefox || isSafari))
  //   return;
  if (!entry) {
    for (const controls of $$(".controls"))
      controls_resized({target: controls})
    return;
  }
  const $controls = entry.target;
  $controls.style.removeProperty("width");
  $controls.style.width = $controls.scrollWidth + 'px';
}

function controls_layout_hack_for_firefox_and_safari() {
  const observer = new ResizeObserver((entries) => entries.forEach(controls_resized));
  for (const controls of $$(".controls"))
    observer.observe(controls);
}

// iOS hack to reload on pull down -------------------------------------------

let do_reload = false;

function iOS_reload_scroll(ev) {
  // $id("debug").textContent = -window.scrollY;
  const $reload_icon = $id("reload_icon");
  if (do_reload && window.scrollY >= -50) {
    reload_page();
  } else if (window.scrollY < -100) {
    do_reload = true;
    $reload_icon.firstChild.style.color = "#7f7";
  } else if (window.scrollY < -10) {
    show($reload_icon);
    const rotation = Math.min(2 * (-window.scrollY-10), 360);
    $reload_icon.style.transform = `translateX(-50%) rotate(${rotation}deg)`;
  } else {
    hide($reload_icon)
  }
}

// selection -----------------------------------------------------------------

function select_click(ev) {
  set_top_left("top_left_select");
  mode_options.select = true;
  send_to_room_iframe({ type: "set_mode_options", ...mode_options });
}

function select_cancel(ev) {
  set_top_left();
  mode_options.select = false;
  send_to_room_iframe({ type: "set_mode_options", ...mode_options });
}

// filter images -------------------------------------------------------------

// function load_filter() {
//   const filterValue = view_options.filter ?? get_filter_default();
//
//   $id('filter_query').value = filterValue;                                     // console.log("=== load_filter ===", "view_options.filter:", view_options.filter, "FILTER_DEFAULT:", get_filter_default(), "Resolved:", filterValue, "Set input to:", $id('filter_query').value);
//   active_set("filter", view_options.filter != "");
// }
//
// function save_filter() {
//   view_options.filter = $id('filter_query').value;                             // console.log("=== save_filter START ===", "Before:", view_options.filter, "Input value:", $id('filter_query').value, "FILTER_DEFAULT:", get_filter_default());
//   active_set("filter", view_options.filter != "");
//
//   if (view_options.filter == get_filter_default()) {
//     view_options.filter = null;                                                // console.log("  Filter matches DEFAULT - reset to null. Final:", view_options.filter);
//   }                                                                            // else { console.log("  Filter is custom - keeping value:", view_options.filter); }
//
//                                                                                // console.log("=== save_filter END ===", "Final filter:", view_options.filter);
// }
//
// function filter_changed(ev) {
//   save_filter();                                                               // console.log("=== filter_changed ===", "Event:", ev?.type, "Target:", ev?.target, "Value:", ev?.target?.value);
//
//   view_options_apply();                                                        // console.log("  Called view_options_apply()");
// }

/* system messages -------------------------------------------------------- */

async function setup_system_message(nag) {
  if (!nag)
    return;
  const system_message = $id('system_message');
  const system_message_content = $id('system_message_content');
  system_message_content.innerHTML = nag;
  show(system_message);
  $on(system_message, 'click', () => hide_system_message());
  $on($id("system_message_close"), 'click', dismiss_system_message);
}

function hide_system_message() {
  $id('system_message').remove();
}

function dismiss_system_message(ev) {
  ev.stopPropagation();
  hide_system_message();
  // don't await it:
  fetch(`/x/nag_remove`, {
    method: "POST",
  });
}


/* NSFW Zone warning overlay ---------------------------------------------- */

let nsfw_zone_gate_delay_timeout;

export async function nsfw_zone_gate(show_it) {
  if (!show_it) {
    hide($id('nsfw-warning'));
    clearTimeout(nsfw_zone_gate_delay_timeout);
    nsfw_zone_gate_delay_timeout = null;
    return;
  }

  // localStorage.removeItem('nsfw_zone'); // XXX for testing
  const nsfwSetting = localStorage.getItem('nsfw_zone');

  // No action if already accepted
  if (nsfwSetting === "1")
    return;

  // Show overlay if not yet confirmed
  show($id('nsfw-warning'));
  $id('nsfw-warning').focus();

  // Encourage user to read the messages
  const btn = $id('nsfw-warning-yes');
  btn.disabled = true;

  const $$cb = Array.from($$('#nsfw-warning li input'));
  for (const $cb of $$cb) {
    $cb.checked = false;
    $cb.disabled = true;
    $on($cb, 'change', () => {
      const $em = $id($cb.id.replace('cb', 'em'));
      $em.classList.toggle("invisible", !$cb.checked);
      const all_checked = $$cb.every(cb => cb.checked);
      btn.disabled = !all_checked;
    });
  }

  const delay = 1000;

  const $$li = Array.from($$('#nsfw-warning li:not(:has(input))'));
  await $wait(delay);

  for (let i = 0; ; ++i) {
    if (i == $$li.length)
      break;
    const $li = $$li[i];
    $li.classList.add("highlight");
    const $em = $id($li.id.replace('con', 'em'));
    $em.classList.remove("invisible");
    await $wait(delay);
  }

  for (const $cb of $$cb)
    $cb.disabled = false;
}

export function nsfw_zone_set(accepted) {
  if (nsfw_zone_gate_delay_timeout)
    nsfw_zone_gate(false);

  // Show NSFW nav buttons if accepted
  const nav_nsfw = $id('nav_nsfw');
  show(nav_nsfw, accepted !== "0");

  if (accepted == null)
    return localStorage.removeItem('nsfw_zone');

  localStorage.setItem('nsfw_zone', accepted);
  if (accepted !== "1")
    return go_home()

  hide($id('nsfw-warning'));

  // console.log("NSFW yes");
}

export function nsfw_zone_init() {
  $on($id('nsfw-warning-no'), 'click', () => nsfw_zone_set("0"));
  $on($id('nsfw-warning-yes'), 'click', () => nsfw_zone_set("1"));
  // TODO show if room is NSFW and not yet accepted
  const nsfwSetting = localStorage.getItem('nsfw_zone');

  // Hide NSFW nav buttons if explicitly opted out
  if (nsfwSetting !== "0")
    show($id('nav_nsfw'));
}

export function nsfw_zone_room_changed() {
  const in_nsfw_zone = room.startsWith("nsfw/");
  nsfw_zone_gate(in_nsfw_zone);
}

function remove_nsfw_options() {
  const $$options = Array.from($$("option.nsfw"));
  for (const $o of $$options) {
    $o.remove();
  }
}

// TODO remove export when no longer needed for testing

// Run on page load
// handleNSFWAccess();

// update room status --------------------------------------------------------

let at_end = true;

function update_room_status(data) {
  const $scroll_end_2 = $id("scroll_end_2");
  if (data.scroll_at_end) {
    at_end = true;
    // console.log("update_room_status: at end");
    $scroll_end_2.innerHTML = icons["scroll_home"];
    setTitle($scroll_end_2, "start of room: home");
    active_reset("scroll_end_2");
    // $scroll_end_2.classList.add("active");
  } else {
    at_end = false;
    // console.log("update_room_status: not at end");
    $scroll_end_2.innerHTML = icons["scroll_end"];
    setTitle($scroll_end_2, "end of room: end");
    // $scroll_end_2.classList.remove("active");
  }
}

// view option ---------------------------------------------------------------

let view_option_skip_alt = false;

function view_option(ev) {
  // holding alt/option shows option controls in simple mode
  // pressing alt/option toggles option controls in other modes
  // if not in input_main controls, return to them and show options
  // This sucks on Opera, but IDK what else to do with it.
  // Maybe a conventional slider button!
//  const key = isOpera ? "Control" : "Alt";
  const key = "Alt";
  if (ev.key !== key) // || view_options.advanced > 1)
    return;
  $content.placeholder = "";
  if (simple && HOLD_ALT) {
    $body.classList.toggle("option", ev.type === "keydown");
  } else if (ev.type === "keyup" && controls == "input_main" && !view_option_skip_alt) {
    $body.classList.toggle("option");
  } else if (ev.type === "keyup" && controls !== "input_main" && !view_option_skip_alt) {
    if (!editor_file)
      set_controls();
    $body.classList.toggle("option");
  } else {
    view_option_skip_alt = false;
    return;
  }
  // prevent default action of moving focus to menu bar
  if (ev.type === "keyup")
    ev.preventDefault();
  controls_resized();
}

function simple_mode_toggle_controls(event) {
  $body.classList.toggle("option")
  set_controls();
  controls_resized();
}

// swipe detection -----------------------------------------------------------

function fn_null() {}

class SwipeDetector {
    constructor(element, options = {}) {
        this.element = element;
        this.options = {
            minDistance: options.minDistance || 50,
            maxTime: options.maxTime || 1000,
            onSwipeLeft: options.onSwipeLeft || fn_null,
            onSwipeRight: options.onSwipeRight || fn_null,
            onSwipeUp: options.onSwipeUp || fn_null,
            onSwipeDown: options.onSwipeDown || fn_null,
        };

        this.startX = 0;
        this.startY = 0;
        this.endX = 0;
        this.endY = 0;
        this.startTime = 0;

        // Bind methods to maintain correct 'this' context
        this.handleTouchStart = this.handleTouchStart.bind(this);
        this.handleTouchEnd = this.handleTouchEnd.bind(this);

        // Initialize touch listeners
        this.init();
    }

    init() {
        this.element.addEventListener('touchstart', this.handleTouchStart);
        this.element.addEventListener('touchend', this.handleTouchEnd);
    }

    destroy() {
        this.element.removeEventListener('touchstart', this.handleTouchStart);
        this.element.removeEventListener('touchend', this.handleTouchEnd);
    }

    handleTouchStart(event) {
        const touch = event.touches[0];
        this.startX = touch.clientX;
        this.startY = touch.clientY;
        this.startTime = new Date().getTime();
    }

    handleTouchEnd(event) {
        const touch = event.changedTouches[0];
        this.endX = touch.clientX;
        this.endY = touch.clientY;

        const deltaX = this.endX - this.startX;
        const deltaY = this.endY - this.startY;
        const elapsedTime = new Date().getTime() - this.startTime;

        if (elapsedTime <= this.options.maxTime) {
            // Check horizontal swipe
            if (Math.abs(deltaX) >= this.options.minDistance) {
                if (deltaX > 0) {
                    this.options.onSwipeRight();
                } else {
                    this.options.onSwipeLeft();
                }
            }

            // Check vertical swipe
            if (Math.abs(deltaY) >= this.options.minDistance) {
                if (deltaY > 0) {
                    this.options.onSwipeDown();
                } else {
                    this.options.onSwipeUp();
                }
            }
        }
    }
}

function setup_view_option_swipe() {
  const swipeDetector = new SwipeDetector($content, {
      onSwipeLeft: simple_mode_toggle_controls,
      onSwipeRight: simple_mode_toggle_controls,
  });

  //swipeDetector.destroy();
}

function hide_placeholder() {
  $content.placeholder = "";
}

// beta_test: put users' settings into a certain state for testing -----------

const beta_test_users = ["sam"]; // null for all

function beta_test() {
  const beta_test = view_options.beta_test;
  const done = view_options.beta_test_done;
  const do_beta = !beta_test_users || beta_test_users.includes(user);

  // console.log(`beta_test ${beta_test} done ${done}`);

  if (!do_beta)
    return;

  if (beta_test == done) {
    // console.log("beta_test already done");
    // pass
  } else if (beta_test == "simple2" && view_options.advanced >= 0) {
    // console.log("beta_test activated");
    view_options.source = 0;
    view_standard();
  } else {
    // console.log("beta_test not done");
    // unknown or obsolete beta test, remove it!
  }

  view_options.beta_test_done = beta_test;
  delete view_options.beta_test;
  view_options_apply();
}

// usage ---------------------------------------------------------------------

let view_prev;
async function usage() {
  if (view == "view_usage") {
    $id("usage").classList.remove("back");
    setTitle($id("usage"), "usage");
    set_view(view_prev);
    return;
  }

  view_prev = view;
  $id("view_usage").innerHTML = "";
  set_view("view_usage");
  $id("usage").classList.add("back");
  setTitle($id("usage"), "back");

  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function formatCost(cost) {
    if (cost === 0) return "$0";
    if (cost >= 0.01) return "$" + cost.toFixed(4);
    return "$" + cost.toFixed(6);
  }

  function parseUsageLog(text) {
    let records = [];
    let lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line) continue;
      let f = line.split("\t");
      if (f.length < 9) continue;
      records.push({
        timestamp: f[0],
        model: f[3],
        agent: f[4],
        cost: parseFloat(f[8]) || 0
      });
    }
    return records;
  }

  function strip_model_providers(records) {
    for (const record of records) {
      record.model = record.model.replace(/:.*/, "");
    }
  }

  function filterMonth(ym, records) {
    return records.filter(function(r) { return r.timestamp.slice(0, 7) === ym; });
  }

  function getDaysInMonthUTC(dateObj) {
    const year = dateObj.getUTCFullYear();
    const monthIndex = dateObj.getUTCMonth();

    // Create a new Date object for the 0th day of the next month, i.e. last day of this month.
    const nextMonthZeroDay = new Date(Date.UTC(year, monthIndex + 1, 0));

    return nextMonthZeroDay.getUTCDate();
  }

  function buildSummary(date, records) {
    // let maxDay = date.getUTCDate();
    let maxDay = getDaysInMonthUTC(date);
    let totalCost = 0;
    let dailyCosts = new Array(maxDay + 1).fill(0);
    let agentMap = {};

    for (let i = 0; i < records.length; i++) {
      let r = records[i];
      totalCost += r.cost;
      let day = parseInt(r.timestamp.slice(8, 10), 10);
      if (day >= 1 && day <= maxDay) dailyCosts[day] += r.cost;
      if (!agentMap[r.agent]) agentMap[r.agent] = {cost: 0, models: {}};
      agentMap[r.agent].cost += r.cost;
      agentMap[r.agent].models[r.model] = true;
    }

    let agentData = Object.keys(agentMap).map(function(name) {
      return {name: name, cost: agentMap[name].cost, models: Object.keys(agentMap[name].models).sort()};
    });
    agentData.sort(function(a, b) {
      return b.cost !== a.cost ? b.cost - a.cost : a.name.localeCompare(b.name);
    });

    return {totalCost: totalCost, dailyCosts: dailyCosts, maxDay: maxDay, agentData: agentData};
  }

  function renderDailyChart(dailyCosts, maxDay) {
    let maxCost = 0;
    for (let d = 1; d <= maxDay; d++) {
      if (dailyCosts[d] > maxCost) maxCost = dailyCosts[d];
    }
    if (maxCost === 0) maxCost = 1;

    let bars = "", labels = "";
    for (let d = 1; d <= maxDay; d++) {
      if (dailyCosts[d] === 0) {
        bars   += '<div class="day-bar day-bar--empty" style="height:0%;" title="Day ' + d + ': ' + formatCost(dailyCosts[d]) + '"></div>';
        labels += '<div class="day-label">' + d + '</div>';
      } else {
        let pct = (dailyCosts[d] / maxCost * 100).toFixed(1);
        bars   += '<div class="day-bar" style="height:' + pct + '%;" title="Day ' + d + ': ' + formatCost(dailyCosts[d]) + '"></div>';
        labels += '<div class="day-label">' + d + '</div>';
      }
    }
    return '<div class="daily-chart"><div class="bar-row">' + bars + '</div><div class="label-row">' + labels + '</div></div>';
  }

  function renderAgentChart(agentData) {
    if (!agentData.length) return "<p>No data.</p>";
    let maxCost = agentData[0].cost || 1;
    let html = "";
    for (let i = 0; i < agentData.length; i++) {
      let a = agentData[i];
      let pct = (a.cost / maxCost * 100).toFixed(1);
      html += '<div class="agent-row">'
            + '<div class="agent-name">' + escapeHtml(a.name) + '<br><small>' + escapeHtml(a.models.join(", ")) + '</small></div>'
            + '<div class="agent-bar-wrap"><div class="agent-bar" style="width:' + pct + '%;" title="' + formatCost(a.cost) + '"></div></div>'
            + '<div class="agent-cost">' + formatCost(a.cost) + '</div>'
            + '</div>';
    }
    return html;
  }

  function renderSummary(month_display, summary) {
    let patreon = "";
    if (user_nsfw) {
      patreon = '<div style="float:right">Patreon: <a href="' + escapeHtml(config.PATREON_SFW) + '">SFW</a> | <a href="' + escapeHtml(config.PATREON_NSFW) + '">NSFW</a></div>';
    } else {
      patreon = '<div style="float:right"><a href="' + escapeHtml(config.PATREON_SFW) + '">Patreon</a></div>';
    }
    let html = `
      ${patreon}
      <div style="display: flex; gap: var(--pad);">
        <button id="usage_prev" title="previous month" aria-label="previous month"><i class="bi bi-caret-left-fill i20"></i></button>
        <button id="usage_next" title="next month" aria-label="next month"><i class="bi bi-caret-right-fill i20"></i></button>
      </div>
      <h3>Usage for ${month_display}</h3>
      <p><strong>Total: ${formatCost(summary.totalCost)}</strong></p>
      <h4>Daily Cost</h4>
      ${renderDailyChart(summary.dailyCosts, summary.maxDay)}
      <h4>Cost by Agent</h4>
      ${renderAgentChart(summary.agentData)}
    `;
    $id("view_usage").innerHTML = html;
  }

  function monthUTC(date) {
    const year = date.getUTCFullYear();
    const month = (date.getUTCMonth() + 1).toString().padStart(2, '0');
    const utcYearMonth = `${year}-${month}`;
    return utcYearMonth;
  }

  function monthUTCDisplay(date) {
    const options = {
      year: 'numeric',
      month: 'long',
      timeZone: 'UTC'
    };

    const formattedDate = new Intl.DateTimeFormat(undefined, options).format(date);

    return formattedDate;
  }

  function addMonthsUTC(yyyy_mm, n) {
    const [year, month] = yyyy_mm.split('-').map(Number);
    let date = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    date.setUTCMonth(date.getUTCMonth() + n);
    return date;
  }

  function usageNav(month, n) {
    const date = addMonthsUTC(month, n)
    showUsageForMonth(date);
  }

  async function showUsageForMonth(date) {
    let month = monthUTC(date);
    let month_display = monthUTCDisplay(date);

    const _usageUrl = ROOMS_URL + "/" + user + "/usage." + month + ".log";

    try {
      const r = await fetch(_usageUrl + "?" + Date.now(), { // prevent caching
        credentials: 'include',
        cache: 'no-cache',
      });

      let records;
      if (r.status === 404) {
        // $id("view_usage").textContent = "No usage data for .";
        records = [];
      } else if (!r.ok) {
        throw new Error("HTTP " + r.status);
      } else {
        const text = await r.text();
        records = filterMonth(month, parseUsageLog(text || ""));
        strip_model_providers(records);
      }

      const summary = buildSummary(date, records);
      renderSummary(month_display, summary);
      $on($id("usage_prev"), "click", () => usageNav(month, -1))
      $on($id("usage_next"), "click", () => usageNav(month, 1))
    } catch (e) {
      $id("view_usage").textContent = "Error loading usage data: " + e.message;
    }
  }

  const now = new Date();
  await showUsageForMonth(now);
}


// combo boxes ---------------------------------------------------------------

function handle_combo_focus(event) {
  const el = event.target;
  // Store value in placeholder so it stays visible as a hint
  el.placeholder = el.value;
  // Clear value to force datalist to show all options
  el.value = '';
}

function handle_combo_blur(event) {
  const el = event.target;
  // Restore original value if the user didn't type/select anything new
  if (el.value === '') {
    el.value = el.placeholder;
    el.placeholder = el.dataset.placeholder;
  }
  // " " stands for empty string, because datalist doesn't work with an empty string
  // delay to account for several change / blur events one after another :(
  if (el.value === ' ') {
    setTimeout(() => {
        el.value = '';
        el.placeholder = el.dataset.placeholder;
    }, 0);
  }
}

function handle_combo_change(event) {
  const el = event.target;
  el.blur();
}

function setup_combo_boxes() {
  for (const el of $$("input[list]")) {
    el.dataset.placeholder = el.placeholder;
    $on(el, "focus", handle_combo_focus);
    $on(el, "change", handle_combo_change);
    $on(el, "blur", handle_combo_blur);
  }
}


// reactions -----------------------------------------------------------------

async function set_prompt_default(text, select) {
  // hacky
  await $wait(100);
  const dialog_input = document.querySelector('dialog[role="dialog"] input');
  if (!dialog_input) {
    console.log("Did not find Prompts.prompt dialog");
    return;
  }
  dialog_input.value = text;
  if (select)
    dialog_input.select();
}

async function react_to_message(id, comment, reaction, reaction_old, prefill) {
  if (comment) {
    // hacky
    if (prefill)
      set_prompt_default(prefill, !prefill.endsWith(" "));
    const comment = await Prompts.prompt("Comment?");
    if (comment === null)
      return;
    reaction = comment;
  }
  if (reaction === reaction_old)
    return;
  if (!comment && reaction === "" && reaction_old) {
    const emoji = reaction_old.match(/^\p{RGI_Emoji}/v)?.[0];
    const was_comment = !emoji || reaction_old.length > emoji.length;
    if (was_comment && !await Prompts.confirm("Remove your comment?"))
      return;
  }
  await send_text(`<ac react=${id}>` + encode_entities(reaction.trim()));
  active_dec("send");  // FIXME this is wonky
}

// copy message --------------------------------------------------------------

async function copy_message(id) {
  const message = await get_message(id);
  const text = message.content.trim();
  drop_from_iframe(text);  // copy into the input and clipboard
  // if (isMobile)
  //   drop_from_iframe(text);
  // else
  //   navigator.clipboard.writeText(text);
}

async function get_message(id) {
  const query = new URLSearchParams({
    room, id
  });
  const response = await fetch("/x/message?" + query, { cache: "no-cache" });
  if (!response.ok)
    throw new Error("GET message request failed");
  const message = await response.json();
  message.content = message.content.replace(/<\/?ac.*?>/, "");  // remove any <ac edit="123">
  return message;
}

// edit message --------------------------------------------------------------

async function edit_message(id) {
  const message = await get_message(id);
  editing_message = id;
  editing_message_prev_content = $content.value;
  $body.classList.add("edit_message");
  const text = message.content.trim() + ($content.value ? "\n\n" : "");
  content_insert(text, 0);
  const length = $content.value.length;
  $content.setSelectionRange(length, length);
  message_changed();
}

function edit_message_cancel() {
  if (editing_message === null)
    return;
  editing_message = null;
  $body.classList.remove("edit_message");
  set_content(editing_message_prev_content, true);  // FIXME undo option doesn't work!
  editing_message_prev_content = null;
}

function edit_last_message() {
  if (lastMessageId !== null)
    edit_message(lastMessageId);  // async
}

// download zip file ---------------------------------------------------------

async function download_zip_confirm(ev) {
  ev.preventDefault();
  const a = ev.target.closest("a")

  const confirmed = await Prompts.confirm("Download a zip of all your private files?");

  if (confirmed)
    window.location.href = a.href;
}

// notifications -------------------------------------------------------------

const notify_options = ["none", "me", "all", "off"];

function notify_show_status() {
  // a bit complex as we want to distinguish specific vs inherited setting
  const [specific, inherited] = notify_status;
  const effective = specific == "none" ? inherited : specific;
	const effective_ix = notify_options.indexOf(effective);
	const specific_ix = notify_options.indexOf(specific);
	let extra_text = ["", " - when mentioned", " - on any message", " - blocked"][effective_ix];
  if (specific == "none" && inherited != "none")
    extra_text += " - inherited";
	const icon = "notify_" + effective;
	const text = "notify: " + effective + extra_text;
	const $notify = $id('notify');
	$notify.innerHTML = icons[icon];
	setTitle($notify, text);
	active_set("notify", effective_ix == 0 ? 0 : specific_ix == 0 ? -1 : 1);
}

async function notify_clicked(ev) {
  const sub = await notify_ensure_subscribed();
  if (!sub) {
    await error("notify");
    return;
  }

  const [specific, inherited] = notify_status;
	let specific_ix = notify_options.indexOf(specific || "none");
  const delta = ev && ev.shiftKey ? -1 : 1;
  specific_ix = (specific_ix + delta + notify_options.length) % notify_options.length;
  const status = notify_options[specific_ix];

  const response = await fetch('/x/watch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({room, status}),
  });
  if (!response.ok) {
    console.error("Notify watch request failed");
    await error("notify");
    return;
  }

  notify_status[0] = status;

  notify_show_status();
}

async function notify_ensure_subscribed() {
	const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();

  if (sub)
    return sub;

	const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
		console.error('Permission to display notifications was denied');
    return null;
  }

	sub = await reg.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: config.ALLYCHAT_WEBPUSH_VAPID_PUBLIC_KEY,
	});

  const response = await fetch('/x/subscribe', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({subscription: sub}),
  });
  if (!response.ok) {
    console.error("Notify subscribe request failed");
  }

  return sub;
}

async function notify_unsubscribe() {
  const confirmed = await Prompts.confirm("Unsubscribe from push notifications?");

  if (!confirmed)
    return;

	const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  await sub.unsubscribe();
  const response = await fetch('/x/unsubscribe', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({endpoint: sub.endpoint}),
  });
  if (!response.ok) {
    console.error("Notify unsubscribe request failed");
  }
}

function notify_check_support() {
	return 'serviceWorker' in navigator && 'PushManager' in window;
}

// TODO will need a list of all watched pages somewhere, text file sounds good, to edit

function notify_main() {
	if (!notify_check_support()) {
		console.error('This browser does not support push notifications');
		$id('notify').classList.add('hidden');
		return;
	}
	$on($id('notify'), 'click', notify_clicked);
	$on($id('notify_unsub'), 'click', notify_unsubscribe);
}

function notifications_click(ev) {
  let open = $id("notifications").classList.contains("back");
  open = !open;
  $id("notifications").classList.toggle("back", open);
  show("notifications_list", open);
}

let notifications = [];

async function setup_notifications(notify) {
  // console.log("setup_notifications");
  if (notify === undefined) {
    const user_dir = "/users/" + user;
    const notify_response = await fetch(user_dir + "/notifications.txt?" + Date.now());
    notify = notify_response.ok ? await notify_response.text() : "";
  }
  const container = $id('notifications_list_content');
  container.innerHTML = '';
  if (!notify) {
    hide("notifications_list");
    hide("notifications");
    $id("notifications").classList.remove("back");
    active_reset("notifications");
    return;
  }
  show("notifications");
  if (!active_get("notifications")) {
    await flash($id("notifications"), "active", 3);
  }
  active_set("notifications");
  notifications = notify.trim().split('\n');
  for (const room of notifications) {
    const a = document.createElement('a');
    a.href = '#' + room;
    a.textContent = room;
    container.appendChild(a);
    container.appendChild(document.createTextNode('\n'));
  }

  if (view_active)
    remove_current_room_from_notifications();
}

async function remove_current_room_from_notifications() {
  if (notifications.indexOf(room) >= 0) {
    // also remove locally because it doesn't always sync up, IDK why, some race condition I guess
    notifications = notifications.filter(x => x !== room);
    await setup_notifications(notifications.join("\n"));
    await remove_notifications(room);
  }
}

let view_active = true;

async function visibility_change() {
  const active = document.visibilityState === "visible";
  if (active === view_active)
    return;
  view_active = active;
  // let's delay this slightly, as it's better to update the presence first to avoid double notifications
  if (!active)
    return;
  await $wait(250);
  await remove_current_room_from_notifications();
}

function notifications_list_click(ev) {
  if (ev.target.tagName !== "A")
    return;
  const room = ev.target.innerText;
  remove_notifications(room);
}

function notifications_list_clear_click(ev) {
  remove_notifications();
}

async function remove_notifications(room) {
  const response = await fetch('/x/notification_clear', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({room}),
  });
  if (!response.ok) {
    console.error("Notification clear request failed");
  }
}

// TODO check if permission already granted / subscription already exists
// TODO if already subscribed, we need to just pass the room name
// TODO enable to unsubscribe from a room
// TODO enable to cancel subscription entirely
// TODO possibly a UI to manage subscriptions
// TODO possibly a UI to manage notification settings

// TODO what happens if I create a subscription, then it gets lost during debugging?

// main ----------------------------------------------------------------------

export async function init() {
  config = await $import("config");
  $on(window, "message", handle_message);
  window.ALLEMANDE_LOGIN_URL = config.ALLEMANDE_LOGIN_URL;
  const auth = await authChat();
  user = auth.username;
  user_nsfw = auth.nsfw;

  PRIVATE_ROOM = user + "/chat";
  if (location.hash == "#~")
    location.replace("/" + query_to_hash(PRIVATE_ROOM));

  if (user_nsfw)
    $body.classList.add("nsfw");
  if (!isMobile)
    $body.classList.add("pc");

  if (iOS)
    document.body.classList.add("ios")

  if (location.pathname === START_URL)
    return;

  if (user_nsfw) {
    nsfw_zone_init();
  } else {
    remove_nsfw_options();
  }

  setup_help();
  await setup_icons();
	fix_accessibility();
  // load_filter();

  // The controls layout used to work in Chrome without the hack,
  // but now behaves wrongly when the input bar is reduced to minimum height.
  // With the hack, it seems to work.
  // if (isFirefox || isSafari)
  controls_layout_hack_for_firefox_and_safari();
  load_theme();
  setup_dev_early();
  setup_view_options();
  notify_main();
  await on_hash_change();
  setup_embed_vs_main_ui();

  $on($content, "input", message_changed);
  // console.log("before restore_content")
  restore_content();
  // console.log("after restore_content", $content.value)
  message_changed();

  // enable keyboard shortcuts
  $on(document, "keydown", view_option);
  $on(document, "keyup", view_option);
  $on(document, "keydown", (ev) => dispatch_shortcut(ev, shortcuts.global));
  $on($content, "keydown", (ev) => dispatch_shortcut(ev, shortcuts.message));
  $on($content, "keydown", content_keydown);
  $on($room, "keypress", (ev) => dispatch_shortcut(ev, shortcuts.room));
  // $on($id('filter_query'), "keypress", (ev) => dispatch_shortcut(ev, shortcuts.filter));
  $on($edit, "keydown", (ev) => dispatch_shortcut(ev, shortcuts.edit));

  $on($id("send"), "click", send);
  $on($id("artist"), "click", artist);
  $on($id("writer"), "click", writer);

  $on($id("add"), "click", () => set_controls("input_add"));
  // $on($id("mod"), "click", () => set_controls("input_mod"));
  // $on($id("view"), "click", () => set_controls("input_view"));
  $on($id("opt"), "click", () => set_controls("input_opt"));

  $on($id("nav"), "click", nav_click);
  $on($id("pages"), "click", pages_click);
  // $on($id("select"), "click", select_click);   // was activating when press enter in options -> temp
  /* $on($id("scroll"), "click", () => set_top("top_scroll")); */
  $on($id("filter"), "click", () => set_top("top_filter"));
  $on($id("room_ops"), "click", () => set_top_left("top_left_room_ops"));

  // nav buttons
  for (const nav_button_id of ["nav_home", "nav_allychat", "nav_nsfw", "nav_up", "nav_agents"]) {
    $on($id(nav_button_id), "click", nav_close_menu_on_normal_click);
  }

  // select functions
  $on($id("select_cancel"), "click", select_cancel);

  $on($id("mod_undo"), "click", undo);
  $on($id("mod_retry"), "click", retry);
  $on($id("mod_clear"), "click", clear_chat);
  $on($id("mod_archive"), "click", archive_chat);
  $on($id("mod_archive_2"), "click", archive_chat);
  $on($id("mod_clean"), "click", clean_chat);
  // $on($id('mod_rotate'), 'click', rotate_chat);
  $on($id("mod_auto"), "click", auto_play);
  $on($id("mod_edit"), "click", () => edit());
  // $on($id("mod_cancel"), "click", () => set_controls());

  $on($id("add_file"), "click", file_clicked);
  $on($id("add_file_2"), "click", file_clicked);
  $on($id("add_math"), "click", add_math);
  $on($math_input, "input", add_math_input);
  $on($id("files"), "change", files_changed);
  $on($id("add_cancel"), "click", () => set_controls());

  $on($id("edit_save"), "click", edit_save_and_close);
  $on($id("edit_reset"), "click", edit_reset);
  $on($id("edit_clear"), "click", edit_clear);
  $on($id("edit_close"), "click", edit_close_back);
  $on($id("edit_indent"), "click", edit_indent);
  $on($id("edit_dedent"), "click", edit_dedent);
  $on($id("edit_advanced"), "click", edit_advanced);

  $on($id("view_theme"), "click", change_theme);
  $on($id("view_theme_bw"), "click", change_theme);
  $on($id("view_ids"), "click", view_ids);
  $on($id("view_images"), "click", view_images);
  $on($id("view_reacts"), "click", view_reacts);
  $on($id("view_alt"), "click", view_alt);
  $on($id("view_image_size"), "click", view_image_size);
  $on($id("view_font_size"), "click", view_font_size);
  $on($id("view_source"), "click", view_source);
  $on($id("view_highlight"), "click", view_highlight);
  $on($id("view_details"), "click", view_details);
  $on($id("view_canvas"), "click", view_canvas);
  $on($id("view_toc"), "click", view_toc);
  $on($id("view_clean"), "click", view_clean);
  $on($id("view_columns"), "click", view_columns);
  $on($id("view_compact"), "click", view_compact);
  $on($id("view_history"), "click", view_history);
  $on($id("view_fullscreen"), "click", view_fullscreen);
  $on($id("view_items"), "change", view_items);
  $on($id("view_items"), "keyup", view_items);
  $on($id("view_advanced"), "click", view_advanced);
  $on($id("view_standard"), "click", view_standard);
  $on($id("view_extra"), "click", view_extra);
  // $on($id("view_cancel"), "click", () => set_controls());

  $on($id("voice_all"), "click", voice_all);
  $on($id("voice_tts"), "click", voice_tts);
  $on($id("voice_stt"), "click", voice_stt);
  $on($id("voice_vad"), "click", voice_vad);
  $on($id("voice_auto"), "click", voice_auto);
  $on($id("voice_pass_through"), "click", voice_pass_through);
  $on($id("voice_send"), "click", voice_send);
  $on($id("voice_starred"), "click", voice_starred);

  $on($id("opt_context"), "change", opt_context);
  $on($id("opt_code"), "change", opt_code);
  $on($id("opt_lines"), "change", opt_lines);
  $on($id("opt_images"), "change", opt_images);
  $on($id("opt_temp"), "change", opt_temp);
  $on($id("opt_mission"), "change", opt_mission);
  $on($id("opt_name"), "change", opt_name);
  $on($id("opt_art_model"), "change", opt_art_model);
  $on($id("opt_artist"), "change", opt_artist);
  $on($id("opt_writer"), "change", opt_writer);
  $on($id("opt_show"), "click", opt_show);
  $on($id("opt_think"), "click", opt_think);
  $on($id("opt_short"), "click", opt_short);
  $on($id("opt_recall"), "click", opt_recall);
  $on($id("opt_memorize"), "click", opt_memorize);
  $on($id("opt_cancel"), "click", () => set_controls());

  $on($id("nav_cancel"), "click", () => set_top_left());
  $on($id("pages_cancel"), "click", () => set_top_left());

  $on($id("dir_sort"), "click", dir_sort);
  $on($id("agent_new"), "click", agent_new);

  // $on($id("scroll_home"), "click", (ev) => scroll_home_end(ev, 0));
  // $on($id("scroll_end"), "click", (ev) => scroll_home_end(ev, 1));
  $on($id("scroll_end_2"), "click", (ev) => scroll_home_end(ev, 2));
  // $on($id("scroll_pageup"), "click", (ev) => scroll_pages(ev, -1));
  // $on($id("scroll_pagedown"), "click", (ev) => scroll_pages(ev, 1));
  // $on($id("scroll_cancel"), "click", () => set_top());

  // $on($id('filter_query'), "change", filter_changed);  // or on "input"
  $on($id("filter_2"), "click", () => set_top());

  if (iOS && navigator.standalone)
    $on(window, "scroll", iOS_reload_scroll);

  $on($id("usage"), "click", () => usage());

  $on($id("room_ops_move"), "click", move_mode);
  $on($id("room_ops_copy"), "click", copy_mode);
  $on($id("room_ops_cancel"), "click", () => set_top_left());

  $on($room, "change", () => set_room());
  $on(window, "hashchange", on_hash_change);
  const dragControls = initDragControls();
  $on($id("resizer"), "mousedown", (ev) => !simple && dragControls(ev));
  $on($id("resizer"), "touchstart", (ev) => !simple && dragControls(ev));

  $on(window, "beforeprint", print_chat);

  $on(document, "fullscreenchange", fullscreenchange);

  $on($content, 'dragover', content_dragover);
  $on($content, 'dragleave', content_dragleave);
  $on($content, 'drop', content_drop);
  $on($content, 'paste', content_paste);

  // focus and blur handlers for VAD
  $on($content, 'focus', content_focus_changed);
  $on($content, 'blur', content_focus_changed);
  $on(window, 'focus', content_focus_changed);
  $on(window, 'blur', content_focus_changed);

  // disable VAD while typing
  $on($content, "input", vad_disable_while_typing);
  $on($content, "keypress", vad_disable_while_typing);  // for arrow keys, etc
  $on($content, "click", vad_disable_while_typing);

  // agent editor: upload reference image
  $on($id("ea_ref_image_upload"), "click", ea_ref_image_upload);
  $on($id("ea_ref_image_file"), "change", ea_ref_image_file_changed);
  $on($id("ea_ref_image"), "change", ea_ref_image_changed);
  $on($id("ea_type"), "change", ea_type_changed);

  // confirm zip download
  $on($id("zip"), "click", download_zip_confirm);

  // edit message
  $on($id("edit_message_cancel"), "click", edit_message_cancel);

  // media delete
  $on($id("media_delete"), "click", media_delete);

  // notifications
  $on($id("notifications"), "click", notifications_click);
  $on($id("notifications_list_content"), "click", notifications_list_click);
  $on($id("notifications_list_clear"), "click", notifications_list_clear_click);

  $on(document, "visibilitychange", visibility_change);
  visibility_change();

  if (isMobile)
    setup_view_option_swipe();

  $on($content, "click", hide_placeholder);

  record_main();

  focus_content_on_pc();

  load_user_files();  // async

  // beta_test();  XXX disabled as it seems to be buggy somehow

  // Hack to disable simple mode if needed!
  if (!SIMPLE_MODE_ENABLE && view_options.advanced <= 0)
    view_standard(1);

  welcome();  // async

  setup_combo_boxes();

  if (isMobile) {
    const tooltips = await $import("tooltips");
    tooltips.init();
  }

  /* This breaks scrolling in view_edit, etc, and I forget why I added it!
  $on(document, "touchmove", function(e) {
    e.preventDefault();
  }, { passive: false });
  */
}
