<div align="center">

<img src="icons/128.png" width="72" alt="">

# Context Bar for Claude

**Know when to hand over a long Claude thread, before it eats your limits.**

A free browser extension that adds a slim bar above the typing box on claude.ai. It shows how big your thread has grown and tells you when to start a fresh one.<br>
Real token counts in Projects and Claude Code, estimates in normal chats.

[**How to install**](#install) · [Where it works](#where-it-works) · [Privacy](#privacy)

Unofficial. Your data stays in your browser.

[![Tests](https://github.com/contextbar/context-bar-for-claude/actions/workflows/test.yml/badge.svg)](https://github.com/contextbar/context-bar-for-claude/actions/workflows/test.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-4f8cff.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/contextbar/context-bar-for-claude?color=4f8cff)](https://github.com/contextbar/context-bar-for-claude/releases/latest)

<img src="docs/images/growing.gif" width="760" alt="The bar above the typing box fills from normal, to an amber Wrap up, to a red Hand over now as a thread grows">

<sub>The real interface with invented demo data.</sub>

</div>

## Who it's for

People who run long threads in Claude Projects, or long Claude Code sessions in the browser, and want to know when to move to a new one. You don't need to know how to code.

## Why

Claude re-reads the whole thread every time you send a message. The longer the thread, the more of your plan's limit each message uses, and nothing on the page tells you when that has become expensive.

Claude measures text in **tokens**, small pieces of words. **Handing over** means asking Claude for a short summary, then pasting it into a new thread and carrying on there.

Context Bar remembers how big each thread was when it started. It tells you to **wrap up** as the thread grows, and to **hand over** to a fresh one once it has grown by 120k tokens. You can change that number.

| | |
|---|---|
| Normal | <img src="docs/images/state-normal-light.png" alt="141.2k of 218.4k, 28%, idle 3 minutes, week 61%"> |
| Wrap up | <img src="docs/images/state-wrap-light.png" alt="An amber bar that says Wrap up"> |
| Hand over now | <img src="docs/images/state-over-light.png" alt="A red bar that says Hand over now"> |

## Where it works

Context Bar is built for **threads in Claude Projects** and **Claude Code sessions on the web**. There it reads token counts from claude.ai and warns you when it is time to hand over.

In **normal chats**, claude.ai does not share token counts, so the bar shows a rough estimate marked with ≈, which can read low.

| Where you are | Token counts | Hand-over warning |
|---|---|---|
| A thread in a Claude Project | Read from claude.ai | Yes |
| A Claude Code session on the web | Read from claude.ai | Yes |
| A project's main chat | Read from claude.ai | No, claude.ai summarises it for you |
| A normal chat | **Estimate**, about 4 characters per token of visible text | Yes, based on the estimate |

"Claude Projects" here means the newer kind, with a main chat plus threads, at `claude.ai/code/project/...`. Any chat that opens at `claude.ai/chat/...` gets the estimate.

- Plan limits are read from claude.ai everywhere.
- The cache timer is an estimate. Switch it between 5 and 60 minutes in Details.
- If you install the bar when a thread is already long, its starting size is a guess, marked "est.".
- Dollar figures are API list prices, checked on 22 December 2026. They are not what a subscription charges you.

## What you get

- **A hand-over warning** for each thread, with a red dot on the browser tab when you are past it.
- **A cache timer.** After a long pause the prompt cache expires, and your next message has to write the whole context again. The bar shows how long you have been idle and when the cache is probably cold.
- **Your plan limits**, both 5-hour and weekly, with reset times.
- **A Details panel** with input, output, cache write and cache read tokens, the last reply, and what the same tokens would cost at API list prices.
- **Optional history**, off until you turn it on: one row per reply, which you can export as a CSV.
- **It stays out of the way.** Drag it anywhere, or tuck it into a dot. It follows light and dark mode.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/details-dark.png">
  <img src="docs/images/details-light.png" alt="The Details panel: context, tokens by type, API list-price value, cache timer and plan limits">
</picture>

## Install

You need a computer with Chrome, Brave, Edge or another Chromium browser, version 111 or newer. It isn't in the Chrome Web Store yet, so you add it by hand:

1. Go to the [**latest release**](https://github.com/contextbar/context-bar-for-claude/releases/latest) and, under **Assets**, click the file that starts with `context-bar-for-claude`.
2. Unzip it. On Windows, right-click the file and choose **Extract All**. Put the folder somewhere you will keep it, because the extension stops working if you delete it.
3. Type `chrome://extensions` in the address bar and press Enter. In Brave use `brave://extensions`, in Edge `edge://extensions`.
4. Turn on **Developer mode**. It's a switch on that page.
5. Click **Load unpacked** and choose the folder that has `manifest.json` directly inside it.
6. Open [claude.ai](https://claude.ai), or refresh it if it's already open. The bar appears above the typing box.

**No bar?** Check that "Context Bar for Claude (unofficial)" is switched on in the extensions page, then refresh claude.ai.

**To update,** download the ZIP again, replace the files in the same folder, and press the reload arrow on the extension's card. **To uninstall,** click **Remove** on that card.

Press **Details** on the bar for the full panel, or type `/usage` in the box and press Enter. It doesn't work in the Claude desktop app.

## Privacy

- No server, no analytics and no account. It only talks to claude.ai, using the sign-in your browser already has.
- It makes requests only while a claude.ai tab is in view. Nothing runs in the background.
- It never sends a message to Claude, so it uses none of your limits.

[PRIVACY.md](PRIVACY.md) lists every address it reads and everything it stores.

## Before you install

This is an independent project. It is **not made, endorsed or supported by Anthropic**. "Claude" is Anthropic's trademark and is used here only to say what the extension works with.

It reads the same undocumented addresses that claude.ai's own pages use, so:

- **It can break** whenever claude.ai changes. Please [open an issue](https://github.com/contextbar/context-bar-for-claude/issues) when it does.
- Anthropic's [consumer terms](https://www.anthropic.com/legal/consumer-terms) restrict automated access to its services. This extension only shows you your own numbers on a page you have open, but Anthropic hasn't reviewed or approved it. Read the terms and decide for yourself.

## Contributing

Help is very welcome, and you don't need a Claude account to start:

```sh
git clone https://github.com/contextbar/context-bar-for-claude
cd context-bar-for-claude
npm run demo   # a stand-in page with invented data
npm test
```

It is plain JavaScript with no build step and nothing to install. Everything that depends on claude.ai is in one file, [`src/claude-api.js`](src/claude-api.js). [CONTRIBUTING.md](CONTRIBUTING.md) has a map of the code and a list of good first jobs.

## Similar tools

[Claude Counter](https://github.com/she-llac/claude-counter) and [Claude Usage Tracker](https://github.com/lugia19/Claude-Usage-Extension) came first and are worth a look. Claude Counter is a light token count, cache timer and usage bars. Claude Usage Tracker goes deeper on files and project knowledge, and can sync across devices. Context Bar's focus is telling you when to start a new thread.

## Licence

[MIT](LICENSE) © Nikhil Kerketta
