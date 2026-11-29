import { deleteAct, getAct, updateAct } from "@/lib/db";
import { body, checkId, handle, notFound, parseActPatch } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const act = getAct(checkId((await ctx.params).id));
    return act ? Response.json({ act }) : notFound("act");
  });
}

/** Change any of name, language (only while it has no scenes), emoji, color, notes, onlyTwo, archived. */
export function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = checkId((await ctx.params).id);
    return Response.json({ act: updateAct(id, parseActPatch(await body(req))) });
  });
}

/** Delete the act and every scene and line in it. */
export function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => (deleteAct(checkId((await ctx.params).id)) ? new Response(null, { status: 204 }) : notFound("act")));
}
