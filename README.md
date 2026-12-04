# Vietglish

A live interpreter for talking face to face with someone who speaks Vietnamese. It runs on your own computer at `localhost`.

- **Them:** tap **Start translating**. The app listens for Vietnamese and shows each sentence in English as they speak.
- **You:** hold the big button (or tap it, or hold <kbd>Space</kbd>) and speak English. The Vietnamese builds up on screen while you talk, and when you let go it is spoken aloud in **your own ElevenLabs voice**, with each word lit up as it's said so you can read along.
- **Hands-free:** flip the switch and nobody has to hold anything. Once the app has learned your voice from the times you held the button, your voice decides which side a sentence is on. Until then, its language does.
- **Acts and scenes:** make an **act** for each person or place you talk to ("Lan's family", in Vietnamese; "Dadi ji's house", in Hindi). Each conversation is saved in it as a **scene**, line by line with the time it was said, so you can reopen it later and carry on. Vietnamese, Hindi, Thai, Mauritian Creole, Filipino and Mandarin so far; more languages are one entry each in `lib/languages.ts`.
- **Groups:** each Vietnamese speaker gets their own tag. Save someone's voice once and the app recognises them by name next time, using a voice model that runs on your computer.

| Piece | Used for |
| --- | --- |
| [Next.js](https://nextjs.org) 16 + React 19 | The app and its small local server |
| [UI SDK](https://github.com/vercel-labs/ui) (`@ui-sdk/react`) + [shadcn/ui](https://ui.shadcn.com) with Tailwind | Buttons, switches, menus, sheets and dialogs |
| [ElevenLabs Scribe](https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime) realtime | Speech-to-text |
| [Claude](https://platform.claude.com) (Anthropic API) | Translation |
| [ElevenLabs](https://elevenlabs.io/docs/api-reference/text-to-speech/stream) text-to-speech | Speaking Vietnamese in your voice |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) + 3D-Speaker CAM++ | Recognising saved people by voice, on your computer |

## Quick start

You need Node 22.16 or newer, a current browser (Chrome, Edge, Firefox or Safari), an Anthropic API key and an ElevenLabs API key.

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY and ELEVENLABS_API_KEY
npm run dev
```

Open http://localhost:3000, create your first act, pick your voice in settings (⚙), start a scene, allow the microphone and tap **Start translating**.

`npm run dev` listens on `127.0.0.1` only, because saved scenes are now on disk and the app has no login. Reach it from your phone through Tailscale Serve, or see [Getting started](docs/getting-started.md) for a LAN setup.

## Documentation

| Page | What's in it |
| --- | --- |
| [Getting started](docs/getting-started.md) | Accounts, API keys and their permissions, first run, using it from your phone |
| [User guide](docs/user-guide.md) | Every control on the screen, the three ways of talking, tips for good translations |
| [Configuration](docs/configuration.md) | Environment variables, model choices, what is saved in the browser, running costs |
| [Architecture](docs/architecture.md) | How audio becomes text, then a translation, then speech, with diagrams |
| [API reference](docs/api.md) | The local server routes: requests, responses and errors |
| [Development](docs/development.md) | Project layout, scripts, changing the prompt, adding languages, known gaps |
| [Troubleshooting](docs/troubleshooting.md) | Symptoms, causes and fixes |

## Privacy in one paragraph

Your API keys stay on the local Next.js server and are never sent to the browser. Microphone audio streams to ElevenLabs for transcription. The transcribed text, the last few lines of conversation and your "Who am I talking to?" note go to Anthropic for translation. Your Vietnamese lines go to ElevenLabs to be spoken. **Every scene is saved on your computer**: each line as it was heard and translated, with its time and speaker label, plus your acts (name, language, notes) and app settings, in one SQLite file at `~/.local/share/vietglish/vietglish.db` (or `$XDG_DATA_HOME/vietglish/`, or wherever `DATABASE_PATH` points). The folder is readable only by you (mode 700, files 600) and nothing in it is uploaded anywhere. Nothing is deleted automatically: delete a scene or act from its ••• menu to remove it. If you choose to remember someone's voice, a voiceprint (a list of numbers, not a recording) is saved in `data/voiceprints.json` on your computer and never leaves it. Your own voiceprint, learned from what you say while holding the talk button, is kept there too. See [Architecture → Data and privacy](docs/architecture.md#data-and-privacy).

### Saved history: location, backups and restoring

- **One file per machine.** Every checkout and worktree uses the same database by default. When you run a dev server for a branch or worktree that you don't want touching your real history, give it its own file: `DATABASE_PATH=/tmp/vietglish-test.db npm run dev -- -p 3200`.
- **Backups.** **Download backup** in app settings saves a copy of the whole database. Before an app update changes the database's layout, a snapshot is also written to `backups/pre-v<N>-<date>.db` next to it. Saved voices (`data/voiceprints.json`) aren't in either; copy that file yourself.
- **Newer database.** If the database was made by a newer version of the app, the app refuses to open it rather than risk damaging it. Update the app or point `DATABASE_PATH` elsewhere.
- **Restoring.** Stop every process using the database (every `npm run dev`), replace `vietglish.db` with the backup, delete any `vietglish.db-wal` and `vietglish.db-shm` next to it, and start the app again. Never copy the `.db` alone while the app is running: recent changes may still be in the `-wal` file.
