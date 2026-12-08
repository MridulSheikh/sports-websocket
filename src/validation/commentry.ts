import { z } from "zod";

export const listCommentryQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).optional(),
});

export const createCommentrySchema = z.object({
  minutes: z.number().int().nonnegative(),
  sequence: z.number().int().nonnegative(),
  period: z.string(),
  eventType: z.string(),
  actor: z.string().optional(),
  team: z.string().optional(),
  message: z.string(),
  metadata: z.record(z.string(), z.any()).optional(),
  tags: z.array(z.string()).default([]),
});

export const createCommentarySchema = createCommentrySchema;