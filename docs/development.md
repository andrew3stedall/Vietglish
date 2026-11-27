# Development

Notes for changing the code.

## Project layout

```
.
├── app/
│   ├── api/
│   │   ├── scribe-token/route.ts   single-use speech-to-text token
│   │   ├── translate/route.ts      Claude translation, streamed
│   │   ├── tts/route.ts            ElevenLabs voice, streamed mp3
│   │   └── voices/route.ts         list your voices
│   ├── globals.css                 all styles (light + dark)
│   ├── layout.tsx                  page shell, stylesheet imports
│   ├── page.tsx                    renders <Translator />
│   └── translator.tsx              the whole screen (client component)
├── lib/
│   ├── elevenlabs.ts               base URL + key helpers (server)
│   ├── prompt.ts                   system prompt + message builder
│   └── scribe.ts                   mic capture + Scribe WebSocket (browser)
├── docs/                           this documentation
├── .env.example                    template for .env.local
└── package.json
```

[Architecture](architecture.md) explains how the pieces fit together.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload at http://localhost:3000 |
| `npm run build` | Production build. Also runs Next's type check. |
| `npm start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |

## Dependencies

| Package | Why |
| --- | --- |
| `next`, `react`, `react-dom` | App framework |
| `@anthropic-ai/sdk` | Claude API client, used server-side only |
| `@ui-sdk/react`, `@ui-sdk/core` | Unstyled, accessible Switch, Select and Button. Pinned to an exact beta version because the API may still change. |

There is no ElevenLabs package. The server calls its REST API with `fetch`, and the browser uses the built-in `WebSocket` for Scribe. ElevenLabs' official SDKs don't expose all the realtime options the app needs, such as language detection in hands-free mode, so calling the API directly gives full control. The trade-off is that changes to ElevenLabs' API need hand edits here.

## Conventions

- **Keys stay on the server.** Anything that needs an API key goes in an `app/api/*` route. The browser only gets results or single-use tokens.
- **Errors are user-readable.** Routes return `{ error }` with a message that tells the user what to fix. The screen shows it in the red banner. Log the technical detail with `console.error` on the server.
- **Stream whenever the user is waiting.** Translations and speech both stream, so the first words show up or play as early as possible.
- **UI SDK for interactive controls.** Use its components (imported per component, for example `@ui-sdk/react/switch`) and style them through `data-slot` and state attributes like `data-checked` in `globals.css`. Its component docs ship inside the package at `node_modules/@ui-sdk/react/docs/`.
- **Colors are CSS variables** in `:root` in `globals.css`, defined with `light-dark()` so both themes stay in step.

## Common changes

### Changing how translations sound

Edit `SYSTEM_PROMPT` in [`lib/prompt.ts`](../lib/prompt.ts). It's written as plain guidance rather than strict rules. For example, to make the Vietnamese more Southern in flavor, add a line like:

> Prefer Southern Vietnamese vocabulary and particles (e.g. "dạ", "nha", "hông"), since the listener is from Saigon.

To give Claude more or less history, change `.slice(-8)` in two places: `translate()` in `app/translator.tsx` and the `POST` handler in `app/api/translate/route.ts`.

### Using a different language pair

The language pair is spread over a few places. To make it, for example, Korean ↔ English:

1. **`lib/prompt.ts`:** update the system prompt and the two direction labels in `buildUserMessage`.
2. **`lib/scribe.ts`:**
   - Change the `"vi"` mode's `language_code`.
   - Update `pickLang()` and the `VI_CHARS` fallback check. For Korean, a Hangul range like `/[가-힯]/` works.
3. **`app/api/tts/route.ts`:** change `language_code: "vi"`.
4. **`app/translator.tsx`:** update the status and empty-state text.

Check that the chosen speech-to-text and voice models support the language in ElevenLabs' model docs.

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
- The real test is a conversation: turn on Translate mode, check both directions, then try hands-free.

## Known gaps and assumptions

Some ElevenLabs behavior isn't fully documented. The code makes these assumptions. If one turns out wrong, this is where to look.

| Assumption | Where | If it's wrong |
| --- | --- | --- |
| ✅ Verified 2026-11-28 with synthesised speech: Scribe transcribes Vietnamese well with `language_code=vi`, tone marks included. | `lib/scribe.ts` | — |
| ✅ Verified 2026-11-28: in auto mode, `committed_transcript_with_timestamps` carries `language_code` (e.g. `"vi"`). It has no `segment_index` and arrives after its `committed_transcript` and `diarized_transcript`. | `Session.onMessage` | Hands-free falls back to checking for Vietnamese letters. |
| ✅ Verified 2026-11-28: `diarize=true` on `scribe_v3_live` labels words `speaker_0`, `speaker_1`… in `diarized_transcript`, about 0.1 s after the commit. Partial transcripts carried no speaker ids. A socket fed silence stays open for 30 s+ and keeps its labels; one fed nothing closes after ~15 s. | `Session`, `ScribeListener.set` | Bubbles show plain "Them", or parked sessions reconnect and renumber speakers. |
| Sending a final chunk with `commit: true` flushes the last sentence when the button is released, even with `commit_strategy=vad`. | `Session.commitAndClose` | The last few words of a held-button turn are lost. The session closes after 2.5 s either way. |
| `eleven_v4` works on the `/stream` text-to-speech endpoint. This one is documented. | `app/api/tts/route.ts` | — |
| `eleven_v4_turbo` works on the same endpoint. Not documented. | Only if you set it | You'll get a 502 with ElevenLabs' message. Switch back. |

Other limitations:

- **One device.** The app expects both people to be in the same room as one computer or phone.
- **No saved history.** Reloading clears the conversation.
- **Voice recognition thresholds** were tuned on synthesised voices only. Expect to adjust `VOICEPRINT_THRESHOLD` after trying it with real people.
- **Mic pauses during playback**, so overlapping speech is lost. See the [user guide](user-guide.md#speakers-vs-earbuds).
- **Short words in hands-free** ("dạ", "ok") can be put on the wrong side.
