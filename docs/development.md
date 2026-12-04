# Development

Notes for changing the code.

## Project layout

```
.
├── app/
│   ├── api/
│   │   ├── acts/, scenes/          saved acts, scenes and lines (SQLite)
│   │   ├── settings/, backup/      app-wide settings; download the database
│   │   ├── scribe-token/route.ts   single-use speech-to-text token
│   │   ├── translate/route.ts      Claude translation, streamed
│   │   ├── tts/route.ts            ElevenLabs voice, streamed PCM with word timings
│   │   └── voices/route.ts         list your voices
│   ├── scenes/new/page.tsx         a new scene in an act (?act=)
│   ├── scenes/[id]/page.tsx        a saved scene, reopened
│   ├── design/                     every screen with sample data (dev only, /design?screen=…)
│   ├── globals.css                 all styles (light + dark)
│   ├── demo.ts                     canned screen states for ?demo= (dev only)
│   ├── layout.tsx                  page shell, stylesheet imports
│   ├── page.tsx, home.tsx          / : the scenes list, read from the database
│   ├── scenes-home.tsx             the scenes list, act chips and their dialogs
│   ├── act-sheet.tsx, app-settings.tsx, scene-dialogs.tsx, act-badge.tsx
│   └── translator.tsx              one scene: the translator (client component)
├── lib/
│   ├── db.ts                       SQLite: schema, migrations, every query (server)
│   ├── api.ts                      request checks for the history routes (server)
│   ├── client-store.ts             saving from the browser
│   ├── history.ts                  act / scene / line types, date and speech helpers
│   ├── elevenlabs.ts               base URL + key helpers (server)
│   ├── utils.ts                    cn(): class-name helper for shadcn/ui components
│   ├── languages.ts                every supported language and its prompt lines
│   ├── prompt.ts                   system prompt + message builder
│   ├── scribe.ts                   mic capture + Scribe WebSocket (browser)
│   ├── sentences.ts                their speech split into one bubble per sentence (browser)
│   └── speech-out.ts               plays your voice and tracks the word being spoken (browser)
├── components/ui/                  shadcn/ui components, added as needed
├── docs/                           this documentation
├── components.json                 shadcn/ui settings (paths, style, icons)
├── .env.example                    template for .env.local
└── package.json
```

