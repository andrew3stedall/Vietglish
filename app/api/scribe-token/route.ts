import { ELEVEN_BASE, elevenKey, missingKeyResponse } from "@/lib/elevenlabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = process.env.ELEVENLABS_STT_MODEL || "scribe_v3_live";

// Mints a single-use token (valid 15 minutes, one connection) so the browser can open
// the realtime speech-to-text socket without ever seeing the API key.
export async function GET() {
  const key = elevenKey();
  if (!key) return missingKeyResponse();

  const res = await fetch(`${ELEVEN_BASE}/v1/single-use-token/realtime_scribe`, {
    method: "POST",
    headers: { "xi-api-key": key },
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text();
    console.error("ElevenLabs token request failed", res.status, detail);
    return Response.json(
      {
        error:
          res.status === 401 || res.status === 403
            ? "ElevenLabs refused the speech-to-text token. Check that your API key has the Speech to Text permission."
            : `ElevenLabs token request failed (${res.status}): ${detail.slice(0, 300)}`,
      },
      { status: 502 },
    );
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) {
    return Response.json({ error: "ElevenLabs returned no token." }, { status: 502 });
  }
  // Speaker labels on their side (scribe_v3_live only). ELEVENLABS_DIARIZE=off turns them off.
  const diarize = process.env.ELEVENLABS_DIARIZE !== "off";
  return Response.json({ token: data.token, model: MODEL, diarize });
}
