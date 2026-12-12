import { createTextStreamResponse, toTextStream } from "ai";
import { INVALID_URL_MESSAGE, readUrl, toErrorResponse } from "@/lib/api-errors";
import { parsePRUrl } from "@/lib/parse-pr-url";
import { loadContext, streamReview } from "@/lib/review";

export const maxDuration = 120;

/** Streams the review as partial JSON matching ReviewSchema (consumed by useObject). */
export async function POST(req: Request) {
  const url = await readUrl(req);
  const ref = url ? parsePRUrl(url) : null;
  if (!ref) return new Response(INVALID_URL_MESSAGE, { status: 400 });

  if (!process.env.ANTHROPIC_API_KEY) {
    return new Response("Server is missing ANTHROPIC_API_KEY.", { status: 500 });
  }

  try {
    const ctx = await loadContext(ref);
    const result = streamReview(ctx, req.signal);
    return createTextStreamResponse({ stream: toTextStream({ stream: result.stream }) });
  } catch (err) {
    const { message, status } = toErrorResponse(err);
    return new Response(message, { status });
  }
}
