/**
 * Prepares a training-history CSV (FitNotes, Hevy, Strong) for POST /imports/csv.
 *
 * The API takes at most 1 MB of JSON per request and imports each request in
 * one transaction, so a long history is sent in parts. The server groups rows
 * into workouts by day (and workout id), and treats a workout it has already
 * stored as a duplicate. A day split across two parts would therefore lose the
 * second half, so every row of one day always goes in the same part.
 */

export type ImportSource = 'fitnotes' | 'hevy' | 'strong';

export interface CsvPart {
  csv: string;
  /** Original file line number (1 = header) of each data row in this part, in order. */
  lines: number[];
}

export interface PreparedCsv {
  /** Data rows, not counting the header. */
  rows: number;
  parts: CsvPart[];
}

/** Characters per part. JSON escaping and the request wrapper stay well under the API's 1 MB limit. */
export const PART_LIMIT = 600_000;

/** Same header names the server reads the date from (imports.controller.ts). */
const DATE_HEADERS = ['date', 'datetime', 'start_time', 'start_date', 'workout_date'];
const normalizeHeader = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');

interface Record_ {
  /** Raw text of the record, exactly as in the file (may contain quoted newlines). */
  raw: string;
  fields: string[];
  /** File line the record starts on. */
  line: number;
}

/** Splits CSV text into records, honouring quotes. Blank lines are dropped, as the server does. */
export function readRecords(input: string): Record_[] {
  const text = input.replace(/^﻿/, '');
  const records: Record_[] = [];
  let fields: string[] = [];
  let cell = '';
  let quoted = false;
  let start = 0;
  let line = 1;
  let startLine = 1;
  const end = (at: number) => {
    fields.push(cell);
    if (fields.some((f) => f.trim())) records.push({ raw: text.slice(start, at), fields, line: startLine });
    fields = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (char === ',' && !quoted) {
      fields.push(cell);
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      const at = i;
      if (char === '\r' && text[i + 1] === '\n') i++;
      end(at);
      line++;
      start = i + 1;
      startLine = line;
    } else {
      if (char === '\n') line++;
      cell += char;
    }
  }
  if (cell || fields.length) end(text.length);
  return records;
}

/** "2026-11-10 14:05:00" / "10/11/2026" / "2026-11-10T14:05Z" → the day part, for grouping. */
const dayOf = (value: string) => value.trim().split(/[T\s]/)[0] ?? '';

export class CsvImportError extends Error {}

export function prepareCsv(input: string, limit = PART_LIMIT): PreparedCsv {
  const records = readRecords(input);
  const header = records.shift();
  if (!header) throw new CsvImportError('This file is empty.');
  const headers = header.fields.map(normalizeHeader);
  const dateIndex = DATE_HEADERS.map((h) => headers.indexOf(h)).find((i) => i >= 0);
  if (dateIndex === undefined) throw new CsvImportError('This file has no Date column. Export your workouts as a CSV from FitNotes, Hevy or Strong, and pick that file.');
  if (records.length === 0) throw new CsvImportError('This file has a header but no workouts.');

  // Every row of a day together, days in the order they first appear.
  const days = new Map<string, Record_[]>();
  for (const record of records) {
    const key = dayOf(record.fields[dateIndex] ?? '');
    const list = days.get(key);
    if (list) list.push(record);
    else days.set(key, [record]);
  }

  const parts: CsvPart[] = [];
  let rows: Record_[] = [];
  let size = header.raw.length;
  const flush = () => {
    if (rows.length === 0) return;
    parts.push({ csv: [header.raw, ...rows.map((r) => r.raw)].join('\n'), lines: rows.map((r) => r.line) });
    rows = [];
    size = header.raw.length;
  };
  for (const day of days.values()) {
    const daySize = day.reduce((s, r) => s + r.raw.length + 1, 0);
    if (rows.length > 0 && size + daySize > limit) flush();
    // A single day larger than a part is sent on its own; the server rejects it if it is really too big.
    rows.push(...day);
    size += daySize;
  }
  flush();
  return { rows: records.length, parts };
}

export interface ImportPartResult {
  received: number;
  imported: number;
  duplicates: number;
  rejected: number;
  errors: { line: number; message: string }[];
}

export interface ImportSummary extends ImportPartResult {
  /** Parts that failed outright (network, server), with the reason. */
  failedParts: { part: number; message: string }[];
}

/** Adds one part's result to the running total, translating its line numbers back to the original file. */
export function addPart(total: ImportSummary, part: CsvPart, result: ImportPartResult): ImportSummary {
  return {
    ...total,
    received: total.received + result.received,
    imported: total.imported + result.imported,
    duplicates: total.duplicates + result.duplicates,
    rejected: total.rejected + result.rejected,
    // Server lines count the header as line 1, so data row n is line n + 1.
    errors: [...total.errors, ...result.errors.map((e) => ({ ...e, line: part.lines[e.line - 2] ?? e.line }))],
  };
}

export const emptySummary = (): ImportSummary => ({ received: 0, imported: 0, duplicates: 0, rejected: 0, errors: [], failedParts: [] });
