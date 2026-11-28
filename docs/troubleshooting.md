# Troubleshooting

Most problems show up as a red banner just above the talk button (failed translations show on their own line, with **Retry translation**). Find the message below. For more detail, check the terminal running `npm run dev`, where the server logs the full error.

## Setup and keys

| Message or symptom | Cause | Fix |
| --- | --- | --- |
| "ANTHROPIC_API_KEY is not set. Add it to .env.local and restart." | No Anthropic credentials. | Add the key to `.env.local` (not `.env.example`) and restart `npm run dev`. |
| "Anthropic API key is missing or invalid" | The key is wrong or was revoked. | Create a new key in the Anthropic Console. |
| "Anthropic API error 400: …" mentioning credit or billing | No API credit left. | Add credit under **Billing** in the Anthropic Console. A Claude.ai subscription doesn't cover API use. |
| "Anthropic rate limit hit" | Too many requests for your account's tier. | Wait a moment. Persistent limits rise as your account's usage tier goes up. |
| "ELEVENLABS_API_KEY is not set…" | No ElevenLabs key. | Add it to `.env.local` and restart. |
| "ElevenLabs voices request failed (401)…" | Bad key, or the key lacks the **Voices** read permission. | Check the key's permissions in ElevenLabs → Developers → API keys. |
| "ElevenLabs refused the speech-to-text token…" | The key lacks the **Speech to Text** permission. | Edit the key's permissions, or create a new key with all three permissions. |
| "Loading voices…" never changes (settings → Voice for spoken replies) | `/api/voices` failed, and a banner should say why. | Open http://localhost:3000/api/voices to see the raw error. |
| "Loading voices…" never changes on a phone or another computer, with no banner, and switches do nothing | `next dev` blocks its scripts for hosts it doesn't trust, so the page never starts. | `*.ts.net` (Tailscale) and private LAN addresses are allowed in `next.config.ts`. For any other hostname, set `DEV_ORIGINS=thathost` in `.env.local`, then restart `npm run dev`. |

## Microphone and listening

| Message or symptom | Cause | Fix |
| --- | --- | --- |
| "Microphone blocked…" | You denied the permission prompt, or the OS blocks the browser from the mic. | Click the lock or site-settings icon in the address bar and allow the microphone, then press **Try microphone again** (the big button). On macOS also check **System Settings → Privacy & Security → Microphone**. |
| "This browser can't stream the microphone…" | Old browser, or the page isn't on `https://` or `localhost`. | Use a current browser. From another device, use the HTTPS setup in [Getting started](getting-started.md#using-it-from-your-phone). |
| Stuck on "Connecting…" | The token or WebSocket can't connect. | Check for a banner. Test http://localhost:3000/api/scribe-token in a tab: it should return a `token`. Firewalls or VPNs that block `wss://api.elevenlabs.io` will also cause this. |
| Status stays on "Reconnecting…" | The Scribe connection dropped and keeps failing to reopen. | The app reconnects by itself, waiting a little longer after each failure, and the status goes back to Listening (and the talk button is usable again) once speech gets through. If it stays, check your network and your ElevenLabs quota. |
| "Speech-to-text: quota_exceeded" (or similar) | ElevenLabs usage limit reached. | Check your ElevenLabs plan and usage. |
| Nothing appears when they talk | The mic is muted, the wrong input device is selected, or the app is paused while speaking. | Check the status line says "Listening…". Choose the right mic in the browser's site settings or your OS sound settings. |
| Vietnamese comes out as English words, or as gibberish | Hands-free misdetected the language, or the speech-to-text model struggled. | Turn Hands-free off so the mic is fixed to Vietnamese. If it's still poor, try `ELEVENLABS_STT_MODEL=scribe_v2_realtime`. |
| Sentences are cut in half, or take long to finish | Pause detection settings. | See [Development → Making sentences end sooner or later](development.md#making-sentences-end-sooner-or-later). |
| Your last few words go missing after releasing the button | The final flush didn't return in time. | Keep holding for half a second after you finish speaking. See [Known gaps](development.md#known-gaps-and-assumptions). |
| The app translates its own voice | Playback isn't pausing the mic, which shouldn't happen. | Check the status shows "Speaking…" during playback. Report it with the browser and version. |

## Translation

| Message or symptom | Cause | Fix |
| --- | --- | --- |
| A bubble shows "…" and never fills in | The translation came back empty, usually a declined request (the server log shows `translation refused`), or the stream failed. | Rephrase and say it again. |
| Wrong pronouns (anh/em/cô…) | Claude doesn't know the relationship. | Fill in **Conversation context** See the [user guide](user-guide.md#tips-for-good-translations). |
| Mistranslations that make sense phonetically | Speech recognition misheard, so Claude translated the wrong words. | Read the small original text under the bubble to check. Speak a little more slowly, or mention names in the note. |
| Translations feel slow | Opus with thinking is the slowest option. | Set `ANTHROPIC_MODEL=claude-haiku-5-5` in `.env.local`. |
| "Anthropic API error 400" after changing `ANTHROPIC_MODEL` | Some request settings aren't supported by that model. | Check the model ID is exact. The app only sends `fallbacks` to models that support it. If another setting is rejected, the error message names it. |

## Voice output

| Message or symptom | Cause | Fix |
| --- | --- | --- |
| "Pick one of your ElevenLabs voices first." | No voice selected. | Choose one in settings (⚙) → **Voice for spoken replies**. |
| "ElevenLabs TTS failed (…)" | Unknown voice ID, missing **Text to Speech** permission, quota, or a model/endpoint mismatch. | The message includes ElevenLabs' explanation. If you set `ELEVENLABS_MODEL=eleven_v4_turbo`, try removing it. |
| Translation appears but nothing plays | The browser blocked autoplay, or the system output is muted. | Click anywhere on the page once (browsers allow audio after you've interacted with a page), and check the volume and output device. |
| Voice starts slowly | Translation plus speech generation take time before the first sound. | Try `eleven_v4_turbo` and Haiku. See [Development → Starting the voice sooner](development.md#starting-the-voice-sooner). |
| Wrong accent or English pronunciation of Vietnamese | Clone trained on English speech. | Your clone speaks Vietnamese with your accent, which is expected. A clone trained on some Vietnamese audio, or a professional clone, sounds more native. |

## Still stuck?

1. Look at the `npm run dev` terminal output. Every route logs the upstream error in full.
2. Call the routes directly. The [API reference](api.md) has `curl` examples.
3. Run `npm run typecheck` if you've edited the code.
