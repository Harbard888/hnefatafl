import { useEffect, useState, type CSSProperties } from 'react';
import {
  ApiError,
  createGame,
  playMove,
  DIFFICULTIES,
  type Difficulty,
  type Variant,
  VARIANTS,
  type GameMode,
  type GameView,
  type MoveRecord,
  type Pos,
  type Side,
} from './api';
import { describeMove, highlightsFor, movesOf, specialSquares } from './moves';
import { MusicPlayer } from './MusicPlayer';
import { DIFFICULTY_KEYS, VARIANT_KEYS, detectLang, translator, type Lang, type MessageKey } from './i18n';
import OnlineGame from './OnlineGame';
import { loadSession } from './onlineHelpers';
import { isCaptured, useMoveAnimation } from './useMoveAnimation';
import './App.css';


const SYMBOLS: Record<string, string> = {
  attacker: '⚫',
  defender: '⚪',
  king: '👑',
};

function sameCell(a: Pos, b: Pos): boolean {
  return a.row === b.row && a.col === b.col;
}

function ownsPiece(square: string | null, side: Side): boolean {
  if (side === 'attacker') return square === 'attacker';
  return square === 'defender' || square === 'king';
}

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang);
  const [game, setGame] = useState<GameView | null>(null);
  const [uiMode, setUiMode] = useState<GameMode | 'online'>(() =>
    new URLSearchParams(window.location.search).has('join') || loadSession(window.localStorage) ? 'online' : 'two-player',
  );
  const online = uiMode === 'online';
  const mode: GameMode = online ? 'two-player' : uiMode;
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [variant, setVariant] = useState<Variant>('copenhagen');
  const [selected, setSelected] = useState<Pos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [batch, setBatch] = useState<MoveRecord[]>([]);
  const { animation, animate, reset } = useMoveAnimation();

  const t = translator(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = translator(lang)('title');
  }, [lang]);

  function errorMessage(e: unknown): string {
    if (e instanceof ApiError && e.status === 400) return t('moveRejected');
    if (e instanceof ApiError) return e.message;
    return t('connectionError');
  }

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setGame(await createGame({ mode, computerSide: 'defender', difficulty, variant }));
      reset();
      setSelected(null);
      setMoves([]);
      setBatch([]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // The backend has no undo endpoint, so replay all but the last move in a fresh game.
  async function undo() {
    if (!game || game.mode !== 'two-player' || moves.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const remaining = moves.slice(0, -1);
      let view = await createGame({ mode: 'two-player', variant: game.variant ?? 'copenhagen' });
      for (const m of remaining) view = await playMove(view.id, m.from, m.to);
      setGame(view);
      reset();
      setMoves(remaining);
      setBatch(remaining.slice(-1));
      setSelected(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleClick(pos: Pos) {
    if (!game || game.status.kind !== 'ongoing' || busy || animation) return;
    const square = game.board[pos.row][pos.col];

    if (selected === null) {
      if (ownsPiece(square, game.turn)) setSelected(pos);
      return;
    }
    if (sameCell(selected, pos)) {
      setSelected(null);
      return;
    }
    if (ownsPiece(square, game.turn)) {
      setSelected(pos);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const next = await playMove(game.id, selected, pos);
      const added = movesOf(next);
      animate(game.board, added, next.status.kind === 'won' && next.status.reason === 'king-captured');
      setGame(next);
      setMoves([...moves, ...added]);
      setBatch(added);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSelected(null);
      setBusy(false);
    }
  }

  function statusText(view: GameView): string {
    if (view.status.kind === 'won') {
      const reasonKey = `reason_${view.status.reason.replace(/-/g, '_')}` as MessageKey;
      return t('winner', { side: t(view.status.winner), reason: t(reasonKey) });
    }
    return t('turn', { side: t(view.turn) });
  }

  const targets = new Set(
    game && selected
      ? game.legalMoves
          .filter((m) => sameCell(m.from, selected))
          .map((m) => `${m.to.row},${m.to.col}`)
      : [],
  );

  const highlights = highlightsFor(animation ? [animation.move] : batch);
  const special = specialSquares(game?.board.length ?? 11, game?.variant);
  const canUndo = game?.mode === 'two-player';

  return (
    <main className="app">
      <header className="header">
        <h1>{t('title')}</h1>
        <label>
          {t('language')}{' '}
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            <option value="de">Deutsch</option>
            <option value="en">English</option>
          </select>
        </label>
      </header>

      <MusicPlayer t={t} />

      <section className="controls">
        <label>
          {t('mode')}{' '}
          <select value={uiMode} onChange={(e) => setUiMode(e.target.value as GameMode | 'online')}>
            <option value="two-player">{t('modeTwoPlayer')}</option>
            <option value="vs-computer">{t('modeVsComputer')}</option>
            <option value="online">{t('modeOnline')}</option>
          </select>
        </label>
        {!online && (
          <label>
            {t('variant')}{' '}
            <select value={variant} onChange={(e) => setVariant(e.target.value as Variant)}>
              {VARIANTS.map((v) => (
                <option key={v} value={v}>{t(VARIANT_KEYS[v])}</option>
              ))}
            </select>
          </label>
        )}
        {mode === 'vs-computer' && (
          <label>
            {t('difficulty')}{' '}
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>{t(DIFFICULTY_KEYS[d])}</option>
              ))}
            </select>
          </label>
        )}
        {!online && <button onClick={start} disabled={busy}>{t('newGame')}</button>}
      </section>

      {online && <OnlineGame t={t} />}

      {!online && error && <p className="error" role="alert">{error}</p>}

      {!online && game && (
        <>
          <p className="status">{statusText(game)}</p>
          {animation && (
            <p className="animation-info" role="status">
              {t(animation.movingPiece === 'king' ? 'animationKing' : 'animationMove', {
                side: t(animation.move.side),
                from: `${animation.move.from.row},${animation.move.from.col}`,
                to: `${animation.move.to.row},${animation.move.to.col}`,
              })}
              {!!animation.move.captured?.length && ` ${t('animationCapture', { count: animation.move.captured.length })}`}
              {animation.capturedKing && ` ${t('animationKingCaptured')}`}
            </p>
          )}
          <div
            className="board"
            role="grid"
            aria-label={t('board')}
            style={{ '--board-size': game.board.length } as CSSProperties}
          >
            {(animation?.board ?? game.board).map((rowCells, row) =>
              rowCells.map((square, col) => {
                const pos = { row, col };
                const classes = ['cell'];
                if (special.corners.has(`${row},${col}`)) classes.push('corner');
                if (sameCell(special.throne, pos)) classes.push('throne');
                if (selected !== null && sameCell(selected, pos)) classes.push('selected');
                if (targets.has(`${row},${col}`)) classes.push('target');
                if (highlights.last.has(`${row},${col}`)) classes.push('last');
                if (highlights.captured.has(`${row},${col}`)) classes.push('captured');
                if (animation && sameCell(animation.move.to, pos)) classes.push('animation-mover');
                if (animation?.partners.has(`${row},${col}`)) classes.push('animation-partner');
                if (isCaptured(animation, pos) || (animation?.capturedKing && sameCell(animation.capturedKing, pos))) classes.push('animation-victim');
                if (isCaptured(animation, pos) && animation?.phase === 'capture') classes.push('animation-capture');
                const label = t('square', { row, col });
                return (
                  <button
                    key={`${row}-${col}`}
                    className={classes.join(' ')}
                    onClick={() => handleClick(pos)}
                    aria-label={square ? `${label} (${t(square as MessageKey)})` : label}
                  >
                    {square && (
                      <span
                        key={animation && sameCell(animation.move.to, pos) ? `${animation.move.from.row},${animation.move.from.col}-${row},${col}` : 'piece'}
                        className={animation && sameCell(animation.move.to, pos) && animation.phase === 'move' ? 'piece-moving' : undefined}
                        style={animation && sameCell(animation.move.to, pos) ? {
                          '--move-x': animation.move.from.col - col,
                          '--move-y': animation.move.from.row - row,
                          '--move-duration': animation.movingPiece === 'king' ? '1000ms' : '700ms',
                        } as CSSProperties : undefined}
                      >{SYMBOLS[square]}</span>
                    )}
                  </button>
                );
              }),
            )}
          </div>
          <div className="actions">
            <button
              onClick={undo}
              disabled={busy || !!animation || !canUndo || moves.length === 0}
              title={canUndo ? undefined : t('undoUnavailable')}
            >
              {t('undo')}
            </button>
          </div>
          <section className="history">
            <h2>{t('history')}</h2>
            {moves.length === 0 ? (
              <p>{t('noMoves')}</p>
            ) : (
              <ol>
                {moves.map((m, i) => (
                  <li key={i}>
                    {t(m.side)}: {describeMove(m)}
                  </li>
                ))}
              </ol>
            )}
          </section>
          {game.status.kind === 'won' && !animation && (
            <div className="overlay" role="dialog" aria-modal="true" aria-label={t('gameOver')}>
              <div className="dialog">
                <h2>{t('gameOver')}</h2>
                <p>{statusText(game)}</p>
                {mode === 'vs-computer' && (
          <label>
            {t('difficulty')}{' '}
            <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>{t(DIFFICULTY_KEYS[d])}</option>
              ))}
            </select>
          </label>
        )}
        <button onClick={start} disabled={busy}>{t('playAgain')}</button>
              </div>
            </div>
          )}
          {game.computerMove && (
            <p className="info">
              {t('computerMove', {
                from: `${game.computerMove.from.row},${game.computerMove.from.col}`,
                to: `${game.computerMove.to.row},${game.computerMove.to.col}`,
              })}
            </p>
          )}
        </>
      )}
    </main>
  );
}
