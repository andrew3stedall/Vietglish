import { ELEVEN_BASE, elevenKey, missingKeyResponse } from "@/lib/elevenlabs";
import { languageByCode, speechCode } from "@/lib/languages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.ELEVENLABS_MODEL || "eleven_v4";

// Streams speech with per-character timings, so the screen can light up each word as it's spoken.
// The body is ElevenLabs' newline-delimited JSON, passed straight through: one object per line with
// `audio_base64` (24 kHz 16-bit mono PCM) and, on most lines, `alignment` (the characters of the text
// and their start/end times in seconds from the start of the whole clip). See lib/speech-out.ts.
export async function POST(req: Request) {
  const key = elevenKey();
  if (!key) return missingKeyResponse();

  const body = (await req.json().catch(() => ({}))) as { text?: string; voiceId?: string; lang?: string };
  const text = body.text?.trim();
  const voiceId = body.voiceId || process.env.ELEVENLABS_VOICE_ID || "";
  const lang = languageByCode(body.lang);
  if (!text) return Response.json({ error: "text is required" }, { status: 400 });
  if (!lang) return Response.json({ error: "Unknown language." }, { status: 400 });
  if (!/^[A-Za-z0-9]{8,64}$/.test(voiceId)) {
    return Response.json({ error: "Pick a voice first." }, { status: 400 });
  }

  // pcm_24000 is open to every plan (pcm_44100 needs Pro) and plays without a decoder.
  const upstream = await fetch(
    `${ELEVEN_BASE}/v1/text-to-speech/${voiceId}/stream/with-timestamps?output_format=pcm_24000`,
    {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        text: text.slice(0, 2000),
        model_id: MODEL,
        language_code: speechCode(lang),
      }),
      signal: req.signal,
    },
  ).catch(() => null);

  if (!upstream?.ok || !upstream.body) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    const detail = (await upstream?.text().catch(() => "")) ?? "";
    console.error("ElevenLabs TTS failed", upstream?.status, detail);
    return Response.json(
      {
        error: upstream
          ? `ElevenLabs TTS failed (${upstream.status}): ${detail.slice(0, 300)}`
          : "Could not reach ElevenLabs text-to-speech.",
      },
      { status: 502 },
    );
  }

  return new Response(upstream.body, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
