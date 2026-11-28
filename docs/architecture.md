# Architecture

Vietglish is one Next.js app. The browser does the audio work and draws the screen. A small server in the same process holds the API keys and talks to Anthropic and ElevenLabs.

## Overview

```mermaid
flowchart LR
  subgraph Browser
    MIC[Microphone] --> WK[Audio worklet<br/>16 kHz PCM, 100 ms chunks]
    WK --> SL[ScribeListener<br/>lib/scribe.ts]
    UI[Translator screen<br/>app/translator.tsx]
    AUD[Speech player<br/>lib/speech-out.ts]
  end

  subgraph "Local Next.js server"
    TOK["/api/scribe-token"]
    TR["/api/translate"]
    TTS["/api/tts"]
    VO["/api/voices"]
  end

  subgraph Cloud
    SCRIBE[(ElevenLabs Scribe<br/>realtime STT)]
    CLAUDE[(Anthropic API<br/>Claude)]
    ELTTS[(ElevenLabs<br/>text-to-speech)]
  end

  SL -- token --> TOK -- API key --> SCRIBE
  SL <-->|"WebSocket: audio out, text back"| SCRIBE
  SL -- finished sentence --> UI
  UI -- sentence + context --> TR -- streamed --> CLAUDE
  UI -- "your Vietnamese line" --> AUD -- POST --> TTS -- "PCM + word timings" --> ELTTS
  AUD -- "word being spoken" --> UI
  UI --> VO --> ELTTS
```

The only connection that goes from the browser straight to a cloud service is the speech-to-text WebSocket. It authenticates with a single-use token that the server creates, so the ElevenLabs API key never leaves your machine's server process.

## Files

| File | Runs in | Responsibility |
| --- | --- | --- |
| `app/layout.tsx` | Server | Page shell. Imports UI SDK's default stylesheet and `globals.css`. |
| `app/page.tsx` | Server | Renders `<Translator />`. |
| `app/translator.tsx` | Browser | All screen state: turns, settings, the talk button, playback queue, deciding what the mic should listen for. |
| `app/globals.css` | Browser | Styles, light and dark. Overrides UI SDK's `--ui-*` tokens. |
| `lib/scribe.ts` | Browser | Mic capture, resampling, Scribe WebSocket sessions, token prefetching, reconnects. |
| `lib/prompt.ts` | Both | The translation system prompt and the per-request user message builder. Shared types. |
| `lib/elevenlabs.ts` | Server | ElevenLabs base URL and API key helpers. |
| `lib/sentences.ts` | Browser | Splits their speech into sentences and decides which get their own bubble while they're still talking. |
| `lib/speech-out.ts` | Browser | Plays `/api/tts` as it streams in (PCM on an `AudioContext`) and reports which character is being spoken, for the read-along highlight. |
| `app/api/translate/route.ts` | Server | Streams a translation from Claude. |
| `app/api/tts/route.ts` | Server | Streams speech from ElevenLabs in the chosen voice, with per-character timings. |
| `app/api/voices/route.ts` | Server | Lists your ElevenLabs voices. |
| `app/api/scribe-token/route.ts` | Server | Creates a single-use speech-to-text token. |
| `app/people.tsx` | Browser | The speaker dialog (name, notes, remember voice) and the saved-voices list. |
| `lib/voiceprints.ts` | Server | Speaker embeddings with sherpa-onnx, per-speaker accumulation, matching, and the `data/voiceprints.json` store. |
| `app/api/voiceprints/…` | Server | `identify` (POST audio), list and save people (GET/POST), rename or forget (`[id]` PATCH/DELETE). |

## One turn, end to end

### When they speak (Vietnamese)

```mermaid
sequenceDiagram
  participant M as Mic + worklet
  participant S as ScribeListener
  participant E as ElevenLabs Scribe
  participant U as Translator screen
  participant T as /api/translate
  participant C as Claude

  M->>S: 100 ms PCM chunks
  S->>E: input_audio_chunk (base64)
  E-->>S: partial_transcript "Con ăn cơm..."
  S-->>U: onInterim → "hearing" bubble
  U->>T: POST {..., partial: true} (live draft, see below)
  E-->>S: committed_transcript "Con ăn cơm chưa?"
  S-->>U: onFinal(text, "them")
  U->>T: POST {lang, text, direction: "to-en", context, notes}
  T->>C: messages.stream(...)
  C-->>T: text deltas
  T-->>U: streamed plain text
  U-->>U: "Them" bubble fills in word by word
```

