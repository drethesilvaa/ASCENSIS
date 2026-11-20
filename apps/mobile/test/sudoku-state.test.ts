import { checkSudokuMoves, generateSudokuForLevel } from '@ascensis/engine';
import { describe, expect, it } from 'vitest';
import { applyHint, enter, hintCell, hintsLeft, newSudokuState, notesOf, toggleNote, undo } from '../src/lib/sudokuState';

const p = generateSudokuForLevel('easy', 5);
const empties = [...p.puzzle].flatMap((c, i) => (c === '0' ? [i] : []));

describe('sudoku play state', () => {
  it('ignores given cells and logs every board change with its time', () => {
    const s0 = newSudokuState(p.puzzle, p.solution);
    const given = [...p.puzzle].findIndex((c) => c !== '0');
    expect(enter(s0, given, 1, 10)).toBe(s0);
    const s1 = enter(s0, empties[0]!, 5, 1000);
    expect(s1.board[empties[0]!]).toBe('5');
    expect(s1.moves).toEqual([[empties[0], 5, 1000]]);
  });

  it('keeps notes per cell and clears a placed digit from the notes of cells it sees', () => {
    const a = empties[0]!;
    let s = newSudokuState(p.puzzle, p.solution);
    s = toggleNote(s, a, 3);
    s = toggleNote(s, a, 7);
    expect(notesOf(s.notes[a]!)).toEqual([3, 7]);
    s = toggleNote(s, a, 3);
    expect(notesOf(s.notes[a]!)).toEqual([7]);
    const peer = empties.find((j) => j !== a && (Math.floor(j / 9) === Math.floor(a / 9) || j % 9 === a % 9))!;
    s = toggleNote(s, peer, 7);
    s = enter(s, a, 7, 2000);
    expect(s.notes[a]).toBe(0);
    expect(notesOf(s.notes[peer]!)).toEqual([]);
    // Undo brings both cells back.
    s = undo(s, 2500);
    expect(s.board[a]).toBe('0');
    expect(notesOf(s.notes[a]!)).toEqual([7]);
    expect(notesOf(s.notes[peer]!)).toEqual([7]);
    expect(s.moves.at(-1)).toEqual([a, 0, 2500]);
  });

  it('builds a move log the server accepts, including undos and hints', () => {
    let s = newSudokuState(p.puzzle, p.solution);
    let t = 0;
    const wrong = (Number(p.solution[empties[0]!]) % 9) + 1;
    s = enter(s, empties[0]!, wrong, (t += 3000));
    // A hint fixes the wrong cell first.
    expect(hintCell(s, null)).toBe(empties[0]);
    s = undo(s, (t += 1000));
    for (const [k, i] of empties.entries()) {
      if (k < 2) {
        s = applyHint(s, i, (t += 3000)).state;
        continue;
      }
      s = enter(s, i, Number(p.solution[i]), (t += 3000));
    }
    expect(s.board).toBe(p.solution);
    expect(hintsLeft(s)).toBe(1);
    expect(checkSudokuMoves(p.puzzle, s.board, s.moves)).toMatchObject({ ok: true, hints: 2 });
  });

  it('stops hinting when none are left', () => {
    let s = newSudokuState(p.puzzle, p.solution);
    for (let k = 0; k < 3; k++) s = applyHint(s, null, k * 1000).state;
    expect(hintsLeft(s)).toBe(0);
    expect(applyHint(s, null, 5000).cell).toBeNull();
  });
});
