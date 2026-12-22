# Privacy

Context Bar for Claude has no server, no analytics and no remote code. Nothing it reads leaves your browser unless you export a file yourself.

## What it reads

It runs only on `https://claude.ai`, and only makes requests while a claude.ai tab is in view. All of them are GET requests to claude.ai, using the sign-in your browser already has.

| Address | When | Why |
|---|---|---|
| `/api/organizations/<id>/usage` | At most once a minute | 5-hour and weekly limits |
| `/api/organizations/<id>/chat_conversations/<id>` | At most once a minute, only for the normal chat you have open | To estimate its size. **This reply holds the chat's text.** The bar counts its characters and keeps only the count |
| `/v1/code/sessions/<id>` | At most every 20 seconds for each session it checks, on Claude Code and project pages | Context size, token counts, model |
| `/v1/code/channels/<id>/usage` | At most every 20 seconds, on project pages | Token counts for a project's threads |

It also reads the `lastActiveOrg` cookie, to know which organization's limits to ask for.

### The page hook

`src/page-hook.js` wraps the page's `fetch` and `XMLHttpRequest`. It is there to learn which session belongs to the project thread you have open, which claude.ai doesn't always say directly.

- It looks only at requests under `/v1/code/`. Normal chats are never touched.
- It looks at the address of those requests, never their headers.
- It parses the replies of only the session, project, project usage and project thread lookups. A thread lookup can contain message text. The hook takes the session and thread ids and drops the rest.
- It never changes, blocks or delays a request.

`test/page-hook.test.js` checks these limits.

## What it stores

All of it is on your computer.

| What | Where | Kept for |
|---|---|---|
| Each thread's starting size, latest token counts and reply times | Extension storage | 14 days after you last opened it |
| Which session belongs to which project thread (ids only) | Extension storage | Until you remove the extension |
| Your settings | Extension storage | Until you remove the extension |
| **History, only if you turn it on:** time, page title, model, token counts and limit percentages for each reply | Extension storage | One year, or until you press Clear |
| Where you moved the bar, and whether it is hidden | claude.ai's local storage in your browser | Until you clear site data |

## Removing everything

Remove the extension from your browser's extensions page. That deletes its storage. To clear the saved positions too, clear the site data for claude.ai.