If **Read English aloud** is on, the finished English is then read aloud with the browser's `speechSynthesis`, through the same playback queue as your voice.

### When you speak (English)

```mermaid
sequenceDiagram
  participant U as Translator screen
  participant S as ScribeListener
  participant E as ElevenLabs Scribe
  participant T as /api/translate
  participant V as /api/tts
  participant X as ElevenLabs TTS

  U->>S: button down → set("en")
  S->>E: finish Vietnamese session, open English session
  Note over S: audio is queued until the new socket is open
  S->>E: audio chunks
  E-->>S: partial_transcript "Yes I have"
  S-->>U: onInterim(text, "en")
  U->>T: POST {lang, text, direction: "from-en", partial: true}
  T-->>U: streamed "Dạ con ăn rồi" (live draft above your words)
  U->>S: button up → set("them")
  S->>E: final chunk with commit=true, then close
  E-->>S: committed_transcript "Yes I have, thank you."
  S-->>U: onFinal(text, "en")
  Note over U: draft made from these exact words? use it (no new request)
  U->>T: otherwise POST {lang, text, direction: "from-en", ...}
  T-->>U: streamed "Dạ con ăn rồi, cảm ơn cô."
  U->>S: set(null) while speaking
  U->>V: POST /api/tts {lang, voiceId, text}
  V->>X: POST /v1/text-to-speech/{voice}/stream/with-timestamps
  X-->>V: NDJSON: PCM + character timings
  V-->>U: NDJSON (plays as it arrives, word lit up as it's said)
  U->>S: playback ended → set("them")
```

### Live drafts

While anyone is still talking, the partial transcript is translated over and over so the bubble can be read as it's said: their words into English, and your words (talk button held, or English heard in hands-free) into their language. The requests carry `partial: true`, which tells Claude the sentence may stop mid-way and not to guess the ending.

- **One at a time.** When a draft finishes, the newest partial transcript gets the next one, if its words changed, and at most every 300 ms. A new draft only replaces the one on screen once it's at least as long (or finished), so a correction doesn't make the text flicker.
- **Corrections.** Speech-to-text revises its partial transcript as it hears more. Each revision gets a fresh draft, so the translation corrects itself too.
- **Their side shows one sentence.** The live bubble on their side only holds the sentence still being said; the ones before it already have bubbles (next section).
- **Handing over.** When a sentence is committed, the draft made from exactly those words (ignoring case and punctuation) becomes its translation: used as is if finished, or followed to the end if still streaming. Only if no draft matches, or the sentence turned out to be the other side's, is it translated again; the live draft is shown meanwhile. For your replies this means the voice usually starts as soon as you let go.


### Their speech, one sentence at a time

Scribe only commits when the speaker pauses (about 1.5–2 s of silence), so someone who talks without stopping can fill a single commit with many sentences. Its partial transcript is always the whole stretch so far, punctuated as it goes. Without help the live bubble would hold a whole monologue whose translation keeps reshuffling. `SentenceTracker` in `lib/sentences.ts` turns that into one bubble per sentence:

- **Splitting.** A sentence ends at `. ? ! … ।` followed by a space and more words. A full stop on the last words heard doesn't count: Scribe often puts one there and moves it once more words arrive ("…mấy con cá?" then "…mấy con cá rất tươi.").
- **Locking.** A finished sentence gets its own bubble once it reads the same in two partial transcripts in a row. Repeats don't count, because Scribe sends most partials twice. The bubble is translated in full (or takes over a live draft made from exactly those words). The live bubble and its draft move on to the rest. In a test with 11 s of unbroken Vietnamese, each sentence got its bubble about a second after it ended; the commit came 2 s after the last word.
- **Corrections while they talk.** If Scribe revises a locked sentence's words, its bubble is translated again with the old translation greyed meanwhile. If the boundary disappears (the sentence ran on), the bubble is taken down and its words go back into the live bubble.
- **At the commit.** `onCommitted` sets the stretch's bubbles aside, so a new stretch that starts while the commit waits for speaker labels starts fresh. Each final is split into sentences, and these are lined up with the bubbles in order. Same words: kept as is. Different words: translated again. A final sentence that covers several bubbles absorbs them. Sentences with no bubble get new ones. Bubbles left over after the commit's last final (`meta.last`) are removed. Speaker labels and the hands-free voice decision are only known now, so they are applied to the bubbles here; a bubble that turns out to be yours is retranslated into their language and spoken.
- **Reading aloud** of their translations waits for the commit, because playback pauses the mic and would cut them off mid-flow.

