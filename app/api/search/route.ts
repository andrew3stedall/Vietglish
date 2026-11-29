import { handle } from "@/lib/api";
import { search } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * `?q=` words to look for in every scene's lines (what was said and its translation, accents
 * ignored, each word as a prefix) and titles. `{ results }`: scenes, best match first, each with
 * up to 3 matching lines.
 */
export function GET(req: Request) {
  return handle(() => {
    const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 200);
    return Response.json({ results: search(q) });
  });
}
