/**
 * Math sprint: timed arithmetic.
 *
 * Questions come from a seed, so the device and the server produce the same
 * list and the server can mark the answers itself. Answers are given in
 * order: a wrong answer moves on to the next question.
 */
import { getMathLevel, MATH_SPRINT, MOVE_RULES, type MathLevelDef } from '../config/games.js';
import { seededRandom } from '../util/random.js';

export interface MathQuestion {
  a: number;
  b: number;
  op: '+' | '-' | '×' | '÷';
  answer: number;
  /** e.g. "12 × 7". */
  text: string;
}

/** Questions generated for one sprint: more than anyone can answer in the time. */
export const MATH_QUESTIONS = 150;

const between = (random: () => number, lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));

function question(level: MathLevelDef, random: () => number): MathQuestion {
  const op = level.ops[Math.floor(random() * level.ops.length)]!;
  let a: number;
  let b: number;
  let answer: number;
  switch (op) {
    case '+':
      a = between(random, 1, level.addMax);
      b = between(random, 1, level.addMax);
      answer = a + b;
      break;
    case '-':
      // Never negative.
      a = between(random, 2, level.addMax);
      b = between(random, 1, a);
      answer = a - b;
      break;
    case '×':
      a = between(random, 2, level.mulMax);
      b = between(random, 2, level.mulMax2);
      if (random() < 0.5) [a, b] = [b, a];
      answer = a * b;
      break;
    case '÷':
      // Always exact: the dividend is built from the answer.
      b = between(random, 2, level.mulMax);
      answer = between(random, 2, level.mulMax2);
      a = b * answer;
      break;
  }
  return { a, b, op, answer, text: `${a} ${op === '-' ? '−' : op} ${b}` };
}

export function generateMathSprint(levelKey: string, seed: number): MathQuestion[] {
  const level = getMathLevel(levelKey);
  if (!level) throw new Error(`Unknown math level: ${levelKey}`);
  const random = seededRandom(seed);
  const out: MathQuestion[] = [];
  let prev = '';
  while (out.length < MATH_QUESTIONS) {
    const q = question(level, random);
    if (q.text === prev) continue; // no question twice in a row
    prev = q.text;
    out.push(q);
  }
  return out;
}

/** One answer: [value typed, milliseconds since the start]. */
export type MathAnswer = readonly [value: number, t: number];

export type MathSprintCheck =
  | { ok: true; correct: number; wrong: number; passed: boolean; durationSeconds: number }
  | { ok: false; reason: 'malformed' | 'too_long' | 'too_fast' };

/** Mark a sprint's answers against the questions from its seed. `passed` decides whether it earns points and XP. */
export function scoreMathSprint(levelKey: string, seed: number, answers: readonly MathAnswer[]): MathSprintCheck {
  const level = getMathLevel(levelKey);
  if (!level || answers.length === 0 || answers.length > MATH_QUESTIONS) return { ok: false, reason: 'malformed' };
  const questions = generateMathSprint(levelKey, seed);
  let last = 0;
  let instant = 0;
  let correct = 0;
  for (const [i, [value, t]] of answers.entries()) {
    if (!Number.isInteger(value) || !Number.isInteger(t) || t < last) return { ok: false, reason: 'malformed' };
    if (t - last < MOVE_RULES.instantMs) instant++;
    last = t;
    if (value === questions[i]!.answer) correct++;
  }
  if (last > MATH_SPRINT.seconds * 1000 + MOVE_RULES.sprintGraceMs) return { ok: false, reason: 'too_long' };
  if (instant > answers.length * MOVE_RULES.maxInstantShare || last < answers.length * MOVE_RULES.minMsPerAnswer) return { ok: false, reason: 'too_fast' };
  const wrong = answers.length - correct;
  const passed = correct >= level.pass && correct / answers.length >= MATH_SPRINT.minAccuracy;
  return { ok: true, correct, wrong, passed, durationSeconds: MATH_SPRINT.seconds };
}
