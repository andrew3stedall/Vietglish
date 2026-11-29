# Getting started

This page takes you from a fresh clone to your first translated conversation.

## What you need

| Requirement | Notes |
| --- | --- |
| Node.js 22.16 or newer | Check with `node -v`. |
| A current browser | Chrome, Edge, Firefox or Safari. The app needs microphone access, `AudioWorklet` and `WebSocket`, which all current browsers have. |
| An Anthropic API account | For translation. Billed per token, separately from any Claude.ai subscription. |
| An ElevenLabs account with a saved voice | For speech-to-text and for speaking in your voice. A cloned voice of your own is the point, but any voice in your library works. |
| A microphone | A headset or earbuds work best. See [Using speakers vs earbuds](user-guide.md#speakers-vs-earbuds). |

## 1. Install

```bash
git clone <this repo>
cd Vietglish
npm install
```

## 2. Get your API keys

### Anthropic

1. Sign in at [console.anthropic.com](https://console.anthropic.com).
2. Add credit under **Billing** if you haven't already. API usage is prepaid and separate from a Claude Pro or Max subscription.
3. Create a key under **API keys**. It starts with `sk-ant-`.

### ElevenLabs

1. Sign in at [elevenlabs.io](https://elevenlabs.io) and go to **Developers → API keys**.
2. Create a key. If you restrict its permissions, it needs all three of:
   - **Voices**: read, to list your voices in the app.
   - **Text to Speech**: to speak your Vietnamese lines.
   - **Speech to Text**: to transcribe the conversation.
3. Optional: copy the **voice ID** of the voice you want as the default. Open the voice in **My Voices**, then use the ID shown in its details or menu. You can also just pick the voice in the app.

## 3. Configure

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```bash
ANTHROPIC_API_KEY=sk-ant-...
ELEVENLABS_API_KEY=sk_...
ELEVENLABS_VOICE_ID=          # optional
```

`.env.local` is git-ignored, so your keys never get committed. All the optional settings are described in [Configuration](configuration.md).

## 4. Run

```bash
npm run dev
```

Open http://localhost:3000. Then:

1. Tap **Create your first act**: give it a name ("Lan's family"), pick its language, and optionally fill in **Who am I talking to?** (see [Tips for good translations](user-guide.md#tips-for-good-translations)).
2. Open settings (⚙) and pick your voice in **Voice for your replies**. The list shows your own voices first; ElevenLabs' stock voices are marked "stock".
3. Tap **New scene**, then **Start translating**. The browser asks for the microphone the first time; allow it.
4. The status at the bottom should go from "Connecting…" to "Listening for Vietnamese" (or "Listening · both of you" with Hands-free on).

Do a quick check by yourself before using it with someone. Hold the button, say "Hello, have you eaten yet?", and let go. You should see the English, then the Vietnamese translation, and then hear it in your voice.

If anything goes wrong, a red banner explains what happened. [Troubleshooting](troubleshooting.md) covers the common ones.

## Using it from your phone

The app runs on your computer, but your phone can open it over the same Wi‑Fi. Browsers only allow the microphone on `https://` pages or on `localhost`, so start the dev server with HTTPS:

```bash
npx next dev --experimental-https -H 0.0.0.0
```

This listens on every network interface, so anyone on that Wi‑Fi can open the app and read your saved scenes; only do it on a network you trust. (Tailscale Serve, which proxies to `127.0.0.1`, works with plain `npm run dev` and needs none of this.) Find your computer's local IP address (for example `192.168.1.20`) and open `https://192.168.1.20:3000` on the phone. The certificate is self-signed, so the phone will warn you the first time; accept it to continue. Next.js writes the certificate into a `certificates/` folder, which is git-ignored.

## Running a production build

The dev server is fine for personal use. For a faster, quieter server:

```bash
npm run build
npm start
```

This still runs only on your machine. Nothing here needs a cloud host.
