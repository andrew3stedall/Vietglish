import { ELEVEN_BASE, elevenKey, missingKeyResponse } from "@/lib/elevenlabs";
import { getLanguage } from "@/lib/languages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.ELEVENLABS_MODEL || "eleven_v4";

// GET so an <audio> element can point straight at it and start playing while bytes stream in.
export async function GET(req: Request) {
  const key = elevenKey();
  if (!key) return missingKeyResponse();

  const url = new URL(req.url);
  const text = url.searchParams.get("text")?.trim();
  const voiceId = url.searchParams.get("voiceId") || process.env.ELEVENLABS_VOICE_ID || "";
  const lang = getLanguage(url.searchParams.get("lang"));
  if (!text) return Response.json({ error: "text is required" }, { status: 400 });
  if (!lang) return Response.json({ error: "Unknown language." }, { status: 400 });
  if (!/^[A-Za-z0-9]{8,64}$/.test(voiceId)) {
    return Response.json({ error: "Pick a voice first." }, { status: 400 });
  }

  const upstream = await fetch(
    `${ELEVEN_BASE}/v1/text-to-speech/${voiceId}/stream?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: text.slice(0, 2000),
        model_id: MODEL,
        language_code: lang.code,
      }),
      signal: req.signal,
    },
  );

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    console.error("ElevenLabs TTS failed", upstream.status, detail);
    return Response.json(
      { error: `ElevenLabs TTS failed (${upstream.status}): ${detail.slice(0, 300)}` },
      { status: 502 },
    );
  }

  return new Response(upstream.body, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
  });
}
