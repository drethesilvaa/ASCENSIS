import { z } from 'zod';

const scale = z.number().int().min(1).max(5);
export const checkInSchema = z.object({
  energy: scale,
  sleep: scale,
  soreness: scale,
  stress: scale,
  adherence: scale.optional(),
  bodyweightKg: z.number().min(20).max(400).nullable().optional(),
  win: z.string().trim().max(280).nullable().optional(),
  struggle: z.string().trim().max(280).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
}).strict();

export const commentSchema = z.object({ body: z.string().trim().min(1).max(1000) }).strict();

export type CheckInInput = z.infer<typeof checkInSchema>;
