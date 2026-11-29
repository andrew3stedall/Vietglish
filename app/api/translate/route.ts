import Anthropic from "@anthropic-ai/sdk";
import { languageByCode } from "@/lib/languages";
import { buildUserMessage, systemPrompt, type ContextLine, type Direction, type TranslationResult } from "@/lib/prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const client = new Anthropic();
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
// Translation of one short utterance is easy; low effort keeps latency down.
const EFFORT = (process.env.ANTHROPIC_EFFORT || "low") as "low" | "medium" | "high";
// Server-side refusal fallbacks exist only on these model families; other models (e.g. Haiku) reject the parameter.
const FALLBACKS = /^claude-(opus-5|sonnet-5-5|fable-5|mythos-5)/.test(MODEL);
const RESULT_SCHEMA = {
  type: "object",
  properties: { translation: { type: "string" }, note: { type: "string" } },
  required: ["translation", "note"],
  additionalProperties: false,
};

/** Read the leading JSON string as it streams, stopping at an incomplete escape or the closing quote. */
function translationSoFar(json: string): string {
  const match = /^\s*\{\s*"translation"\s*:\s*"((?:[^"\\]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*)/.exec(json);
  if (!match) return "";
  const text = JSON.parse(`"${match[1]}"`) as string;
  return text.replace(/[\uD800-\uDBFF]$/, "");
}

type Body = {
  text?: string;
  direction?: Direction;
  /** ISO 639-1 code of the other language (the act's), e.g. "vi". */
  lang?: string;
  context?: ContextLine[];
  notes?: string;
  /** The speaker hasn't finished; translate the fragment without completing it. */
  partial?: boolean;
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const text = body.text?.trim();
  const direction = body.direction;
  if (!text || (direction !== "to-en" && direction !== "from-en")) {
    return Response.json({ error: "text and direction are required" }, { status: 400 });
  }
  const lang = languageByCode(body.lang);
  if (!lang) {
    return Response.json({ error: `Unknown language "${body.lang ?? ""}".` }, { status: 400 });
  }
  const context = Array.isArray(body.context) ? body.context.slice(-8) : [];
  const withNotes = req.headers.get("accept")?.includes("application/x-ndjson");

  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 2048,
    output_config: { effort: EFFORT, format: { type: "json_schema", schema: RESULT_SCHEMA } },
    // If a safety classifier declines, the API retries on a fallback model in the same call.
    ...(FALLBACKS
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
    system: systemPrompt(lang),
    messages: [
      {
        role: "user",
        content: buildUserMessage(lang, text, direction, context, body.notes ?? "", body.partial === true),
      },
    ],
  });

  // Drafts are superseded often; stop generating (and billing) as soon as the browser gives up on one.
  req.signal.addEventListener("abort", () => stream.abort());

  const events = stream[Symbol.asyncIterator]();

  // Pull the first event before responding so auth / rate-limit errors become a proper HTTP error.
  let first: IteratorResult<unknown>;
  try {
    first = await events.next();
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return errorResponse(err);
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        let json = "";
        let shown = "";
        const send = (result: TranslationResult) => {
          if (withNotes) controller.enqueue(encoder.encode(`${JSON.stringify(result)}\n`));
          else if (result.translation.length > shown.length) controller.enqueue(encoder.encode(result.translation.slice(shown.length)));
          shown = result.translation;
        };
        let result = first;
        while (!result.done) {
          const event = result.value as Anthropic.Beta.BetaRawMessageStreamEvent;
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            json += event.delta.text;
            const translation = translationSoFar(json);
            if (translation !== shown) send({ translation });
          }
          result = await events.next();
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          console.warn("translation refused", final.stop_details);
          send({ translation: shown.trim(), note: "The interpreter could not translate this line." });
        } else {
          const output = JSON.parse(json) as { translation: string; note: string };
          send({ translation: output.translation.trim(), note: output.note.trim() || undefined });
        }
        controller.close();
      } catch (err) {
        if (req.signal.aborted) return;
        console.error("translate stream error", err);
        controller.error(err);
      }
    },
    cancel() {
      stream.abort();
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": `${withNotes ? "application/x-ndjson" : "text/plain"}; charset=utf-8`,
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

function errorResponse(err: unknown) {
  console.error("translate error", err);
  if (err instanceof Anthropic.AuthenticationError) {
    return Response.json({ error: "Anthropic API key is missing or invalid (ANTHROPIC_API_KEY)." }, { status: 401 });
  }
  if (err instanceof Anthropic.RateLimitError) {
    return Response.json({ error: "Anthropic rate limit hit, try again in a moment." }, { status: 429 });
  }
  if (err instanceof Anthropic.APIError) {
    return Response.json({ error: `Anthropic API error ${err.status}: ${err.message}` }, { status: 502 });
  }
  if (err instanceof Anthropic.AnthropicError && /authentication/i.test(err.message)) {
    return Response.json({ error: "ANTHROPIC_API_KEY is not set. Add it to .env.local and restart." }, { status: 500 });
  }
  return Response.json({ error: "Could not reach the Anthropic API." }, { status: 502 });
}
