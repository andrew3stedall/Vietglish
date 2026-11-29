import { listScenes } from "@/lib/db";
import { checkId, handle } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Scenes, newest activity first. `?act=<id>` for one act, `?archived=0|1` for active or archived only. */
export function GET(req: Request) {
  return handle(() => {
    const q = new URL(req.url).searchParams;
    const act = q.get("act");
    const archived = q.get("archived");
    return Response.json({
      scenes: listScenes({
        actId: act ? checkId(act, "act") : undefined,
        archived: archived === null ? undefined : archived === "1" || archived === "true",
      }),
    });
  });
}
