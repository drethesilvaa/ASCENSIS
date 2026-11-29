import { describe, expect, it } from 'vitest';
import { offsetIn } from './timezones.js';

describe('offsetIn', () => {
  it('follows daylight-saving time', () => {
    expect(offsetIn('Europe/Lisbon', new Date('2026-01-15T12:00:00Z'))).toBe(0);
    expect(offsetIn('Europe/Lisbon', new Date('2026-07-15T12:00:00Z'))).toBe(60);
    expect(offsetIn('America/New_York', new Date('2026-01-15T12:00:00Z'))).toBe(-300);
    expect(offsetIn('America/New_York', new Date('2026-07-15T12:00:00Z'))).toBe(-240);
  });

  it('handles half-hour zones and the date line', () => {
    expect(offsetIn('Asia/Kolkata', new Date('2026-03-01T00:00:00Z'))).toBe(330);
    expect(offsetIn('Pacific/Kiritimati', new Date('2026-03-01T00:00:00Z'))).toBe(840);
  });

  it('changes at the switch instant, not a day later', () => {
    // EU summer time ends 2026-10-25 at 01:00 UTC.
    expect(offsetIn('Europe/Lisbon', new Date('2026-10-25T00:59:00Z'))).toBe(60);
    expect(offsetIn('Europe/Lisbon', new Date('2026-10-25T01:00:00Z'))).toBe(0);
  });

  it('returns null for a zone it does not know', () => {
    expect(offsetIn('Mars/Olympus_Mons', new Date())).toBeNull();
  });
});
