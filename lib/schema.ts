import { z } from "zod";

export const CATEGORIES = [
  "bug",
  "security",
  "missing-tests",
  "performance",
  "style",
] as const;
export const SEVERITIES = ["critical", "high", "medium", "low"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Severity = (typeof SEVERITIES)[number];

export const FindingSchema = z.object({
  category: z
    .enum(CATEGORIES)
    .describe(
      "bug = incorrect behavior; security = exploitable weakness; missing-tests = changed logic with no test coverage in this PR; performance = measurable inefficiency; style = readability/maintainability problem that matters",
    ),
  severity: z.enum(SEVERITIES),
  file: z.string().describe("Path of the changed file, exactly as shown in the diff header"),
  line: z
    .number()
    .int()
    .nullable()
    .describe("New-file line number from the annotated diff, or null if the finding is file-level"),
  title: z.string().describe("One-line summary, under 80 characters"),
  explanation: z
    .string()
    .describe("Why this is a problem and what concretely goes wrong. 1-3 sentences."),
  suggestion: z
    .string()
    .nullable()
    .describe("A concrete fix (code or prose), or null"),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe("How sure you are this is a real problem, 0-1"),
});

export const ReviewSchema = z.object({
  summary: z
    .string()
    .describe("2-4 sentences: what the PR does and the overall assessment"),
  riskLevel: z.enum(["low", "medium", "high"]),
  findings: z.array(FindingSchema),
});

export type Finding = z.infer<typeof FindingSchema>;
export type Review = z.infer<typeof ReviewSchema>;
