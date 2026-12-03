import { z } from 'zod';

export const clientProfileSchema = z.object({
  status: z.enum(['active', 'paused', 'ended']).optional(),
  goals: z.string().trim().max(1000).optional(),
  privateNotes: z.string().max(5000).optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
  startedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
}).strict();

export type ClientProfileInput = z.infer<typeof clientProfileSchema>;
