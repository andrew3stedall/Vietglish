# Vietglish

A live interpreter for talking face to face with someone who speaks Vietnamese. It runs on your own computer at `localhost`.

- **Them:** tap **Start translating**. The app listens for Vietnamese and shows each sentence in English as they speak.
- **You:** hold the big button (or tap it, or hold <kbd>Space</kbd>) and speak English. The Vietnamese builds up on screen while you talk, and when you let go it is spoken aloud in **your own ElevenLabs voice**, with each word lit up as it's said so you can read along.
- **Hands-free:** flip the switch and nobody has to hold anything. Once the app has learned your voice from the times you held the button, your voice decides which side a sentence is on. Until then, its language does.
- **Other languages:** tap the language pair at the top to switch screens. **Hinglish** (`/hinglish`) does the same for Hindi; more languages are one entry each in `lib/languages.ts`.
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

You need Node 20 or newer, a current browser (Chrome, Edge, Firefox or Safari), an Anthropic API key and an ElevenLabs API key.

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY and ELEVENLABS_API_KEY
npm run dev
```

Open http://localhost:3000, allow the microphone, pick your voice in settings (⚙) and tap **Start translating**.

## Documentation

| Page | What's in it |
| --- | --- |
| [Getting started](docs/getting-started.md) | Accounts, API keys and their permissions, first run, using it from your phone |
| [User guide](docs/user-guide.md) | Every control on the screen, the three ways of talking, tips for good translations |
| [Configuration](docs/configuration.md) | Environment variables, model choices, what is saved in the browser, running costs |
| [Architecture](docs/architecture.md) | How audio becomes text, then a translation, then speech, with diagrams |
| [API reference](docs/api.md) | The four local server routes: requests, responses and errors |
| [Development](docs/development.md) | Project layout, scripts, changing the prompt, adding languages, known gaps |
| [Troubleshooting](docs/troubleshooting.md) | Symptoms, causes and fixes |

## Privacy in one paragraph

Your API keys stay on the local Next.js server and are never sent to the browser. Microphone audio streams to ElevenLabs for transcription. The transcribed text, the last few lines of conversation and your "Who am I talking to?" note go to Anthropic for translation. Your Vietnamese lines go to ElevenLabs to be spoken. The conversation itself is not saved anywhere and disappears when you reload the page. If you choose to remember someone's voice, a voiceprint (a list of numbers, not a recording) is saved in `data/voiceprints.json` on your computer and never leaves it. Your own voiceprint, learned from what you say while holding the talk button, is kept there too. See [Architecture → Data and privacy](docs/architecture.md#data-and-privacy).
