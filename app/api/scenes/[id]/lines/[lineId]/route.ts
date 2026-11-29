import { deleteLine, upsertLine } from "@/lib/db";
import { BadRequest, body, checkId, handle, notFound, parseLine } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; lineId: string }> };

/**
 * Save one finished line (insert, or update in place when re-sent after a re-translation or a new
 * speaker label). The first line of a new scene also carries `actId` (and a `title` if it was
 * renamed before anything was said), and creates the scene.
 */
export function PUT(req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    const sceneId = checkId(p.id, "scene id");
    const lineId = checkId(p.lineId, "line id");
    const b = await body(req);
    if (b.title !== undefined && b.title !== null && typeof b.title !== "string") throw new BadRequest("title must be text.");
    const create = b.actId !== undefined ? { actId: checkId(b.actId, "actId"), title: (b.title as string | null) ?? null } : undefined;
    const { scene, created } = upsertLine(sceneId, lineId, parseLine(b), create);
    return Response.json({ scene }, { status: created ? 201 : 200 });
  });
}

/** Remove a line (a bubble the final transcript did away with). */
export function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const p = await ctx.params;
    return deleteLine(checkId(p.id, "scene id"), checkId(p.lineId, "line id")) ? new Response(null, { status: 204 }) : notFound("line");
  });
}
