# Quick Intro

Welcome to Ally Chat, the multi-player AI chat app.

Ally Chat is open source and free to use.

You can talk with top AI models from different providers, and realistic AI characters too.

You can have group chats with several AIs together, and with other people.

We believe in privacy and free speech, and oppose censorship.

Free users have access to all models and features, but there are some good perks for supporters too.

On mobile, please install Ally Chat for a better app experience: Open the site in your browser (Chrome for Android, Safari for iOS), tap the menu/share icon (three dots or square with arrow), and select "Add to Home Screen".

If you'd like to support us, you can [become a patron](https://www.patreon.com/allychat).

## Getting Started

Read this intro carefully!

You can watch a [demo video](https://allemande.ai/demo).

Click the <i class="bi-question-lg"></i> help button at the top right, and talk with an assistant in the **Help** tab. In this help system, AIs can give extensive help based on the full user guide. Close the help when you're done by pressing the <i class="bi-x"></i> button at the top right.

**NOTE**: In normal chat rooms, most AIs don't know anything about the app! Use the help system, or you can ask @Aidi in any room.

Read this Quick Intro, then the User Guide, for full details on the app, models, characters, and tools.

A red dot at the top-right means you are disconnected or offline. Click in the window or Reload the page.

Please contact Sam, the developer, for help and to give feedback.

## Talking with AIs

Address AIs by name to get their attention, with a capital letter or @ sign.

You can continue the chat back and forth, or mention another character.

When first talking to a new character in the chat, use an @ sign. After they join, just a capital letter will do.

@Loni is a good one to start with. She has meta-powers of many other agents combined!

> @Ally, how are you?
> Can you help, @loni?
> @Illu, let's draw a garden!

Send an empty message to continue AI conversations, this called a "poke".

You can say @anyone for a random AI, or @everyone for several responses.

Type -@Loni at the start of a line, to poke Loni to respond, this can be useful for role-play, etc.

## Memory

Most characters support memory of past chats, but memory options are turned off by default. This makes things quicker more economical.

To enable full memory for a chat room, click <i class="bi bi-three-dots-vertical i20"></i> and look under **Room Options**. Click the <i class="bi-lightbulb-off"></i> **Recall** button three times until it looks like <i class="bi-sun-fill"></i> the sun. And click the <i class="bi-save"></i> **Memorize** button once, to enable it.

In order for memory to work across chats, you need to archive chats when they are finished: click <i class="bi bi-three-dots-vertical i20"></i> then press <i class="bi bi-archive"></i> **Archive** under **Room Tools**. It's a good idea to break longer chats into "pages" or "chapters", archiving each when it's finished. You can navigate to previous pages using the <i class="bi bi-arrow-left-right"></i> pages menu.

## Usage

As a free user, you can use up to $3 / month in AI chat, which can be plenty depending on which models you use. Image gen is counted at 0.5c per 60 seconds of GPU time. Please check your usage from time to time with the <i class="bi bi-currency-dollar"></i> usage button. Press the same button again to close the usage view.

## A Few of our Characters and Tools

**General Chat**
- Loni and friends: our meta-agents, they relay your message to the best AI for the job; great for beginners.
- Ally, Barbie, Callam, Dante: friendly chat
- Desee, Deseri, Emmy, Grok, Claude, Gemmi: strong assistants
- Des, Emm, Clu, Gemm: give concise responses

**AI Art**

Most of the AI art models in Ally Chat are uncensored, but all of the following models can also draw good SFW art.

- Illu: image prompting
- Kroma: our best and preferred art model. Use "general, sfw" to avoid nudity
- Krea2: a strong modern SFW art model
- Jily, Hily: realistic images
- Coni: semi-realistic images, use "rating safe" in prompt to avoid nudity
- F2K: a model that can make edits to images - upload an image then tell @F2K what you want in the same message

- When talking to a tool like an AI art model, start a line with their name, using an @ sign:
```
@Jily, a dog in the snow [L1]
```
- Be patient, it can take a little while depending on the quality and the load on the GPU.

**Specialists**
- Brie: brainstorming
- Summi: summaries
- Chaz: character design
- Nova: narrative

**Search & Info**
- @Goog, "Allemande AI"
- @Gimg, cute animals
- @UTube, indie games
- @Sona, any LLM or AI art news lately?

**Code & Calculation**
- @Dogu, date +%F ; fortune
- @Gido, import this
- @Palc, sqrt(3)/2, 2**32

There are many, many more; check the guide, and try the help system!

## Rich Content Support

- Full markdown/HTML/SVG/CSS/JS works in the chat (no backticks)
- TeX math: `$y = \sqrt{x}$` gives $y = \sqrt{x}$, use `$$ ... $$` for displays
- Graphviz ```dot ```, and ```mermaid ``` diagrams
- Interactive charts, simulations, mini-games with e.g. `<canvas>` and `<script>` (not in backticks)

## Platform Features

- Private/group chat rooms
- Instant room creation and switching
- 1500+ characters, assistants, specialists, and tools
- Voice chat with numerous voices and accents, and support for many languages

## Rooms and Privacy

- The [Ally Chat](/Ally+Chat) room is public.
- Press the padlock icon at top left to switch between public and private rooms.
- You can go to a different room by typing in the room entry at the top.
- Click your name in the top bar to cycle through some different rooms.
- A few agents can see the room name (Aidi, Assi, Loni, Lori, etc). Others cannot.

## Example Usage

You:	@Illu, I'd like to draw a rainbow.

Illu:	<think>
	- Subject: A rainbow.
	- Concept: A breathtaking, vivid rainbow stretching across a scenic landscape after a rainstorm.
	- Shape: Wide landscape (W) for a cinematic feel.
	- Art style: Hyper-realistic, vibrant, using Kroma for a blend of realism and artistic saturation.
	- Details: Lush green valley, a small sparkling stream, retreating storm clouds with sunlight breaking through (god-rays), dew drops on grass, a colorful, translucent double rainbow.
	- People: None (solo landscape).
	</think>
	
	Hello Sam! I'd love to help you with that. A rainbow is a wonderful idea—let's make it look absolutely magical and vibrant!
	
	```
	@Kroma, general, sfw, [use photo], a breathtaking wide-angle landscape of a lush, emerald-green valley immediately following a summer rainstorm. A vivid, translucent double rainbow arches majestically across the entire sky, its colors shimmering and saturated. The sky is a dramatic mix of receding charcoal-grey storm clouds and brilliant, clear cerulean blue, with powerful, volumetric god-rays of golden sunlight piercing through the gaps to illuminate the valley below.
	
	In the foreground, a crystal-clear winding stream reflects the colors of the rainbow and the bright blue sky, with small pebbles visible beneath the water's surface. The grass is a deep, vibrant green, dotted with tiny, glistening dew drops and a scattering of wild white and yellow daisies. In the distance, rolling hills and distant blue mountains are partially veiled by a soft, ethereal silver mist. The entire scene is captured with extreme detail, high dynamic range, and cinematic lighting to create a feeling of hope and serenity [W2]
	```

Kroma:	![#117043834 Kroma, general, sfw, raw, realistic, photo \(medium\), real life, a breathtaking wide-angle landscape of a lush, emerald-green valley immediately following a summer rainstorm. A vivid, translucent double rainbow arches majestically across the entire sky, its colors shimmering and saturated. The sky is a dramatic mix of receding charcoal-grey storm clouds and brilliant, clear cerulean blue, with powerful, volumetric god-rays of golden sunlight piercing through the gaps to illuminate the valley below. In the foreground, a crystal-clear winding stream reflects the colors of the rainbow and the bright blue sky, with small pebbles visible beneath the water's surface. The grass is a deep, vibrant green, dotted with tiny, glistening dew drops and a scattering of wild white and yellow daisies. In the distance, rolling hills and distant blue mountains are partially veiled by a soft, ethereal silver mist. The entire scene is captured with extreme detail, high dynamic range, and cinematic lighting to create a feeling of hope and serenity [W2] NEGATIVE anime, cartoon, 3d,](general-sfw-raw-realistic-photo-medium-real-life-a-breathtaking-wide-a_117043834.jpg)

Remember: AIs aren't perfect - feel free to remove the message and poke to retry, if a response seems unusual!

## Current Limitations and Work in Progress

- It's difficult for new users (WIP)
- no documents / RAG (WIP)
- no direct messaging
- no video generation

## Become a Patron!

Free-tier users have access to all models and features, with generous limits.

If you like the app, please do [become a patron](https://www.patreon.com/allychat).

Subscribers enjoy perks including:

- Higher usage allowance
- Priority support
- We work on custom AI characters and agents for you
- We add AI models or LoRAs for you
- We implement new features for you

## What next?

- Click the **Help** tab, and ask some questions about the app.
