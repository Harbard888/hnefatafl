import { useCallback, useEffect, useRef, useState } from 'react';
import type { Board, MoveRecord, Pos } from './api';
import { key } from './moves';

interface Frame {
  board: Board;
  move: MoveRecord;
  movingPiece: NonNullable<Board[number][number]>;
  partners: Set<string>;
  capturedKing: Pos | null;
}

interface Animation extends Frame {
  phase: 'move' | 'capture';
}

function framesFor(board: Board, moves: MoveRecord[], kingCaptured: boolean): Frame[] {
  let current = board.map((row) => [...row]);
  return moves.flatMap((move, index) => {
    const piece = current[move.from.row][move.from.col];
    if (!piece) return [];
    const next = current.map((row) => [...row]);
    next[move.from.row][move.from.col] = null;
    next[move.to.row][move.to.col] = piece;
    const partners = new Set<string>();
    for (const pos of move.captured ?? []) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const row = pos.row + dr;
        const col = pos.col + dc;
        const neighbor = next[row]?.[col];
        if (neighbor && (neighbor === move.side || (neighbor === 'king' && move.side === 'defender'))) {
          partners.add(key({ row, col }));
        }
      }
    }
    let capturedKing: Pos | null = null;
    if (kingCaptured && index === moves.length - 1) {
      for (let row = 0; row < next.length; row++) {
        for (let col = 0; col < next[row].length; col++) {
          if (next[row][col] !== 'king') continue;
          capturedKing = { row, col };
          for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            if (next[row + dr]?.[col + dc] === 'attacker') partners.add(key({ row: row + dr, col: col + dc }));
          }
        }
      }
    }
    const frame = { board: next, move, movingPiece: piece, partners, capturedKing };
    current = next.map((row) => [...row]);
    for (const pos of move.captured ?? []) current[pos.row][pos.col] = null;
    return [frame];
  });
}

export function useMoveAnimation() {
  const [animation, setAnimation] = useState<Animation | null>(null);
  const queue = useRef<Frame[]>([]);
  const timer = useRef<number | null>(null);

  const reset = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    queue.current = [];
    setAnimation(null);
  }, []);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const playNext = useCallback(function playNext() {
    const frame = queue.current.shift();
    if (!frame) {
      timer.current = null;
      setAnimation(null);
      return;
    }
    setAnimation({ ...frame, phase: 'move' });
    timer.current = window.setTimeout(() => {
      if (frame.move.captured?.length || frame.capturedKing) {
        setAnimation({ ...frame, phase: 'capture' });
        timer.current = window.setTimeout(playNext, 1100);
      } else {
        playNext();
      }
    }, frame.movingPiece === 'king' ? 1000 : 700);
  }, []);

  const animate = useCallback((board: Board, moves: MoveRecord[], kingCaptured = false) => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    queue.current.push(...framesFor(board, moves, kingCaptured));
    if (timer.current === null) playNext();
  }, [playNext]);

  return { animation, animate, reset };
}

export function isCaptured(animation: Animation | null, pos: Pos): boolean {
  return animation?.move.captured?.some((captured) => key(captured) === key(pos)) ?? false;
}