Your own replies on the talk button stay one bubble per commit.
## Listening modes

The screen decides what the mic should listen for from four pieces of state, in `app/translator.tsx`:

```ts
const want =
  !on        ? null     // not started, or paused: release the mic entirely
: talking    ? "en"     // button or Space held
: speaking   ? null     // app is playing audio: don't transcribe ourselves
: handsFree  ? "auto"
:              "them";   // their language (Vietnamese, Hindi…)
```

```mermaid
stateDiagram-v2
  [*] --> Off
  Off --> Vietnamese: Start translating
  Vietnamese --> English: hold button
  English --> Vietnamese: release (Hands-free off)
  English --> Auto: release (Hands-free on)
  Vietnamese --> Paused: voice starts playing
  Auto --> Paused: voice starts playing
  Paused --> Vietnamese: playback ends (Hands-free off)
  Paused --> Auto: playback ends (Hands-free on)
  Paused --> English: hold button (cuts playback)
  Auto --> English: hold button
  Vietnamese --> Auto: Hands-free on
  Auto --> Vietnamese: Hands-free off
  Vietnamese --> Off: Pause
  Auto --> Off: Pause
  English --> Off: Pause
  Paused --> Off: Pause
```

`ScribeListener.set(mode)` maps each mode to a Scribe session:

| Mode | Scribe query parameters | Transcript event used | Language of the result |
| --- | --- | --- | --- |
| `"them"` | `language_code=` the screen's code (`vi`, `hi`…), plus `secondary_languages=en` with **Only … + English** on | `committed_transcript` | Always their language → "Them" |
| `"en"` | `language_code=en` | `committed_transcript` | Always English → "You" |
| `"auto"` | `include_language_detection=true&include_timestamps=true`, plus `secondary_languages=<code>&secondary_languages=en` (no `language_code`) with **Only … + English** on | `committed_transcript_with_timestamps` | From its `language_code`, except with **Only … + English** on, where the tag is ignored and only the text is used (see below). If the tag is missing or another language, the text is checked for the language's own letters (`letters` in `lib/languages.ts`: Vietnamese tone marks, Devanagari…), and any other non-Latin script also counts as them (e.g. Hindi heard as Urdu). |
| `null` | no session | — | Mic stays open but audio is dropped |

Every session uses `model_id` from the server (default `scribe_v3_live`), `audio_format=pcm_16000` and `commit_strategy=vad`.

`secondary_languages` is only sent on Scribe v3 models. `language_code` on its own is just a hint: with it set to `vi`, Scribe still writes Chinese audio out in Chinese. `secondary_languages` limits which language Scribe *decides* it heard to the ones listed, which is what stops unclear Vietnamese being heard as something else. Within those two the tag is unreliable on short English ("Ok, sure." comes back tagged `vi`), so hands-free decides from the text instead. Auto mode lists both languages with neither as `language_code`, because a primary bends noisy short English toward it ("Ok, cool." became "Ok, cho." with `language_code=vi`). `ScribeListener.setOnlyTwo()` reconnects the current session when the switch changes.

## Inside `lib/scribe.ts`

### Audio capture

1. `getUserMedia` opens the mic with echo cancellation, noise suppression and auto gain.
2. An `AudioContext` at the device's native rate (usually 44.1 or 48 kHz) feeds an inline `AudioWorklet` called `pcm-chunker`.
3. The worklet takes the first channel, resamples to 16 kHz with linear interpolation, converts to 16-bit integers and posts 1,600-sample (100 ms) chunks to the main thread.
4. The main thread base64-encodes each chunk and hands it to the current session, if there is one.

The worklet is connected to the audio output so every browser keeps running it, but it never writes any samples, so nothing is heard.

The mic stays open while translating, even while playback has it paused, so switching modes doesn't wait for the mic to restart. The Pause button calls `release()`, which stops the mic tracks and closes the audio context.

### Sessions

Each `Session` is one WebSocket with one fixed mode. Switching modes calls `finish()` on the old session and creates a new one immediately:

