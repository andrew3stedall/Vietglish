import Anthropic from "@anthropic-ai/sdk";
import { checkId, handle, notFound } from "@/lib/api";
import { titleScene } from "@/lib/title";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Several triggers can fire at once (the sixth line, leaving the scene): one model call per scene.
const g = globalThis as unknown as { __titling?: Map<string, ReturnType<typeof titleScene>> };
const inFlight = (g.__titling ??= new Map());

/**
 * Give a scene an auto title if it still needs one: no title of its own, at least one line, and
 * fewer than two attempts so far. Answers `{ scene, titled }`; a miss leaves the placeholder.
 * Called by the browser (also with navigator.sendBeacon when leaving a scene), so no body is needed.
 */
export function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = checkId((await ctx.params).id);
    let job = inFlight.get(id);
    if (!job) {
      job = titleScene(id).finally(() => inFlight.delete(id));
      inFlight.set(id, job);
    }
    try {
      const r = await job;
      if (!r.scene) return notFound("scene");
      return Response.json(r);
    } catch (err) {
      // Titling is best-effort: the scene keeps its placeholder.
      console.error("scene title error", err);
      const message = err instanceof Anthropic.APIError ? `Anthropic API error ${err.status}` : "Couldn't make a title.";
      return Response.json({ error: message }, { status: 502 });
    }
  });
}
