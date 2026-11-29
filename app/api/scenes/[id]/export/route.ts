import { checkId, handle, notFound } from "@/lib/api";
import { safeTimeZone, sceneMarkdown } from "@/lib/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Download one scene as Markdown: each line with its time, speaker, English and the other
 * language. `?tz=` is the phone's time zone (e.g. Asia/Ho_Chi_Minh) for the times; UTC otherwise.
 */
export function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = checkId((await ctx.params).id);
    const tz = safeTimeZone(new URL(req.url).searchParams.get("tz"));
    const file = sceneMarkdown(id, tz);
    if (!file) return notFound("scene");
    return new Response(file.text, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.name}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "no-store",
      },
    });
  });
}
