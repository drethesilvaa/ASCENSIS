import { z } from 'zod';

const targets = z.object({ kcal: z.number().int().min(0).max(20000).optional(), proteinG: z.number().min(0).max(1000).optional(), carbsG: z.number().min(0).max(2000).optional(), fatG: z.number().min(0).max(1000).optional(), waterL: z.number().min(0).max(20).optional() }).strict();
const meal = z.object({ dayType: z.enum(['training', 'rest', 'any']).default('any'), order: z.number().int().min(0).max(20), name: z.string().trim().min(1).max(80), description: z.string().trim().min(1).max(1000), time: z.string().trim().max(20).nullable().optional(), alternatives: z.array(z.string().trim().min(1).max(300)).max(3).default([]) }).strict();
export const mealPlanSchema = z.object({ name: z.string().trim().min(1).max(100), note: z.string().trim().max(1000).nullable().optional(), targets: z.object({ training: targets.optional(), rest: targets.optional() }).strict().default({}), meals: z.array(meal).max(24) }).strict();
export const sendMealPlanSchema = z.object({ athleteIds: z.array(z.uuid()).min(1).max(30), plan: mealPlanSchema }).strict();
export type MealPlanInput = z.infer<typeof mealPlanSchema>;
