import { createAct, listActs } from "@/lib/db";
import { body, handle, parseNewAct } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every act, archived ones included, oldest first. */
export function GET() {
  return handle(() => Response.json({ acts: listActs() }));
}

/** Create an act. The browser may send its own `id` (a UUID) so it can show the act straight away. */
export function POST(req: Request) {
  return handle(async () => Response.json({ act: createAct(parseNewAct(await body(req))) }, { status: 201 }));
}
