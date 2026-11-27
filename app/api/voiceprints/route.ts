import { listPeople, remember } from "@/lib/voiceprints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ people: listPeople() });
}

// Save the voice heard from `key` as a person (or add it to person `id`).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { key?: string; name?: string; notes?: string; id?: string };
  const name = body.name?.trim() ?? "";
  if (!body.key || (!name && !body.id)) {
    return Response.json({ error: "key and name are required" }, { status: 400 });
  }
  try {
    const person = remember(body.key, name, body.notes?.trim() ?? "", body.id);
    return Response.json({ person });
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    return Response.json({ error: (err as Error).message }, { status });
  }
}
