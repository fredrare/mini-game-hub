"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  generateRoyals,
  REGION_COLORS,
  touching,
  type Royals,
} from "@/lib/royals";
import { useHints } from "@/lib/useHints";
import {
  isMuted,
  playMark,
  playPlace,
  playWin,
  primeAudio,
  setMuted,
} from "@/lib/feedback";

type Level = { key: string; label: string; size: number };

const LEVELS: Level[] = [
  { key: "easy", label: "Easy", size: 6 },
  { key: "medium", label: "Medium", size: 7 },
  { key: "hard", label: "Hard", size: 8 },
];

// Cell states.
const EMPTY = 0;
const MARK = 1; // a user ✕
const CROWN = 2;

function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function RoyalsGame() {
  const [level, setLevel] = useState<Level>(LEVELS[1]);
  const [puzzle, setPuzzle] = useState<Royals | null>(null);
  const [cells, setCells] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [gameId, setGameId] = useState(0);
  const [hint, setHint] = useState<{ cell: number; reason: string } | null>(
    null,
  );
  const [canUndo, setCanUndo] = useState(false);
  const undoRef = useRef<number[][]>([]);

  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const cellsRef = useRef<number[]>([]);
  const dragRef = useRef<{
    active: boolean;
    mode: "mark" | "erase";
    moved: boolean;
    downCell: number;
    painted: Set<number>;
  }>({ active: false, mode: "mark", moved: false, downCell: -1, painted: new Set() });

  const commitCells = useCallback((next: number[]) => {
    cellsRef.current = next;
    setCells(next);
  }, []);

  // Snapshot the board before a change so it can be undone.
  const pushUndo = useCallback(() => {
    undoRef.current.push(cellsRef.current);
    if (undoRef.current.length > 200) undoRef.current.shift();
    setCanUndo(true);
  }, []);

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (prev) {
      commitCells(prev);
      playMark();
    }
    setCanUndo(undoRef.current.length > 0);
  }, [commitCells]);

  const newGame = useCallback(
    (lvl: Level) => {
      const p = generateRoyals(lvl.size);
      setPuzzle(p);
      commitCells(new Array(lvl.size * lvl.size).fill(EMPTY));
      setSolved(false);
      setElapsed(0);
      startRef.current = performance.now();
      undoRef.current = [];
      setCanUndo(false);
      setHint(null);
      setGameId((n) => n + 1);
    },
    [commitCells],
  );

  const { available: hintsLeft, cooldownLeft, useHint } = useHints(gameId);

  useEffect(() => {
    newGame(level);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Timer loop.
  useEffect(() => {
    function tick() {
      if (startRef.current != null && !solved) {
        setElapsed(performance.now() - startRef.current);
      }
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [solved]);

  const size = puzzle?.size ?? level.size;
  const regions = puzzle?.regions ?? [];

  const cellFromPoint = useCallback(
    (clientX: number, clientY: number): number => {
      const el = boardRef.current;
      if (!el) return -1;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return -1;
      const col = Math.floor((x / rect.width) * size);
      const row = Math.floor((y / rect.height) * size);
      if (col < 0 || row < 0 || col >= size || row >= size) return -1;
      return row * size + col;
    },
    [size],
  );

  // Crowns, the squares they forbid (auto-✕), and any rule conflicts.
  const { crowns, forbidden, conflicts } = useMemo(() => {
    const crowns: number[] = [];
    for (let i = 0; i < cells.length; i++) if (cells[i] === CROWN) crowns.push(i);

    const forbidden = new Set<number>();
    const conflicts = new Set<number>();
    if (puzzle) {
      for (const q of crowns) {
        const qr = Math.floor(q / size);
        const qc = q % size;
        const qreg = regions[q];
        for (let i = 0; i < size * size; i++) {
          if (i === q) continue;
          if (
            Math.floor(i / size) === qr ||
            i % size === qc ||
            regions[i] === qreg ||
            touching(i, q, size)
          ) {
            forbidden.add(i);
          }
        }
      }
      for (let a = 0; a < crowns.length; a++) {
        for (let b = a + 1; b < crowns.length; b++) {
          const x = crowns[a];
          const y = crowns[b];
          if (
            Math.floor(x / size) === Math.floor(y / size) ||
            x % size === y % size ||
            regions[x] === regions[y] ||
            touching(x, y, size)
          ) {
            conflicts.add(x);
            conflicts.add(y);
          }
        }
      }
    }
    return { crowns, forbidden, conflicts };
  }, [cells, puzzle, regions, size]);

  // Win: a crown in every region, none conflicting.
  useEffect(() => {
    if (!puzzle || solved) return;
    if (crowns.length === size && conflicts.size === 0) {
      setSolved(true);
      playWin();
    }
  }, [crowns, conflicts, size, puzzle, solved]);

  // Paint a square during a drag. Returns whether anything changed.
  const paint = useCallback(
    (cell: number, mode: "mark" | "erase", work: number[]): boolean => {
      const s = work[cell];
      if (s === CROWN) return false; // never sweep over crowns
      if (mode === "mark" && s === EMPTY) {
        work[cell] = MARK;
        return true;
      }
      if (mode === "erase" && s === MARK) {
        work[cell] = EMPTY;
        return true;
      }
      return false;
    },
    [],
  );

  const handleDown = useCallback(
    (e: React.PointerEvent) => {
      if (!puzzle || solved) return;
      e.preventDefault();
      primeAudio();
      const cell = cellFromPoint(e.clientX, e.clientY);
      if (cell < 0) return;
      boardRef.current?.setPointerCapture(e.pointerId);
      pushUndo();
      // Drag from a ✕ erases; drag from anything else sweeps ✕ marks.
      dragRef.current = {
        active: true,
        mode: cellsRef.current[cell] === MARK ? "erase" : "mark",
        moved: false,
        downCell: cell,
        painted: new Set(),
      };
    },
    [puzzle, solved, cellFromPoint, pushUndo],
  );

  // Any change to the board dismisses an active hint.
  useEffect(() => {
    setHint(null);
  }, [cells]);

  const handleMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      e.preventDefault();
      const native = e.nativeEvent;
      const evs =
        typeof native.getCoalescedEvents === "function"
          ? native.getCoalescedEvents()
          : [];
      const list = evs.length ? evs : [native];

      const work = cellsRef.current.slice();
      let changed = false;
      for (const ev of list) {
        const cell = cellFromPoint(ev.clientX, ev.clientY);
        if (cell < 0) continue;
        if (!d.moved) {
          // First movement turns this into a drag — paint the start square too.
          d.moved = true;
          if (!d.painted.has(d.downCell)) {
            d.painted.add(d.downCell);
            if (paint(d.downCell, d.mode, work)) changed = true;
          }
        }
        if (d.painted.has(cell)) continue;
        d.painted.add(cell);
        if (paint(cell, d.mode, work)) changed = true;
      }
      if (changed) {
        commitCells(work);
        playMark();
      }
    },
    [cellFromPoint, paint, commitCells],
  );

  const handleUp = useCallback(() => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    if (d.moved) return; // a drag already did its painting

    // A tap cycles: empty → ✕ → 👑 → empty.
    const cell = d.downCell;
    const next = cellsRef.current.slice();
    const cur = next[cell];
    next[cell] = (cur + 1) % 3;
    commitCells(next);
    if (next[cell] === CROWN) playPlace();
    else playMark();
  }, [commitCells]);

  const cancelDrag = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  const toggleMute = () => {
    const next = !isMuted();
    setMuted(next);
    setMutedState(next);
  };

  // Hint: don't act for the player — point to one square and explain *why* a
  // crown belongs (or doesn't work) there.
  const handleHint = useCallback(() => {
    if (!puzzle || solved) return;

    let result: { cell: number; reason: string } | null = null;

    if (conflicts.size > 0) {
      // Something already breaks a rule — steer them to fix it first.
      const bad = [...conflicts][0];
      result = {
        cell: bad,
        reason:
          "This crown breaks a rule — it shares a row, column or color with another, or sits next to one. Remove it before placing more.",
      };
    } else {
      // Otherwise highlight a region still missing its crown and justify the
      // square using whatever deduction applies.
      const placedRegions = new Set(crowns.map((q) => regions[q]));
      const target = puzzle.solution.find(
        (c) => !placedRegions.has(regions[c]) && cells[c] !== CROWN,
      );
      if (target !== undefined) {
        const tr = Math.floor(target / size);
        const tc = target % size;
        const treg = regions[target];
        const isCand = (i: number) => cells[i] === EMPTY && !forbidden.has(i);
        let reg = 0;
        let row = 0;
        let col = 0;
        for (let i = 0; i < size * size; i++) {
          if (!isCand(i)) continue;
          if (regions[i] === treg) reg++;
          if (Math.floor(i / size) === tr) row++;
          if (i % size === tc) col++;
        }
        const reason =
          reg === 1
            ? "Every color gets exactly one crown, and this color has just one square left — so it must go here."
            : row === 1
              ? "This row has only one square that no crown rules out, so its crown belongs here."
              : col === 1
                ? "This column has only one square left open, so the crown must go here."
                : "A crown has to go in the highlighted square to keep every row, column and color solvable.";
        result = { cell: target, reason };
      }
    }

    if (!result) return;
    if (!useHint()) return;
    setHint(result);
  }, [puzzle, solved, useHint, conflicts, crowns, regions, cells, forbidden, size]);

  // Per-side border: nothing on the board's outer edge (the board's own wall
  // already draws there — a region border would double up), a thick line where
  // two regions meet, and a hairline within a region.
  const borderStyle = (id: number): React.CSSProperties => {
    const r = Math.floor(id / size);
    const c = id % size;
    const reg = regions[id];
    // boardEdge → no border; neighbour in another region → thick; else hairline.
    const side = (boardEdge: boolean, neighbor: number) =>
      boardEdge
        ? { width: "0px", color: "transparent" }
        : regions[neighbor] !== reg
          ? { width: "2px", color: "var(--color-ink)" }
          : { width: "1px", color: "var(--color-line)" };
    const top = side(r === 0, id - size);
    const bottom = side(r === size - 1, id + size);
    const leftB = side(c === 0, id - 1);
    const rightB = side(c === size - 1, id + 1);
    return {
      borderStyle: "solid",
      borderTopWidth: top.width,
      borderTopColor: top.color,
      borderBottomWidth: bottom.width,
      borderBottomColor: bottom.color,
      borderLeftWidth: leftB.width,
      borderLeftColor: leftB.color,
      borderRightWidth: rightB.width,
      borderRightColor: rightB.color,
    };
  };

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col items-center px-5 pb-10 pt-6">
      <div className="mb-3 w-full">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-ink/50 transition hover:text-ink"
        >
          ← arcade
        </Link>
      </div>

      <header className="mb-5 flex w-full items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-ink">royals</h1>
          <p className="text-sm text-ink/50">One crown per row, column &amp; color</p>
        </div>
        <div className="text-right">
          <div className="font-mono text-2xl tabular-nums text-ink/80">
            {formatTime(elapsed)}
          </div>
          <button
            onClick={toggleMute}
            className="mt-1 text-sm text-ink/50 transition hover:text-ink"
            aria-label={muted ? "Unmute" : "Mute"}
          >
            {muted ? "🔇 muted" : "🔊 sound"}
          </button>
        </div>
      </header>

      {/* Difficulty */}
      <div className="mb-4 flex w-full gap-2">
        {LEVELS.map((lvl) => {
          const active = lvl.key === level.key;
          return (
            <button
              key={lvl.key}
              onClick={() => {
                setLevel(lvl);
                newGame(lvl);
              }}
              className={`flex-1 rounded-xl px-3 py-2 text-sm font-medium transition ${
                active
                  ? "bg-ink text-paper shadow-sm"
                  : "bg-paper text-ink/60 ring-1 ring-line hover:text-ink"
              }`}
            >
              {lvl.label}
            </button>
          );
        })}
      </div>

      {/* Board */}
      <div className="relative w-full">
        <div
          ref={boardRef}
          className="board-surface relative grid aspect-square w-full select-none overflow-hidden rounded-3xl shadow-[0_10px_40px_-12px_rgba(80,60,30,0.25)] border-4 border-ink border-box"
          style={{
            gridTemplateColumns: `repeat(${size}, 1fr)`,
            gridTemplateRows: `repeat(${size}, 1fr)`,
          }}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={cancelDrag}
        >
          {puzzle &&
            cells.map((s, id) => {
              const bg = REGION_COLORS[regions[id] % REGION_COLORS.length];
              const showAutoX = s === EMPTY && forbidden.has(id);
              const inConflict = s === CROWN && conflicts.has(id);
              return (
                <div
                  key={id}
                  className="relative flex items-center justify-center"
                  style={{ backgroundColor: bg, ...borderStyle(id) }}
                >
                  {s === CROWN && (
                    <svg
                      viewBox="0 0 1 1"
                      className="h-[62%] w-[62%]"
                      aria-hidden
                    >
                      <polygon
                        points="0.16,0.78 0.16,0.40 0.33,0.58 0.5,0.30 0.67,0.58 0.84,0.40 0.84,0.78"
                        fill={inConflict ? "#d6553f" : "var(--color-ink)"}
                      />
                      <rect
                        x="0.16"
                        y="0.78"
                        width="0.68"
                        height="0.08"
                        rx="0.02"
                        fill={inConflict ? "#d6553f" : "var(--color-ink)"}
                      />
                    </svg>
                  )}
                  {(s === MARK || showAutoX) && (
                    <svg
                      viewBox="0 0 1 1"
                      className="h-[34%] w-[34%]"
                      aria-hidden
                    >
                      <g
                        stroke="var(--color-ink)"
                        strokeWidth={0.16}
                        strokeLinecap="round"
                        opacity={showAutoX ? 0.32 : 0.7}
                      >
                        <line x1="0.2" y1="0.2" x2="0.8" y2="0.8" />
                        <line x1="0.8" y1="0.2" x2="0.2" y2="0.8" />
                      </g>
                    </svg>
                  )}
                  {hint?.cell === id && (
                    <div className="animate-hint pointer-events-none absolute inset-[2px] rounded-[4px] ring-[3px] ring-ink" />
                  )}
                </div>
              );
            })}

          {/* Win overlay */}
          {solved && (
            <div
              className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-paper/70 backdrop-blur-sm"
              style={{ gridColumn: `1 / -1`, gridRow: `1 / -1` }}
            >
              <div className="animate-pop rounded-2xl bg-ink px-6 py-4 text-center text-paper shadow-lg">
                <div className="text-2xl font-bold">Long live! 👑</div>
                <div className="mt-1 font-mono text-sm text-paper/70">
                  {formatTime(elapsed)}
                </div>
              </div>
              <button
                onClick={() => newGame(level)}
                className="animate-pop rounded-xl bg-amber px-5 py-2 font-semibold text-white shadow-sm transition hover:brightness-105"
              >
                Play again
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Hint reasoning */}
      {hint && (
        <div className="animate-pop mt-4 flex w-full items-start gap-2 rounded-2xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink/70 ring-1 ring-line">
          <span aria-hidden>💡</span>
          <span>{hint.reason}</span>
        </div>
      )}

      {/* Controls */}
      <div className="mt-4 grid w-full grid-cols-2 gap-2">
        <button
          onClick={handleHint}
          disabled={hintsLeft <= 0 || solved}
          className="rounded-xl bg-paper px-3 py-3 font-medium text-ink/70 ring-1 ring-line transition hover:text-ink active:scale-[0.98] disabled:opacity-40 disabled:hover:text-ink/70 disabled:active:scale-100"
        >
          {hintsLeft > 0 ? "💡 Hint" : `💡 ${Math.ceil(cooldownLeft / 1000)}s`}
        </button>
        <button
          onClick={undo}
          disabled={!canUndo}
          className="rounded-xl bg-paper px-3 py-3 font-medium text-ink/70 ring-1 ring-line transition hover:text-ink active:scale-[0.98] disabled:opacity-40 disabled:hover:text-ink/70 disabled:active:scale-100"
        >
          ↶ Undo
        </button>
        <button
          onClick={() => {
            pushUndo();
            commitCells(new Array(size * size).fill(EMPTY));
          }}
          className="rounded-xl bg-paper px-3 py-3 font-medium text-ink/70 ring-1 ring-line transition hover:text-ink active:scale-[0.98]"
        >
          Clear
        </button>
        <button
          onClick={() => newGame(level)}
          className="rounded-xl bg-ink px-3 py-3 font-medium text-paper shadow-sm transition hover:brightness-110 active:scale-[0.98]"
        >
          New
        </button>
      </div>

      <p className="mt-5 max-w-xs text-center text-xs leading-relaxed text-ink/40">
        Tap to cycle empty → ✕ → 👑. Place one crown in every row, column and
        color, with no two crowns touching. Press &amp; drag to sweep ✕ marks;
        each crown auto-marks the squares it rules out.
      </p>
    </main>
  );
}
