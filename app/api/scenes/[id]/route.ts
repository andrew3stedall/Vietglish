import { deleteScene, getScene, updateScene, type ScenePatch } from "@/lib/db";
import { BadRequest, body, checkId, handle, notFound, parseSpeakers } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One scene with all its lines, oldest first. */
export function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const scene = getScene(checkId((await ctx.params).id));
    return scene ? Response.json({ scene }) : notFound("scene");
  });
}

/**
 * `title`: a new name (empty or null goes back to untitled). `archived`: true or false.
 * `actId`: move it to another active act in the same language. `speakers`: names, notes and
 * numbers of their speakers, by speaker key (replaces the stored set).
 */
export function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = checkId((await ctx.params).id);
    const b = await body(req);
    const patch: ScenePatch = {};
    if (b.title !== undefined) {
      if (b.title !== null && typeof b.title !== "string") throw new BadRequest("title must be text or null.");
      const t = (b.title as string | null)?.trim() ?? null;
      if (t && t.length > 120) throw new BadRequest("Keep the title to 120 characters.");
      patch.title = t;
    }
    if (b.archived !== undefined) {
      if (typeof b.archived !== "boolean") throw new BadRequest("archived must be true or false.");
      patch.archived = b.archived;
    }
    if (b.actId !== undefined) patch.actId = checkId(b.actId, "actId");
    if (b.speakers !== undefined) patch.speakers = parseSpeakers(b.speakers);
    return Response.json({ scene: updateScene(id, patch) });
  });
}

export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => (deleteScene(checkId((await ctx.params).id)) ? new Response(null, { status: 204 }) : notFound("scene")));
}
