# Notes for Claude Code
- Static site, no build step, no framework. Keep it that way unless asked.
- The only backend is `netlify/functions/notes.mjs`, which shares each person's record between phones using Netlify Blobs. No sign-in, by choice.
- `data.js` holds people, stops, facts, quiz and route. `app.js` holds behaviour.
- Do not reveal one person's stops to the other in the UI, or in chat summaries.
- User text goes in with textContent or value, never innerHTML.
- Keep saved localStorage keys (`jerez-nathanael`, `jerez-bruna`, `jerez-user`) compatible.
- New files needed offline must be added to FILES in `sw.js`.
