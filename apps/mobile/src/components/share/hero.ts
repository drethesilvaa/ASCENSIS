import type { ShareCardData } from './data';
import { hasRoundTally } from './logic';

/** The final number written with fewer of its digits filled in: `t` of the way up from zero, same separators. */
function countedTo(final: string, t: number): string {
  const digits = final.replace(/\D/g, '');
  if (t >= 1 || !digits || /[–-]/.test(final)) return final;
  const now = String(Math.round(Number(digits) * t)).padStart(digits.length, '0');
  let i = 0;
  return final.replace(/\d/g, () => now[i++]!).replace(/^0+(?=\d)/, '');
}

export type Hero = { value: string; unit: string; label: string; rest: ShareCardData['stats']; count?: (t: number) => string };

/** The number the card is about: rolls, distance or volume, else the time. */
export function heroOf(data: ShareCardData): Hero {
  // A competition is about the result: the match record leads, the time moves down.
  const comp = data.bjj?.competition;
  if (comp && comp.won + comp.lost > 0) return { value: `${comp.won}–${comp.lost}`, unit: '', label: 'Match record', rest: data.stats };
  // A WOD is about the clock and the rounds, not the kilos moved.
  // A fight session is counted in rounds, a ski day in vertical (only snow carries that label).
  const order = data.wod ? ['Time'] : hasRoundTally(data.typeKey) ? ['Rounds', 'Time'] : ['Total vertical', 'Distance', 'Volume', 'Rolls', 'Steps', 'Time', 'Sets'];
  const pick = order.map((l) => data.stats.find((s) => s.label === l)).find(Boolean) ?? data.stats[0];
  const others = data.stats.filter((s) => s !== pick);
  const rank = (s: { label: string }) => ['Rounds', 'Volume', 'Sets'].indexOf(s.label) + 1 || 9;
  const rest = data.wod ? [...others].sort((a, b) => rank(a) - rank(b)) : others;
  if (!pick) return { value: '', unit: '', label: '', rest };
  if (pick.label === 'Time' && data.durationSec && data.wod) {
    // A score is read to the second: "Fran 4:12", not "4 min".
    const sec = Math.round(data.durationSec);
    const two = (n: number) => String(n).padStart(2, '0');
    const score = (s: number) => (sec >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`);
    return { value: score(sec), unit: '', label: 'Time', rest, count: (t) => score(Math.round(sec * t)) };
  }
  if (pick.label === 'Time' && data.durationSec) {
    const m = Math.round(data.durationSec / 60);
    // Time counts in minutes, so 1:30 never passes through 0:99.
    const clock = (mins: number) => (m >= 60 ? `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}` : String(mins));
    return { value: clock(m), unit: m >= 60 ? 'h' : 'min', label: 'Time', rest, count: (t) => clock(Math.round(m * t)) };
  }
  // Digits may be grouped with a (narrow) no-break space in Portuguese: "12 345 steps" is one number.
  const match = /^(\d[\d.,:]*(?:[\s\u00a0\u202f]\d{3})*)\s*(.*)$/.exec(pick.value);
  return match
    ? { value: match[1]!, unit: match[2] ?? '', label: pick.label, rest, count: (t) => countedTo(match[1]!, t) }
    : { value: pick.value, unit: '', label: pick.label, rest };
}

/** Inter Black's rough advance per character, in ems: narrow for punctuation. */
const glyphWidth = (text: string) => [...text].reduce((w, c) => w + (/[.,:]/.test(c) ? 0.3 : /[–-]/.test(c) ? 0.55 : 0.66), 0);

/** The largest numeral size (up to `max`) that keeps the number and its unit on one line. */
export function fitHero(value: string, unit: string, max: number, room: number): number {
  const at = (size: number) => size * glyphWidth(value) + (unit ? size * 0.24 * unit.length * 0.62 + size * 0.06 : 0);
  return Math.min(max, max * (room / at(max)));
}

/**
 * A value in a narrow tile: its unit set small beside the number, and the size
 * (up to `max`) that keeps both inside `room`. Shrinking to fit is not left to
 * the text view, which cuts the value off instead on some platforms.
 */
export function fitStat(text: string, max: number, room: number): { value: string; unit: string; size: number } {
  const match = /^(\d[\d.,:]*)\s+(\D.*)$/.exec(text);
  const value = match ? match[1]! : text;
  const unit = match ? match[2]! : '';
  const ems = glyphWidth(value) + (unit ? 0.55 * glyphWidth(` ${unit}`) : 0);
  return { value, unit, size: Math.min(max, room / ems) };
}
