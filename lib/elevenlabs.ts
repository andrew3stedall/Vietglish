export const ELEVEN_BASE = "https://api.elevenlabs.io";

export function elevenKey(): string | null {
  return process.env.ELEVENLABS_API_KEY?.trim() || null;
}

export function missingKeyResponse() {
  return Response.json(
    { error: "ELEVENLABS_API_KEY is not set. Add it to .env.local and restart." },
    { status: 500 },
  );
}