- **Connecting:** the session takes a token, opens the socket and queues incoming audio (up to 150 chunks, 15 s). On `open` it flushes the queue in order.
- **Finishing:** it stops accepting audio and sends 100 ms of silence with `commit: true` to force out the last sentence. It closes when the committed transcript arrives, or after 2.5 s if nothing comes back. If it was never sent any audio, it closes straight away.
- **Results from a finishing session** still go through `onFinal` with that session's language. This is why releasing the button doesn't lose your last sentence even though a Vietnamese session has already started.
- **Parking their session:** a `them` or `auto` session isn't finished when you hold the button or the voice plays. It is parked: it gets 100 ms of silence for every mic chunk instead of the mic itself, and resumes when the listener returns to the same mode. Scribe closes a socket after about 15 s with no audio at all, but stays open on silence (tested for 30 s), so speaker labels keep pointing at the same people across your replies. A parked session that drops is forgotten without an error, and the next one starts fresh.
- **Speaker labels:** their sessions connect with `diarize=true` (only `scribe_v3_live` supports it; `ELEVENLABS_DIARIZE=off` disables it). Each commit is held until its `diarized_transcript` arrives (up to 1.2 s; it usually takes about 0.1 s). The words are then grouped into same-speaker runs, and each run becomes its own `onFinal` with `{ session, speaker }`. One-word blips in the middle of a sentence join their neighbour. In auto mode the order is `committed_transcript` (with `segment_index`), then `diarized_transcript`, then `committed_transcript_with_timestamps` (language tag, no `segment_index`), so the last of these is matched to the most recent commit. `speakers_merged` is passed to the UI, which relabels the merged speaker's bubbles.
- **Unexpected close:** if the current session drops, the listener reconnects with exponential backoff: 0.5 s, 1 s, 2 s, 4 s, then 8 s at most. The backoff resets once a session has stayed up for 10 s. The screen shows **Reconnecting…** from the drop until the new socket's `onopen` (the listener's `onConnected` callback), rather than the error banner, and the talk button waits until then.

### Tokens

Tokens are single-use and expire after 15 minutes. `TokenPool` keeps one spare token fetched ahead of time so that switching modes doesn't wait on an extra round trip. A spare older than 10 minutes is thrown away and a fresh one fetched.

### Filtering

Committed text is dropped if it is empty, contains no letters or digits, or is entirely a bracketed sound tag such as `(laughs)` or `[music]`.

## Translation

`/api/translate` sends one request per finished sentence. Its parts are:

- **System prompt** (`lib/prompt.ts` → `systemPrompt(lang)`). Describes the interpreter role. Output must be only the translation. Speech recognition errors should be inferred from context. Pronouns and politeness should follow the relationship. Numbers should be written the way they're spoken. The language-specific lines come from that language's `prompt` in `lib/languages.ts`.
- **User message** (`buildUserMessage`), made of three XML-tagged sections:
  - `<speaker_notes>`: the "Conversation context" note, if any.
  - `<conversation_so_far>`: the last 8 finished turns, both original and translation.
  - `<utterance>`: the sentence to translate, with the direction stated just before it.
- **Model call:** Anthropic SDK `client.beta.messages.stream()`, `max_tokens: 2048`, `output_config.effort` from `ANTHROPIC_EFFORT` (default `low`). Server-side refusal fallback is on for models that support it.
- **Streaming:** the route waits for the first stream event before replying. That way an authentication or rate-limit error becomes a proper HTTP error response rather than a broken stream. After that, text deltas are written to a plain-text response as they arrive.

Translations run in parallel. If they say two sentences quickly, both are translated at once and each fills in its own bubble.

## Playback

Everything the app plays goes through one promise queue in `translator.tsx`, so lines are spoken in order and never overlap. While anything is playing, `speaking` is true and the mic mode is `null`.

Interrupting (pressing the talk button, replaying a line, Stop playback, or Pause) increments a generation counter and stops the current clip. Clips queued before the interruption see the old generation and are skipped. Pause also stops translations still in flight from being spoken when they finish, and nothing starts playing while the talk button is held: a sentence finished mid-hold waits for release.

Your Vietnamese lines are played by `lib/speech-out.ts`. It reads `/api/tts`'s newline-delimited JSON as it streams in and schedules each PCM chunk back to back on an `AudioContext`, so playback starts with the first chunk. If the network falls behind, the next chunk starts a little late, and the player maps the context clock back to clip time chunk by chunk. On every animation frame it finds the last character whose start time has passed and reports it; the turn's translation is split into words and the word containing that character is lit up, with the words still to come shown softer. The audio context is created (or woken) on Start, the talk button and Play, because browsers only allow audio to start after a tap or key press. Errors from the server arrive as JSON and go straight to the banner.

**Read English aloud** uses the browser's `speechSynthesis`, whose `boundary` events give the character index of each word as it's read. Some network voices send no boundary events; their words then aren't lit up.

## Voice recognition

Scribe's speaker labels only last for one connection, so recognising people across sessions happens on your computer:

