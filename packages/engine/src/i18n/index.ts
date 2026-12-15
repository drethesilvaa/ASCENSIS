/**
 * Translation shared by the app and the API.
 *
 * English is the source language and the key: the dictionary maps the exact
 * English text to its European Portuguese (pt-PT) version. Text built at
 * runtime is matched against templates whose `{0}`, `{1}`… placeholders
 * capture the variable parts, and each captured part is translated in turn
 * (so "3 sessions · Running" becomes "3 sessões · Corrida").
 *
 * Anything not in the dictionary is returned unchanged, so a missing
 * translation shows English rather than breaking.
 */
import { PT } from './pt.js';
import { PT_CLUBS } from './pt-clubs.js';
import { PT_REPORTS } from './pt-reports.js';
import { PT_SHARE } from './pt-share.js';

export type Lang = 'en' | 'pt';
export const LANGS: readonly Lang[] = ['en', 'pt'];

/** Any language tag ("pt", "pt-PT", "pt_BR", "en-GB"…) to a supported language. English is the default. */
export function toLang(raw: string | null | undefined): Lang {
  return typeof raw === 'string' && /^\s*pt\b/i.test(raw.replace('_', '-')) ? 'pt' : 'en';
}

/** BCP 47 tag for dates and numbers. */
export const intlLocale = (lang: Lang): string => (lang === 'pt' ? 'pt-PT' : 'en-GB');

interface Template {
  re: RegExp;
  slots: string[];
  out: string;
  /** Longest literal piece: a cheap test before running the regex. */
  anchor: string;
  weight: number;
}

const PLACEHOLDER = /\{(\w+)\}/g;
const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
const squash = (s: string) => s.replace(/\s+/g, ' ');

const exact = new Map<string, string>();
const known = new Set<string>();
const templates: Template[] = [];

function load(dict: Record<string, string>) {
  for (const [en, pt] of Object.entries(dict)) {
    const key = squash(en).trim();
    known.add(key);
    if (!PLACEHOLDER.test(key)) {
      exact.set(key, pt);
      continue;
    }
    PLACEHOLDER.lastIndex = 0;
    const slots: string[] = [];
    const pieces = key.split(PLACEHOLDER);
    let source = '^';
    pieces.forEach((piece, i) => {
      if (i % 2 === 1) {
        slots.push(piece);
        source += '([\\s\\S]*?)';
      } else source += escape(piece);
    });
    const literals = pieces.filter((_, i) => i % 2 === 0);
    const anchor = literals.reduce((a, b) => (b.length > a.length ? b : a), '');
    const weight = literals.join('').replace(/[^A-Za-z]/g, '').length;
    // A template with no words of its own ("{0} · {1}") would match anything: composed labels are split instead.
    if (weight === 0) continue;
    templates.push({ re: new RegExp(`${source}$`), slots, out: pt, anchor, weight });
  }
  templates.sort((a, b) => b.weight - a.weight);
}
load(PT);
load(PT_CLUBS);
load(PT_REPORTS);
load(PT_SHARE);

/** Add or override entries (the app and the API keep a few of their own). */
export function extendDictionary(dict: Record<string, string>): void {
  load(dict);
}

const cache = new Map<string, string>();
const CACHE_MAX = 4000;
/** Between two sentences: after . ! or ?, before the next word. */
const SENTENCE = /(?<=[.!?]) (?=\S)/;
const NUMERIC = /^[\s\d.,:%+\-−–/×x]*$/;

function applyTemplate(t: Template, core: string, depth: number): string | undefined {
  const m = t.re.exec(core);
  if (!m) return undefined;
  const values: Record<string, string> = {};
  t.slots.forEach((slot, i) => {
    const v = m[i + 1] ?? '';
    values[slot] = NUMERIC.test(v) ? v : translateCore(v, depth + 1);
  });
  return t.out.replace(PLACEHOLDER, (whole, slot: string) => values[slot] ?? whole);
}

function lookup(core: string, depth: number): string | undefined {
  const hit = exact.get(core);
  if (hit !== undefined) return hit;
  if (depth > 5) return undefined;
  // A template that spells out most of a multi-sentence text is the whole entry, not a loose match:
  // "Each week … shared {0}. Add a friend to join in." must not be taken apart sentence by sentence.
  if (SENTENCE.test(core)) {
    for (const t of templates) {
      if (t.weight < core.length * 0.6 || !core.includes(t.anchor)) continue;
      const whole = applyTemplate(t, core, depth);
      if (whole !== undefined) return whole;
    }
  }
  // Several sentences built separately, each with its own entry: translate them one by one.
  // Tried before templates, so a template like "{0}: {1} of {2}." cannot swallow the sentences before it.
  const sentences = core.split(SENTENCE);
  if (sentences.length > 1) {
    const done = sentences.map((p) => translateCore(p, depth + 1));
    if (done.every((d, i) => d !== sentences[i])) return done.join(' ');
  }
  for (const t of templates) {
    if (t.anchor && !core.includes(t.anchor)) continue;
    const done = applyTemplate(t, core, depth);
    if (done !== undefined) return done;
  }
  // A trailing note in brackets: "Bodyweight (kg)", "Notes (optional)".
  const bracket = /^(.+?) \(([^()]+)\)$/.exec(core);
  if (bracket) {
    const head = translateCore(bracket[1]!, depth + 1);
    const note = translateCore(bracket[2]!, depth + 1);
    if (head !== bracket[1] || note !== bracket[2]) return `${head} (${note})`;
  }
  // Otherwise the sentences that do have an entry: "Rui's crew. Fresh start." → "Rui's crew. Novo começo."
  if (sentences.length > 1) {
    const done = sentences.map((p) => translateCore(p, depth + 1));
    if (done.some((d, i) => d !== sentences[i])) return done.join(' ');
  }
  // Composed labels: "Running · 5 km · Today" → translate each part.
  for (const sep of [' · ', ' — ', ': ', ', ']) {
    if (!core.includes(sep)) continue;
    const parts = core.split(sep);
    const done = parts.map((p) => translateCore(p, depth + 1));
    if (done.some((d, i) => d !== parts[i])) return done.join(sep);
  }
  return undefined;
}

function translateCore(text: string, depth: number): string {
  const lead = /^\s*/.exec(text)![0];
  const trail = /\s*$/.exec(text)![0];
  const core = squash(text.slice(lead.length, text.length - trail.length));
  if (!core || NUMERIC.test(core)) return text;
  const found = lookup(core, depth);
  return found === undefined ? text : lead + found + trail;
}

/** Translate English text into `lang`. Unknown text is returned as is. */
export function translate(lang: Lang, text: string): string {
  if (lang === 'en' || !text) return text;
  const cached = cache.get(text);
  if (cached !== undefined) return cached;
  const result = translateCore(text, 0);
  if (cache.size > CACHE_MAX) cache.clear();
  cache.set(text, result);
  return result;
}

/** Fill `{name}` placeholders. */
export function fillTemplate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(PLACEHOLDER, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/** True when the dictionary has an entry for this exact English text (used by the completeness test). */
export function hasTranslation(text: string): boolean {
  return known.has(squash(text).trim());
}
