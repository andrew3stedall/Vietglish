# Configuration

All configuration is done with environment variables in `.env.local` at the project root. Restart `npm run dev` after changing it. A template is in [`.env.example`](../.env.example).

## Environment variables

### Required

| Variable | Used by | Description |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | `/api/translate` | Your Anthropic API key. The Anthropic SDK also accepts its other credential sources (for example `ANTHROPIC_AUTH_TOKEN` or an `ant auth login` profile), but an API key is the simplest. |
| `ELEVENLABS_API_KEY` | `/api/voices`, `/api/tts`, `/api/scribe-token` | Your ElevenLabs API key. Needs the **Voices** (read), **Text to Speech** and **Speech to Text** permissions. |

### Optional

| Variable | Default | Description |
| --- | --- | --- |
| `ELEVENLABS_VOICE_ID` | none | Voice to select the first time the app opens, and the fallback for `/api/tts` if no voice is passed. After you pick a voice in the app, the saved choice wins. |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Claude model used for translation. See [Choosing a Claude model](#choosing-a-claude-model). |
| `ANTHROPIC_TITLE_MODEL` | `claude-haiku-5-5` | Claude model that names scenes after what they're about. Its request turns thinking off, which Haiku 5.5 accepts at low effort; another model may reject that. |
| `ANTHROPIC_EFFORT` | `low` | How much Claude thinks before answering: `low`, `medium` or `high`. Higher is slower and costs more. `low` is plenty for one sentence. |
| `ELEVENLABS_STT_MODEL` | `scribe_v3_live` | Realtime speech-to-text model. `scribe_v2_realtime` is the previous one, and has no speaker labels. |
| `ELEVENLABS_DIARIZE` | on | Set to `off` to turn off speaker labels (Speaker 1, Speaker 2…) on their side. Voice recognition needs them. |
| `VOICEPRINT_THRESHOLD` | `0.6` | How similar a voice must be to a saved person to be named (0–1). Raise it if people get mixed up; lower it if saved people aren't recognised. |
| `VOICEPRINT_MODEL` | `models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx` | Speaker-embedding model file. Downloaded there (28 MB) the first time it's needed. |
| `VOICEPRINT_ME_THRESHOLD` | same as `VOICEPRINT_THRESHOLD` | How similar a sentence must be to your own voiceprint for hands-free to count it as you (0–1). Raise it if their sentences land on your side; lower it if yours land on theirs. |
| `VOICEPRINT_STORE` | `data/voiceprints.json` | Where saved voiceprints are kept, your own included. |
| `DATABASE_PATH` | `$XDG_DATA_HOME/vietglish/vietglish.db`, else `~/.local/share/vietglish/vietglish.db` | Where acts, scenes and app settings are saved. Give dev servers for other branches or worktrees their own file so they don't touch your real history. |
| `DEV_ORIGINS` | none | Extra hostnames allowed to open the dev server, comma-separated. Tailscale (`*.ts.net`) and private LAN addresses are already allowed. |
| `ELEVENLABS_MODEL` | `eleven_v4` | Text-to-speech model for your voice. See [Choosing a voice model](#choosing-a-voice-model). |

## Choosing a Claude model

Translation of a single spoken sentence is an easy task, so the main trade-off is speed and cost.

| Model | Speed | Cost per hour* | Notes |
| --- | --- | --- | --- |
| `claude-opus-5-5` (default) | Slower | ~$2 | Most capable. Thinking can't be switched off on this model, so `ANTHROPIC_EFFORT=low` keeps it short. |
| `claude-sonnet-5-5` | Medium | ~$1 | Middle ground. |
| `claude-haiku-5-5` | Fastest | ~$0.05 | Usually just as good for one-sentence translation, and noticeably snappier. Worth trying first. |

\*About 300 translated lines an hour, each with ~800 input tokens and 100–200 output tokens. Estimates from list prices as of November 2026; check [Anthropic's pricing](https://www.anthropic.com/pricing) for current rates.

On Opus 5 / 5.5, Sonnet 5.5 and Fable / Mythos 5.x, requests turn on Anthropic's server-side fallback (`fallbacks: "default"`). If a safety classifier declines a translation, the API retries it on a fallback model in the same call. Other models, including Haiku 5.5, don't support it, so the app leaves it off for them automatically (the `FALLBACKS` check in [`app/api/translate/route.ts`](../app/api/translate/route.ts)). A translation that is still declined is logged in the server console, and its bubble shows "…" instead of text.

## Choosing a voice model

| Model | Notes |
| --- | --- |
| `eleven_v4` (default) | ElevenLabs' flagship. Documented to work with the streaming endpoint and with instant and professional voice clones. $0.08 per 1,000 characters on the API price list. No latency figure is published. |
| `eleven_v4_turbo` | Built for real-time conversation, ~100 ms model latency, half the price. ElevenLabs' docs don't explicitly confirm it on the streaming endpoint this app uses, so try it. If you get an error, switch back. |
| `eleven_flash_v2_5` | Older low-latency model, also supports Vietnamese. |

All three support Vietnamese. The v4 models also list Hindi, Thai, Filipino and Mandarin (`eleven_flash_v2_5` doesn't have Thai). The app sends the act's language as `language_code` (`vi`, `hi`, `th`, `fil`, `zh`; `eleven_v4` rejects `tl` for Tagalog). Mauritian Creole isn't on any ElevenLabs list, so it is sent as French (`fr`) and your voice reads it with a French accent (see [Known gaps](development.md#known-gaps-and-assumptions)).

## Speech-to-text settings

These are set in code ([`lib/scribe.ts`](../lib/scribe.ts)), not environment variables:

| Setting | Value | Why |
| --- | --- | --- |
| Audio format | 16 kHz mono PCM (`pcm_16000`) | Scribe's default. The browser's mic is resampled in an audio worklet. |
| Chunk size | 100 ms | Small enough for live partial text. |
| Commit strategy | `vad` | Scribe decides a sentence has ended when there's a pause. |
| Conversation pause | 0.7 s | Scribe can commit speech between replies and assign speaker labels sooner. Push-to-talk uses the provider's default. |
| Language | The act's language (`vi`, `hi`…) normally, `en` while the button is held, auto-detect in hands-free. With the act's **Only … + English** on, `secondary_languages` narrows detection to that language and English. | See [Architecture → Listening modes](architecture.md#listening-modes). |
| Buffer while connecting | up to 15 s | Audio captured before a connection is ready is queued, not lost. |

Other VAD settings use ElevenLabs' defaults. Adjust `vad_silence_threshold_secs` in `Session.connect()` if speech is cut too early or commits too slowly.

## Where settings live

| Setting | Level | Stored in |
| --- | --- | --- |
| Language, "Who am I talking to?", **Only … + English**, name, emoji, colour | Each act | `acts` table |
| Voice for your replies, **Read English to me**, **Hands-free** | The whole app | `app_settings` table |
| Saved voices, your own voice | The whole app | `data/voiceprints.json` |

All of these are on the server, so they're the same on your laptop and your phone. The old per-language screens kept settings in the browser's `localStorage` (`vietglish.voice`, `vietglish.readEnglish`, `vietglish.handsFree`, `<screen>.notes`). The first time the app opens in that browser, the voice and switches are copied to `app_settings` if nothing is saved there yet, and a screen's notes are offered when you create the first act in that language.

## Running costs

Rough cost of one hour of steady conversation, from list prices as of November 2026:

| Service | Usage | Cost |
| --- | --- | --- |
| ElevenLabs Scribe realtime | Billed per second while the mic is streaming | ~$0.22 / hour |
| Claude | ~300 short translations | ~$2 (Opus 5.5) or ~$0.05 (Haiku 5.5) |
| ElevenLabs voice | Only your lines, ~9,000 characters | ~$0.70 (`eleven_v4`), ~$0.35 (`eleven_v4_turbo`) |
| Scene titles | At most 2 short Haiku 5.5 requests per scene | well under $0.001 per scene |

The mic only streams after **Start translating** and while nothing is playing, so pause (⏸) when you're not using it. On an ElevenLabs subscription plan, usage comes out of your plan's credits instead of being billed in dollars.
