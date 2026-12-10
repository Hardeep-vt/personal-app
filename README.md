# MyApp

A personal tracker web app (React + Vite), published to GitHub Pages with `npm run deploy`.
Data lives in your own Google Sheets ("MyApp Data", or "MyApp Data (Sandbox)" in Sandbox mode).

- **Health**: Today dashboard, Food, Exercise, Meditate
- **Capture**: dictate a note; Claude (through `cloudflare-worker/capture-sort`) sorts it into
  todos, notes, people, food, exercise, meditation and journal entries for you to review
- **Life**: Todos, Notes, People, Journal (with daily Check-in trackers), Trash

Calendar and Flashcards are built but switched off: see the comments at the top of `src/App.jsx`
and `src/components/common/sections.js`.

Setup for voice Capture: `docs/voice-capture-setup.md`.

```sh
npm install
npm run dev      # local
npm run deploy   # publish
```
