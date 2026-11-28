import { forgetMe, myVoice } from "@/lib/voiceprints";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// How much of your own voice is saved (learned from talk-button sentences).
export async function GET() {
  return Response.json({ myVoice: myVoice() });
}

export async function DELETE() {
  forgetMe();
  return Response.json({ myVoice: myVoice() });
}
