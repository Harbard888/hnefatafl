// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, MoveRecord } from './api';
import { useMoveAnimation } from './useMoveAnimation';

const initial: Board = [
  ['attacker', null, 'defender', 'attacker'],
  [null, null, null, null],
  [null, 'king', null, null],
  [null, null, null, null],
];
const capture: MoveRecord = {
  side: 'attacker', from: { row: 0, col: 0 }, to: { row: 0, col: 1 }, captured: [{ row: 0, col: 2 }],
};
const kingMove: MoveRecord = {
  side: 'defender', from: { row: 2, col: 1 }, to: { row: 2, col: 3 }, captured: [],
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('move animation', () => {
  it('shows captured pieces and partners, then plays the king move after the capture', () => {
    const { result } = renderHook(() => useMoveAnimation());
    act(() => result.current.animate(initial, [capture, kingMove]));
    expect(result.current.animation?.board[0]).toEqual([null, 'attacker', 'defender', 'attacker']);
    expect(result.current.animation?.partners).toEqual(new Set(['0,1', '0,3']));
    expect(result.current.animation?.phase).toBe('move');

    act(() => vi.advanceTimersByTime(700));
    expect(result.current.animation?.phase).toBe('capture');
    expect(result.current.animation?.board[0][2]).toBe('defender');

    act(() => vi.advanceTimersByTime(1100));
    expect(result.current.animation?.movingPiece).toBe('king');
    expect(result.current.animation?.board[0][2]).toBeNull();
    expect(result.current.animation?.board[2][3]).toBe('king');
    act(() => vi.advanceTimersByTime(999));
    expect(result.current.animation).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.animation).toBeNull();
  });

  it('highlights a captured king without removing it and cancels queued moves on reset', () => {
    const board: Board = [
      [null, 'attacker', null],
      ['attacker', 'king', null],
      [null, 'attacker', 'attacker'],
    ];
    const move: MoveRecord = { side: 'attacker', from: { row: 2, col: 2 }, to: { row: 1, col: 2 } };
    const { result } = renderHook(() => useMoveAnimation());
    act(() => result.current.animate(board, [move], true));
    expect(result.current.animation?.capturedKing).toEqual({ row: 1, col: 1 });
    expect(result.current.animation?.partners.size).toBe(4);
    act(() => vi.advanceTimersByTime(700));
    expect(result.current.animation?.phase).toBe('capture');
    expect(result.current.animation?.board[1][1]).toBe('king');
    act(() => result.current.reset());
    act(() => vi.runAllTimers());
    expect(result.current.animation).toBeNull();
  });

  it('skips animation when reduced motion is requested', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { result } = renderHook(() => useMoveAnimation());
    act(() => result.current.animate(initial, [capture]));
    expect(result.current.animation).toBeNull();
  });
});
