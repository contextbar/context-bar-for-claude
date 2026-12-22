# Contributing

Thanks for helping. Small pull requests are the easiest to review, and a clear bug report is just as useful as code.

## Set up

You need Node 20 or newer. There is nothing to install.

```sh
npm run demo   # http://localhost:4173, a stand-in page with invented data
npm test
```

To try a change on the real site, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and pick this folder. After each change, press the reload arrow on the extension and refresh the claude.ai tab.

## Where things are

| File | What it does |
|---|---|
| `src/claude-api.js` | **Everything that depends on claude.ai:** addresses, reply shapes, page markup |
| `src/page-hook.js` | Runs in the page to learn which session a project thread uses |
| `src/tracker.js` | The hand-over warning and the cache timer |
| `src/history.js` | The optional history and CSV export |
| `src/pricing.js` | API list prices |
| `src/view.js` | Draws the bar and the Details panel |
| `src/main.js` | Finds typing boxes, places bars, handles clicks |
| `src/store.js`, `src/util.js` | Saved state and small helpers |
| `demo/` | The stand-in for claude.ai |

## When claude.ai changes

If the numbers disappear, the fix almost always belongs in `src/claude-api.js`.

1. Open claude.ai, press F12, and look at the Network tab for the addresses listed in [PRIVACY.md](PRIVACY.md).
2. Compare the reply with what `parseLimits`, `parseSession` or `estimateChat` expects.
3. Accept the new shape, keep the old one working, and add a test with **invented** data.

## Good first jobs

- Check that it works in Firefox, and list what needs to change.
- Let people type their own hand-over budget instead of choosing from four.
- Translate the interface.
- Improve the normal-chat estimate for code and for languages that don't use the Latin alphabet.
- Add a keyboard shortcut to show and hide the bar.

## Ground rules

- **Never commit real data.** No session, thread or organization ids, no captured replies, and no screenshots of your own chats.
- No analytics, no remote code, no background polling, and no requests to anywhere but claude.ai.
- If a change reads or stores something new, update `PRIVACY.md` in the same pull request.
- Label estimates as estimates.
- After changing how it looks, run `npm run screenshots`. It needs Playwright and ffmpeg.
