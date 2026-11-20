import { describe, expect, it } from 'vitest';
import { addPart, CsvImportError, emptySummary, prepareCsv, readRecords } from '../src/lib/csvImport';

const header = 'Date,Exercise,Weight,Reps,Notes';
const row = (date: string, exercise: string, note = '') => `${date},${exercise},80,5,${note}`;

describe('CSV history import preparation', () => {
  it('keeps a small file in one part, without the BOM', () => {
    const prepared = prepareCsv(`﻿${header}\n${row('2026-11-10', 'Back Squat')}\n${row('2026-11-10', 'Bench Press')}\n`);
    expect(prepared.rows).toBe(2);
    expect(prepared.parts).toHaveLength(1);
    expect(prepared.parts[0]!.csv.startsWith('Date,')).toBe(true);
    expect(prepared.parts[0]!.lines).toEqual([2, 3]);
  });

  it('honours quoted commas and newlines', () => {
    const records = readRecords(`${header}\r\n${row('2026-11-10', 'Squat', '"heavy, then\nlight"')}\r\n${row('2026-11-11', 'Deadlift')}`);
    expect(records).toHaveLength(3);
    expect(records[1]!.fields[4]).toBe('heavy, then\nlight');
    expect(records[2]!.line).toBe(4);
  });

  it('splits a long file into parts and never splits a day', () => {
    const lines = [header];
    for (let d = 1; d <= 28; d++) for (let s = 0; s < 40; s++) lines.push(row(`2026-02-${String(d).padStart(2, '0')} 10:00:00`, 'Back Squat'));
    const prepared = prepareCsv(lines.join('\n'), 5_000);
    expect(prepared.parts.length).toBeGreaterThan(1);
    const daysPerPart = prepared.parts.map((p) => new Set(p.csv.split('\n').slice(1).map((l) => l.slice(0, 10))));
    // Each day appears in exactly one part.
    const seen = new Map<string, number>();
    daysPerPart.forEach((days) => days.forEach((d) => seen.set(d, (seen.get(d) ?? 0) + 1)));
    expect([...seen.values()].every((n) => n === 1)).toBe(true);
    expect(prepared.parts.reduce((n, p) => n + p.lines.length, 0)).toBe(28 * 40);
    for (const part of prepared.parts) expect(part.csv.startsWith(header)).toBe(true);
  });

  it('keeps the rows of one day together even when the file is not sorted', () => {
    const csv = [header, row('2026-11-10', 'Squat'), row('2026-11-11', 'Bench Press'), row('2026-11-10', 'Deadlift')].join('\n');
    const prepared = prepareCsv(csv, 60);
    const withDeadlift = prepared.parts.find((p) => p.csv.includes('Deadlift'))!;
    expect(withDeadlift.csv).toContain('Squat');
    expect(withDeadlift.lines).toEqual([2, 4]);
  });

  it('refuses files without a date column or without rows', () => {
    expect(() => prepareCsv('Exercise,Reps\nSquat,5')).toThrow(CsvImportError);
    expect(() => prepareCsv(header)).toThrow(CsvImportError);
    expect(() => prepareCsv('')).toThrow(CsvImportError);
  });

  it('adds part results and maps server line numbers back to the file', () => {
    const part = { csv: '', lines: [7, 9, 12] };
    const total = addPart(emptySummary(), part, { received: 3, imported: 1, duplicates: 0, rejected: 1, errors: [{ line: 3, message: 'Unsupported exercise' }] });
    expect(total).toMatchObject({ received: 3, imported: 1, rejected: 1 });
    expect(total.errors[0]!.line).toBe(9);
  });
});
