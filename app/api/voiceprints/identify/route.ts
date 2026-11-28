import { MIN_SECONDS, SAMPLE_RATE, accumulate, embed, heard, judgeMe, learnMe, match } from "@/lib/voiceprints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 30 * SAMPLE_RATE * 2; // 30 s of 16 kHz PCM

// Body: raw 16 kHz mono Int16 PCM of one sentence from one speaker.
// ?key= the browser's id for that speaker (page + Scribe session + speaker id). Without it the
//   clip is only compared with your own voice.
// ?exclude= comma-separated person ids the user said this is not.
// ?me=learn  this clip is certainly you (talk button held): add it to your own voiceprint instead.
export async function POST(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  const learn = url.searchParams.get("me") === "learn";
  const exclude = (url.searchParams.get("exclude") ?? "").split(",").filter(Boolean);

  const buf = await req.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) return Response.json({ error: "clip too long" }, { status: 413 });
  const pcm = new Int16Array(buf, 0, Math.floor(buf.byteLength / 2));
  const clipSeconds = pcm.length / SAMPLE_RATE;

  let emb: Float32Array | null;
  try {
    emb = await embed(pcm);
  } catch (err) {
    console.error("voiceprint error", err);
    return Response.json({ error: `Voice recognition failed: ${(err as Error).message}` }, { status: 500 });
  }

  if (learn) {
    return Response.json({ myVoice: emb ? learnMe(emb, clipSeconds) : null });
  }

  if (emb && key) accumulate(key, emb, clipSeconds);
  const h = key ? heard(key) : null;
  const seconds = h?.seconds ?? 0;
  const m = h && seconds >= MIN_SECONDS ? match(h.embedding, exclude) : null;
  return Response.json({
    seconds: Number(seconds.toFixed(2)),
    enough: seconds >= MIN_SECONDS,
    match: m,
    me: judgeMe(emb, clipSeconds, key),
  });
}
