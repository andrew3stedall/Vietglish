import { backupBytes } from "@/lib/db";
import { handle } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download a consistent copy of the whole history database (acts, scenes, lines, settings). */
export function GET() {
  return handle(async () => {
    const bytes = await backupBytes();
    const day = new Date().toISOString().slice(0, 10);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.sqlite3",
        "Content-Disposition": `attachment; filename="vietglish-${day}.db"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