1. `Session` keeps the last 120 s of audio it sent. Scribe's word timestamps count seconds of audio received, so each speaker run's `start`/`end` cuts its audio straight out of that buffer (±0.1 s). It arrives in `onFinal` as `meta.audio`.
2. The browser POSTs each clip to `/api/voiceprints/identify?key=<page>:<session>:<speaker>`. The server turns it into a 192-dimension voiceprint with the 3D-Speaker CAM++ model (zh+en, 16 kHz) through `sherpa-onnx-node`, about 25 ms per clip. Clips under 0.5 s are skipped.
3. Voiceprints for a key are averaged, weighted by seconds. From 2 s onwards the average is compared with every saved person by cosine similarity. It's a match at ≥ 0.6 (`VOICEPRINT_THRESHOLD`) if it also beats the runner-up by 0.08. People the user rejected for that speaker are excluded.
4. Saving a person stores the averaged voiceprint. Saving again folds new audio in, with the old voiceprint's weight capped at 60 s so it can still adapt.

### Your own voice

The same file keeps one more voiceprint, `me`, which hands-free uses to tell you from everyone else whatever language is spoken.

- **Learning:** sentences from an `"en"` session (talk button held) are always you. That session isn't diarized, so its clip is everything sent since the previous sentence, capped at 30 s. The browser POSTs it to `/api/voiceprints/identify?me=learn`, which folds it into `me` (clips under 1 s skipped, old weight capped at 120 s). `GET /api/voiceprints/me` reports `{ seconds, ready, needed }`; `DELETE` forgets it. It counts as ready from 6 s.
- **Deciding:** in `"auto"` mode with `me` ready, each final waits for a voice check before it becomes a bubble. The clip comes from the diarized speaker run, or from the word timings in `committed_transcript_with_timestamps` when there are no speaker labels. The identify route returns `me: { score, isMe, settled }`. The score is the clip's similarity to `me` when the clip is at least 2 s long, otherwise the similarity of everything heard from that speaker key. It counts as you at ≥ `VOICEPRINT_ME_THRESHOLD`. With 4 s heard from a speaker and their average at least 0.1 from the line, the verdict is `settled`, and the browser remembers it for that speaker's later sentences without asking again.
- **Fallbacks:** no audio, no verdict, or no answer within 2 s means the sentence goes by its language. Bubbles are added in the order they were heard, even if one check is slower.

Testing with synthesised Vietnamese from four ElevenLabs voices: 2.7 s clips from the same voice scored 0.70–0.80 against a 5 s enrolment, and different voices at most 0.62. 1.3 s clips were unreliable (0.47–0.68). WeSpeaker ResNet34 (VoxCeleb) was also tried and mixed up two male voices, so it wasn't used. Real voices in a noisy room will score lower, and the threshold may need tuning.

The model is downloaded on first use from the sherpa-onnx GitHub releases. `sherpa-onnx-node` is a native addon with prebuilt binaries for Linux, macOS and Windows; it is listed in `serverExternalPackages` so Next.js loads it from `node_modules` instead of bundling it.

## Data and privacy

| Data | Where it goes | Kept? |
| --- | --- | --- |
| API keys | Read by the local server from `.env.local` | Never sent to the browser |
| Mic audio | Browser → ElevenLabs Scribe, after Start translating, while nothing is playing | Subject to ElevenLabs' policies. The realtime API has an `enable_logging` option (default on) that the app doesn't change. |
| Transcribed text, last 8 turns, your note | Browser → local server → Anthropic | Subject to Anthropic's API data policies |
| Your Vietnamese lines | Browser → local server → ElevenLabs TTS | Subject to ElevenLabs' policies |
| Conversation on screen | Browser memory only | Gone on reload |
| Settings (voice, note, switches) | Browser `localStorage` | Until you clear site data |
| Speaker audio clips (their side, while diarizing) | Browser → local server only, for voice recognition | Not stored. Only an averaged voiceprint is kept in server memory for up to 3 hours. |
| Voiceprints of people you chose to remember | `data/voiceprints.json` on the server's disk (mode 600) | Until you Forget them or delete the file |
| Your own voiceprint, learned from talk-button sentences | Browser → local server only; kept in `data/voiceprints.json` | Until you Forget it or delete the file |

The server runs on your computer, but `next dev` listens on every network interface by default, so other devices on the same network can open it. Anyone who can reach it can spend your API credit, so only run it on networks you trust. To limit it to this computer, start it with `npm run dev -- -H 127.0.0.1`.
