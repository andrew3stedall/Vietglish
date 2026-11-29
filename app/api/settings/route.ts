import { getSettings, updateSettings } from "@/lib/db";
import { body, handle, parseSettings } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** App-wide preferences: voiceId, readEnglish, handsFree. `stored` lists the ones ever set. */
export function GET() {
  return handle(() => Response.json({ settings: getSettings() }));
}

export function PATCH(req: Request) {
  return handle(async () => Response.json({ settings: updateSettings(parseSettings(await body(req))) }));
}
