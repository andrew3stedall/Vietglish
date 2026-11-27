import { forgetPerson, updatePerson } from "@/lib/voiceprints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { name?: string; notes?: string };
  const person = updatePerson(id, body);
  return person ? Response.json({ person }) : Response.json({ error: "not found" }, { status: 404 });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return forgetPerson(id) ? new Response(null, { status: 204 }) : Response.json({ error: "not found" }, { status: 404 });
}
