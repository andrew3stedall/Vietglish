# API reference

The app's local server has four routes under `/api`. The browser page uses all of them. You can also call them yourself with `curl` while `npm run dev` is running, which is handy for checking keys.

All routes run on the Node.js runtime and are never cached. Every error response has the same JSON shape:

```json
{ "error": "Human-readable message" }
```

| Route | Method | Purpose |
| --- | --- | --- |
| [`/api/translate`](#post-apitranslate) | POST | Translate one sentence, streamed |
| [`/api/tts`](#post-apitts) | POST | Speak Vietnamese in a voice: streamed PCM with word timings |
| [`/api/voices`](#get-apivoices) | GET | List your ElevenLabs voices |
| [`/api/scribe-token`](#get-apiscribe-token) | GET | Single-use token for realtime speech-to-text |

---

## `POST /api/translate`

Translates one utterance with Claude and streams the result back as plain text.

Source: [`app/api/translate/route.ts`](../app/api/translate/route.ts)

### Request body

```json
{
  "lang": "vietglish",
  "text": "Con ăn cơm chưa?",
  "direction": "to-en",
  "context": [
    { "who": "me", "source": "Hello!", "translation": "Dạ, con chào cô ạ!" }
  ],
  "notes": "my girlfriend's mum, call her cô, I'm cháu"
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `lang` | string | yes | Which language screen is asking: a `slug` from [`lib/languages.ts`](../lib/languages.ts), e.g. `"vietglish"` or `"hinglish"`. Picks the language and its prompt. |
| `text` | string | yes | The utterance. Surrounding whitespace is trimmed. |
| `direction` | `"to-en"` \| `"from-en"` | yes | `to-en` for their language into English, `from-en` for your English into theirs. |
| `context` | array of `{ who: "them" \| "me", source, translation }` | no | Earlier turns, oldest first. Only the last 8 are used. |
| `notes` | string | no | The "Conversation context" note. |

### Response

`200` with `Content-Type: text/plain; charset=utf-8`. The body is the translation, streamed as it's generated, with nothing else in it.

If the model declines the request even after the fallback, the stream ends with whatever text came before. That is usually nothing. The server logs `translation refused` with the details.

If the connection to Anthropic fails partway through, the stream is aborted with an error. The browser shows that turn as failed.

### Errors

| Status | When |
| --- | --- |
| 400 | `text` missing or empty, `direction` isn't one of the two values, or `lang` isn't a known screen. |
| 401 | Anthropic rejected the API key. |
| 429 | Anthropic rate limit. |
| 500 | No Anthropic credentials configured. |
| 502 | Any other Anthropic API error (the message includes its status), or the API couldn't be reached. |

### Example

```bash
curl -N -X POST http://localhost:3000/api/translate \
  -H 'Content-Type: application/json' \
  -d '{"lang":"hinglish","text":"Have you eaten yet?","direction":"from-en"}'
```

`-N` turns off curl's buffering so you can watch it stream.

---

## `POST /api/tts`

Speaks text in an ElevenLabs voice and streams the audio back together with the time each character is spoken, so the screen can light up each word as it's said. The browser plays it with [`lib/speech-out.ts`](../lib/speech-out.ts).

Source: [`app/api/tts/route.ts`](../app/api/tts/route.ts)

### Request body (JSON)

| Field | Required | Description |
| --- | --- | --- |
| `lang` | yes | Language screen slug, e.g. `vietglish`. Sets the `language_code` sent to ElevenLabs. |
| `text` | yes | What to say. Cut to 2,000 characters. |
| `voiceId` | no | ElevenLabs voice ID: 8–64 letters and digits. Falls back to `ELEVENLABS_VOICE_ID`. |

### What it sends to ElevenLabs

`POST https://api.elevenlabs.io/v1/text-to-speech/{voiceId}/stream/with-timestamps?output_format=pcm_24000` with:

```json
{ "text": "...", "model_id": "eleven_v4", "language_code": "vi" }
```

`model_id` comes from `ELEVENLABS_MODEL`; `language_code` is the screen's language (`vi`, `hi`…). `pcm_24000` is available on every plan (`pcm_44100` needs Pro) and needs no decoder in the browser.

### Response

`200` with `Content-Type: application/x-ndjson`, streamed straight through from ElevenLabs. Each line is one JSON object:

```json
{
  "audio_base64": "AAD+//7/…",
  "alignment": {
    "characters": ["X", "i", "n", " "],
    "character_start_times_seconds": [0, 0.07, 0.12, 0.2],
    "character_end_times_seconds": [0.07, 0.12, 0.2, 0.25]
  },
  "normalized_alignment": { "…": "…" }
}
```

- `audio_base64` is 16-bit little-endian mono PCM at 24 kHz.
- `alignment` is missing or `null` on some lines. Taken together, its `characters` spell out the text sent, one entry per character, and the times count from the start of the whole clip, not from that line's audio. The timings usually arrive ahead of the audio they describe.

If the browser disconnects, the request to ElevenLabs is cancelled too.

### Errors

| Status | When |
| --- | --- |
| 400 | `text` missing, `lang` unknown, or no valid voice ID (`"Pick a voice first."`). |
| 500 | `ELEVENLABS_API_KEY` not set. |
| 502 | ElevenLabs returned an error or couldn't be reached. The message includes its status and the start of its reply, for example a missing permission or an unknown voice. |

### Example

```bash
curl -X POST http://localhost:3000/api/tts -H 'Content-Type: application/json' \
  -d '{"lang":"vietglish","voiceId":"YOUR_VOICE_ID","text":"Xin chào"}'
```

---

## `GET /api/voices`

Lists the voices in your ElevenLabs account.

Source: [`app/api/voices/route.ts`](../app/api/voices/route.ts)

### Response

```json
{
  "voices": [
    { "id": "AbC123...", "name": "My clone", "category": "cloned" },
    { "id": "XyZ789...", "name": "Aria", "category": "premade" }
  ],
  "defaultVoiceId": "AbC123..."
}
```

| Field | Description |
| --- | --- |
| `voices[].id` | ElevenLabs `voice_id`. |
| `voices[].name` | Display name. |
| `voices[].category` | ElevenLabs category, for example `cloned`, `professional`, `generated` or `premade`. `other` if missing. |
| `defaultVoiceId` | `ELEVENLABS_VOICE_ID`, or `null`. |

The list is sorted so your own voices come first: `cloned` and `professional`, then `generated` and anything else, then ElevenLabs' stock `premade` voices. Within each group it's alphabetical.

### Errors

| Status | When |
| --- | --- |
| 500 | `ELEVENLABS_API_KEY` not set. |
| 502 | ElevenLabs returned an error, for example the key lacks the Voices permission. |

---

## `GET /api/scribe-token`

Creates a single-use token the browser uses to open the realtime speech-to-text WebSocket without seeing your API key.

Source: [`app/api/scribe-token/route.ts`](../app/api/scribe-token/route.ts)

### What it sends to ElevenLabs

`POST https://api.elevenlabs.io/v1/single-use-token/realtime_scribe` with the `xi-api-key` header.

### Response

```json
{ "token": "sutkn_...", "model": "scribe_v3_live" }
```

| Field | Description |
| --- | --- |
| `token` | Valid for one connection, and expires 15 minutes after it is created. |
| `model` | `ELEVENLABS_STT_MODEL`, so the browser knows which `model_id` to request. |

The browser then connects to:

```
wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=…&token=…&audio_format=pcm_16000&commit_strategy=vad&…
```

See [Architecture → Listening modes](architecture.md#listening-modes) for the rest of the parameters.

### Errors

| Status | When |
| --- | --- |
| 500 | `ELEVENLABS_API_KEY` not set. |
| 502 | ElevenLabs refused. On 401 or 403 the message says to check the key's **Speech to Text** permission. |
