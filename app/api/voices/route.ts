import { ELEVEN_BASE, elevenKey, missingKeyResponse } from "@/lib/elevenlabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ElevenVoice = { voice_id: string; name: string; category?: string };

// Your own voices (cloned / designed / professional) first, ElevenLabs' stock voices after.
const ORDER: Record<string, number> = { cloned: 0, professional: 0, generated: 1, premade: 2 };

export async function GET() {
  const key = elevenKey();
  if (!key) return missingKeyResponse();

  const res = await fetch(`${ELEVEN_BASE}/v1/voices`, {
    headers: { "xi-api-key": key },
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text();
    return Response.json(
      { error: `ElevenLabs voices request failed (${res.status}): ${detail.slice(0, 300)}` },
      { status: 502 },
    );
  }
  const data = (await res.json()) as { voices?: ElevenVoice[] };
  const voices = (data.voices ?? [])
    .map((v) => ({ id: v.voice_id, name: v.name, category: v.category ?? "other" }))
    .sort(
      (a, b) =>
        (ORDER[a.category] ?? 1) - (ORDER[b.category] ?? 1) || a.name.localeCompare(b.name),
    );

  return Response.json({ voices, defaultVoiceId: process.env.ELEVENLABS_VOICE_ID || null });
}