[Architecture](architecture.md) explains how the pieces fit together.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload at http://localhost:3000, on `127.0.0.1` only |
| `npm run build` | Production build. Also runs Next's type check. |
| `npm start` | Serve the production build, on `127.0.0.1` only |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check:db` | Checks `lib/db.ts` on a throwaway database: lines, triggers, moves, sweep, backup, migration snapshot, version guard |

## Dependencies

| Package | Why |
| --- | --- |
| `next`, `react`, `react-dom` | App framework |
| `@anthropic-ai/sdk` | Claude API client, used server-side only |
| `@ui-sdk/react`, `@ui-sdk/core` | Unstyled, accessible Switch, Select and Button. Pinned to an exact beta version because the API may still change. |
| `tailwindcss`, `@tailwindcss/postcss` | Utility classes for shadcn/ui components |
| `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react` | What shadcn/ui components are built from: variants, class merging and icons |

There is no ElevenLabs package. The server calls its REST API with `fetch`, and the browser uses the built-in `WebSocket` for Scribe. ElevenLabs' official SDKs don't expose all the realtime options the app needs, such as language detection in hands-free mode, so calling the API directly gives full control. The trade-off is that changes to ElevenLabs' API need hand edits here.

## Seeing every screen state

The voice states need a microphone and a live conversation, so the dev server can fill a screen with canned data instead: add `?demo=<state>` to a design preview of a scene, for example http://localhost:3000/design?screen=scene&demo=listening. `/design?screen=home` and its siblings show the list screens with sample acts and scenes (see `app/design/gallery.tsx`); nothing there is saved. It needs no API keys, doesn't open the mic, and only works under `npm run dev`.

| State | Shows |
| --- | --- |
| `idle` | Not started, nothing said yet |
| `listening` | Hands-free, them mid-sentence with a live draft |
| `recognising` | A saved person recognised by voice, plus a new voice not yet named |
| `translating` | Their sentence and your reply both still translating |
| `talking` | Holding the talk button, your reply translating as you speak |
| `speaking` | Your reply playing aloud, the word being spoken lit up |
| `error` | A failed translation and the error banner |
| `people` | The People dialog for a recognised person |
| `people-new` | The People dialog for a voice heard too briefly to save |

The data is in [`app/demo.ts`](../app/demo.ts). [UX references](research/ux-references.md) lists the apps used as a yardstick in design reviews.

## Conventions

- **Keys stay on the server.** Anything that needs an API key goes in an `app/api/*` route. The browser only gets results or single-use tokens.
- **Errors are user-readable.** Routes return `{ error }` with a message that tells the user what to fix. The screen shows it in the red banner. Log the technical detail with `console.error` on the server.
- **Stream whenever the user is waiting.** Translations and speech both stream, so the first words show up or play as early as possible.
- **UI SDK for interactive controls.** Use its components (imported per component, for example `@ui-sdk/react/switch`) and style them through `data-slot` and state attributes like `data-checked` in `globals.css`. Its component docs ship inside the package at `node_modules/@ui-sdk/react/docs/`.
- **shadcn/ui for styled components.** Its components live as source in `components/ui/`, built on UI SDK parts rather than Radix, and styled with Tailwind. Its token names (`bg-primary`, `text-muted-foreground`…) map to the app's colours in the `@theme inline` block at the top of `globals.css`.
- **Colors are CSS variables** in `:root` in `globals.css`, defined with `light-dark()` so both themes stay in step.

## Common changes

### Changing how translations sound

The shared part of the prompt is `systemPrompt()` in [`lib/prompt.ts`](../lib/prompt.ts); the language-specific lines are each language's `prompt` in [`lib/languages.ts`](../lib/languages.ts). Both are written as plain guidance rather than strict rules. For example, to make the Vietnamese more Southern in flavor, add to its `fromEnglish` line:

> Prefer Southern Vietnamese vocabulary and particles (e.g. "dạ", "nha", "hông"), since the listener is from Saigon.

To give Claude more or less history, change `.slice(-8)` in two places: `translate()` in `app/translator.tsx` and the `POST` handler in `app/api/translate/route.ts`.

### Adding a language

Every language is one entry in `LANGUAGES` in [`lib/languages.ts`](../lib/languages.ts). Adding one offers it when making an act; nothing else needs changing. For example, Korean:

```ts
{
  slug: "konglish",                 // old localStorage prefix; any unique word
  brand: ["Kong", "glish"],         // second half is shown in the accent colour
  name: "Korean",                   // used in the prompt and on screen
  code: "ko",                       // ISO 639-1: stored on acts, sent to Scribe and text-to-speech
  letters: /[\uAC00-\uD7A3]/,        // Hangul: tells their sentences from English in hands-free
  notesPlaceholder: "e.g. my partner's mother, call her eomeoni",
  nameExample: "Eomeoni",          // example name in the People dialog
  prompt: {
    recognition: "Speech recognition makes mistakes, especially ... Infer what was most likely said ...",
    fromEnglish: "English to Korean: write natural spoken Korean. Choose the speech level (존댓말/반말) ...",
  },
}
```

Check that the chosen speech-to-text and voice models support the language in ElevenLabs' model docs. Don't change an existing entry's `code`: saved acts and scenes refer to it.

### Making sentences end sooner or later

Scribe decides when a sentence is over using voice activity detection. Add tuning parameters to the query string in `Session.connect()` in [`lib/scribe.ts`](../lib/scribe.ts), for example:

```ts
q.set("vad_silence_threshold_secs", "0.8");
```

ElevenLabs doesn't document the defaults or allowed ranges, so experiment.

### Starting the voice sooner

Right now the whole translation is generated before speech starts. Two ways to shorten the wait:

1. Set `ELEVENLABS_MODEL=eleven_v4_turbo` and `ANTHROPIC_MODEL=claude-haiku-5-5`. No code changes.
2. Split the streamed translation at sentence boundaries and queue each finished sentence for speech while the rest is still streaming. This would go in `translate()` and `handleFinal()` in `app/translator.tsx`. It's only worth it for long replies.

## Testing

There is no automated test suite. Useful checks:

- `npm run typecheck`
- The routes can be tested with `curl`. See the [API reference](api.md). Without keys, each route should return its "not set" message.
- The audio worklet's resampler can be tested outside a browser by evaluating the `WORKLET` string with stub `AudioWorkletProcessor`, `registerProcessor` and `sampleRate` globals. Feed it a sine wave at 48 kHz and compare the output with a 16 kHz sine. When this was written, the output matched to within 0.0003 at 44.1 and 48 kHz.
- The real test is a conversation: tap Start translating, check both directions, then try hands-free.

## Known gaps and assumptions

Some ElevenLabs behavior isn't fully documented. The code makes these assumptions. If one turns out wrong, this is where to look.

| Assumption | Where | If it's wrong |
| --- | --- | --- |
| ✅ Verified 2026-11-28 with synthesised speech: Scribe transcribes Vietnamese well with `language_code=vi`, tone marks included. | `lib/scribe.ts` | — |
| ✅ Verified 2026-11-28 with synthesised speech: `eleven_v4` speaks Hindi with `language_code=hi`, and Scribe writes it back in Devanagari and tags it `hi` in auto mode, including code-mixed lines ("मेरा phone office में रह गया"). Not yet tried with real speakers. If Scribe tags Hindi as Urdu (written in Urdu script), it is still put on their side. | `lib/scribe.ts` → `pickLang`, `app/api/tts/route.ts` | Hindi lines land on your side in hands-free, or the voice mispronounces them. |
| ✅ Verified 2026-11-30 with synthesised speech: `eleven_v4` speaks Thai with `language_code=th`, and batch Scribe writes it back word for word in Thai script, tagged `tha`, with or without the hint. Not yet tried on the live model or with real speakers. Scribe rates Thai only "good" (10–20% word errors), and Thai is usually written without full stops, so their speech may stay in one bubble until they pause. | `lib/languages.ts`, `lib/sentences.ts` | More mistranslations than Vietnamese, or long bubbles. |
| ✅ Verified 2026-12-01 with synthesised speech: `eleven_v4` speaks Filipino with `language_code=fil` (it rejects `tl`), and batch Scribe writes it back word for word, tagged `fil`, with or without the hint, including Taglish ("Naiwan ko yung phone ko sa office…", tagged `fil` at 0.48). Not yet tried on the live model or with real speakers. Filipino is written in the same letters as English, so in hands-free with **Only … + English** on the side comes from Scribe's tag, not the text. | `lib/languages.ts`, `Session.textOnly` | Mostly-English Taglish lands on your side, or short English on theirs, until the app knows your voice. |
| ✅ Verified 2026-12-04 with synthesised speech: `eleven_v4` speaks Mandarin with `language_code=zh`, and batch Scribe accepts `language_code=zh` and writes it back in Simplified characters, tagged `zho` (not `zh`, so `scribeTag` in `lib/languages.ts` sets it). Not yet tried on the live realtime model (`secondary_languages=zh` is untested there) or with real speakers. Chinese has no spaces, so word segmentation uses the browser's `Intl.Segmenter`. | `lib/languages.ts`, `lib/scribe.ts` → `pickLang`, `lib/sentences.ts` | Realtime may reject `secondary_languages=zh`, or Mandarin speech may stay in one long bubble. |
| Mauritian Creole (`mfe`) is on no ElevenLabs list for speech-to-text or voices, so both get French (`speech: "fr"` in `lib/languages.ts`). Checked 2026-11-30 with synthesised speech only: your voice reads Creole with a French accent; Scribe writes it back in French spellings or bends it into French ("Eski to lib demin?" → "Est-ce qu'tu y'es pour demain ?"), tagged `fra`, and Claude still recovered the meaning. Without the hint it once tagged Creole as Italian, which **Only … + English** prevents. Creole is written in the same letters as English, so in hands-free with **Only … + English** on the side comes from Scribe's tag, not the text: short English may land on their side until the app knows your voice. | `lib/languages.ts`, `Session.textOnly`, `app/api/tts/route.ts` | Creole is heard badly or put on your side; the voice is hard to understand. Try with real speakers before relying on it. |
| ✅ Verified 2026-11-28 with synthesised speech on `scribe_v3_live`: `language_code` is only a hint (other languages are still written out). Repeated `secondary_languages` parameters are accepted and echoed in `session_started`, and limit the language tag to the listed languages, but short English then gets tagged as the other language. | `Session.connect`, `Session.lang` | With **Only … + English** on, the app goes by text rather than the tag, so this only matters if the text check is wrong. |
| ✅ Verified 2026-11-28: in auto mode, `committed_transcript_with_timestamps` carries `language_code` (e.g. `"vi"`). It has no `segment_index` and arrives after its `committed_transcript` and `diarized_transcript`. | `Session.onMessage` | Hands-free falls back to checking for Vietnamese letters. |
| ✅ Verified 2026-11-28: `diarize=true` on `scribe_v3_live` labels words `speaker_0`, `speaker_1`… in `diarized_transcript`, about 0.1 s after the commit. Partial transcripts carried no speaker ids. A socket fed silence stays open for 30 s+ and keeps its labels; one fed nothing closes after ~15 s. | `Session`, `ScribeListener.set` | Bubbles show plain "Them", or parked sessions reconnect and renumber speakers. |
| Sending a final chunk with `commit: true` flushes the last sentence when the button is released, even with `commit_strategy=vad`. | `Session.commitAndClose` | The last few words of a held-button turn are lost. The session closes after 2.5 s either way. |
| ✅ Verified 2026-11-28 with 11 s of unbroken synthesised Vietnamese: `scribe_v3_live` partial transcripts are punctuated, cover the whole uncommitted stretch, and mostly arrive twice. The last words often get a premature `.` or `?` that moves as more words come. The stretch was committed as one 5-sentence `committed_transcript` 2 s after the last word. | `lib/sentences.ts` | Sentences don't get their own bubbles until the speaker pauses, or bubbles split in the wrong place. |
| ✅ Verified 2026-11-28: `/stream/with-timestamps` with `eleven_v4` and `output_format=pcm_24000` streams newline-delimited JSON. The `alignment` characters spell out the input text one for one (Vietnamese tone marks included), and their times count from the start of the whole clip, not per line. Some lines carry audio and no alignment. | `app/api/tts/route.ts`, `lib/speech-out.ts` | Words light up at the wrong time, or not at all. |
| `eleven_v4_turbo` works on the same endpoint. Not documented. | Only if you set it | You'll get a 502 with ElevenLabs' message. Switch back. |

Other limitations:

- **One device.** The app expects both people to be in the same room as one computer or phone.
- **No sync between servers.** Every device shares one history by opening the same server (Tailscale). Syncing two servers isn't built; see the status note under "Revised plan of attack" in [the research](research/workspaces-chat-history-sqlite.md). Use **Download backup** or a scene's **Export as text** to take data elsewhere.
- **Saved history needs Node 22.16+** (`node:sqlite` with `backup()`). Dev servers for other branches or worktrees share your real history unless you set `DATABASE_PATH`.
- **Your side is one line per talk-button stretch**, while theirs is one line per sentence. Splitting yours too would delay when your voice starts; undecided.
- **Voice recognition thresholds** were tuned on synthesised voices only. Expect to adjust `VOICEPRINT_THRESHOLD` after trying it with real people.
- **Mic pauses during playback**, so overlapping speech is lost. See the [user guide](user-guide.md#speakers-vs-earbuds).
- **Short words in hands-free** ("dạ", "ok") can be put on the wrong side.
- **Taglish in hands-free:** Filipino has no letters of its own, so until the app knows your voice, sides come from Scribe's tag, and mostly-English Taglish can be put on your side.
- **Mauritian Creole goes through French:** ElevenLabs can't hear or speak it, so it's heard as French and spoken with a French accent. See the table above.
- **Hinglish in hands-free:** until the app knows your voice, a Hindi speaker who switches mostly into English mid-sentence may be detected as English and put on your side. Once settings say the app knows your voice, sides are decided by voice instead.
- **Your-voice threshold** (`VOICEPRINT_ME_THRESHOLD`, default 0.6) hasn't been tuned on real voices yet. The judging logic and routes were tested with the real model, but only on synthetic tones.
