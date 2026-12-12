import { anthropic } from "@ai-sdk/anthropic";
import { generateText, Output, streamText } from "ai";
import { prepareDiff, type PreparedDiff } from "./diff";
import { fetchPR, type PRData } from "./github";
import type { PRRef } from "./parse-pr-url";
import { buildUserPrompt, SYSTEM_PROMPT } from "./prompt";
import { ReviewSchema, type Review } from "./schema";

export const MODEL_ID = process.env.REVIEW_MODEL ?? "claude-sonnet-5-5";

export interface ReviewContext {
  pr: PRData;
  diff: PreparedDiff;
}

export class EmptyDiffError extends Error {
  status = 422;
  constructor() {
    super("Nothing to review: every changed file is a lockfile, generated, binary or deleted.");
  }
}

export function contextFromPR(pr: PRData): ReviewContext {
  const diff = prepareDiff(pr.files);
  if (!diff.reviewed.length) throw new EmptyDiffError();
  return { pr, diff };
}

export async function loadContext(ref: PRRef): Promise<ReviewContext> {
  return contextFromPR(await fetchPR(ref));
}

function callOptions({ pr, diff }: ReviewContext) {
  return {
    model: anthropic(MODEL_ID),
    system: SYSTEM_PROMPT,
    prompt: buildUserPrompt(pr.meta, diff),
    output: Output.object({ schema: ReviewSchema }),
    temperature: 0,
    maxOutputTokens: 8000,
  };
}

/** Streaming review for the UI. */
export function streamReview(ctx: ReviewContext, abortSignal?: AbortSignal) {
  return streamText({
    ...callOptions(ctx),
    abortSignal,
    onError({ error }) {
      console.error("[review] stream error", error);
    },
  });
}

/** One-shot review for evals and scripts. */
export async function generateReview(ctx: ReviewContext): Promise<Review> {
  const { output } = await generateText(callOptions(ctx));
  return output;
}
