"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { areAdjacent, generatePuzzle, type Puzzle } from "@/lib/puzzle";
import { useHints } from "@/lib/useHints";
import {
  isMuted,
  playBack,
  playSteps,
  playWin,
  primeAudio,
  setMuted,
} from "@/lib/feedback";

type Level = { key: string; label: string; size: number; count: number };

const LEVELS: Level[] = [
  { key: "easy", label: "Easy", size: 5, count: 6 },
  { key: "medium", label: "Medium", size: 6, count: 8 },
  { key: "hard", label: "Hard", size: 7, count: 10 },
];

function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function ZipGame() {
  const [level, setLevel] = useState<Level>(LEVELS[1]);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [path, setPath] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [gameId, setGameId] = useState(0);
  const [hint, setHint] = useState<{ cell: number; reason: string } | null>(
    null,
  );
  const [canUndo, setCanUndo] = useState(false);
  const undoRef = useRef<number[][]>([]);

  // Timer.
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const draggingRef = useRef(false);
  const boardRef = useRef<HTMLDivElement | null>(null);
  // Mirror of `path` so rapid coalesced pointer moves see each other's updates
  // synchronously (state updates within one event don't re-read in time).
  const pathRef = useRef<number[]>([]);

  const commitPath = useCallback((next: number[]) => {
    pathRef.current = next;
    setPath(next);
  }, []);

  // Snapshot the line before a change so it can be undone.
  const pushUndo = useCallback(() => {
    undoRef.current.push(pathRef.current);
    if (undoRef.current.length > 200) undoRef.current.shift();
    setCanUndo(true);
  }, []);

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (prev) {
      commitPath(prev);
      playBack();
    }
    setCanUndo(undoRef.current.length > 0);
  }, [commitPath]);

  const newGame = useCallback(
    (lvl: Level) => {
      setPuzzle(generatePuzzle(lvl.size, lvl.count));
      commitPath([]);
      setSolved(false);
      setElapsed(0);
      // Clock starts the moment the puzzle is on screen.
      startRef.current = performance.now();
      draggingRef.current = false;
      undoRef.current = [];
      setCanUndo(false);
      setHint(null);
      setGameId((n) => n + 1);
    },
    [commitPath],
  );

  // Any change to the line dismisses an active hint.
  useEffect(() => {
    setHint(null);
  }, [path]);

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

  const startCell = useMemo(() => {
    if (!puzzle) return -1;
    for (const [id, n] of puzzle.checkpoints) if (n === 1) return id;
    return -1;
  }, [puzzle]);

  // The last number — the line must finish exactly here.
  const finalCell = useMemo(() => {
    if (!puzzle) return -1;
    for (const [id, n] of puzzle.checkpoints) if (n === puzzle.count) return id;
    return -1;
  }, [puzzle]);

  const maxReached = useMemo(() => {
    if (!puzzle) return 0;
    let m = 0;
    for (const id of path) {
      const n = puzzle.checkpoints.get(id);
      if (n && n > m) m = n;
    }
    return m;
  }, [path, puzzle]);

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

  // Route the line toward whatever square the finger (or tap) targets. Each
  // call walks the tip one square at a time, always toward the target, until it
  // arrives or gets blocked — so it keeps up with fast drags and a single tap
  // on a reachable square fills the whole way there. Stepping backward onto the
  // line retraces it.
  const tryMove = useCallback(
    (target: number) => {
      if (!puzzle || solved || target < 0) return;
      let next = pathRef.current;
      if (next.length === 0 || target === next[next.length - 1]) return;

      // Single-square step rule. Returns a new path, or the same array if blocked.
      const stepOnce = (p: number[], cell: number): number[] => {
        const tip = p[p.length - 1];
        if (cell === tip) return p;
        if (p.length >= 2 && cell === p[p.length - 2]) return p.slice(0, -1); // retrace
        // The line must end on the last number: no drawing onward from it.
        if (puzzle.checkpoints.get(tip) === puzzle.count) return p;
        if (p.includes(cell)) return p; // can't cross the line
        if (!areAdjacent(tip, cell, size)) return p;
        const n = puzzle.checkpoints.get(cell);
        if (n) {
          let reached = 0;
          for (const id of p) {
            const c = puzzle.checkpoints.get(id);
            if (c && c > reached) reached = c;
          }
          if (n !== reached + 1) return p; // numbers must be hit in order
        }
        return [...p, cell];
      };

      const gr = Math.floor(target / size);
      const gc = target % size;
      let added = 0;
      let removed = 0;

      for (let guard = 0; guard < size * size; guard++) {
        const tip = next[next.length - 1];
        if (tip === target) break;
        const tr = Math.floor(tip / size);
        const tc = tip % size;

        // Candidate neighbours that move toward the target, larger axis first.
        const vert = gr !== tr ? (tr + Math.sign(gr - tr)) * size + tc : -1;
        const horiz = gc !== tc ? tr * size + (tc + Math.sign(gc - tc)) : -1;
        const cands =
          Math.abs(gr - tr) >= Math.abs(gc - tc) ? [vert, horiz] : [horiz, vert];

        let moved = false;
        for (const cell of cands) {
          if (cell < 0) continue;
          const res = stepOnce(next, cell);
          if (res !== next) {
            if (res.length > next.length) added++;
            else removed++;
            next = res;
            moved = true;
            break;
          }
        }
        if (!moved) break; // genuinely blocked toward the target
      }

      if (next === pathRef.current) return;
      commitPath(next);
      if (added > 0) playSteps(added);
      else if (removed > 0) playBack();
    },
    [puzzle, solved, size, commitPath],
  );

  const handleDown = useCallback(
    (e: React.PointerEvent) => {
      if (!puzzle || solved) return;
      e.preventDefault();
      primeAudio();
      const cell = cellFromPoint(e.clientX, e.clientY);
      if (cell < 0) return;
      boardRef.current?.setPointerCapture(e.pointerId);

      // Start (or restart) from "1".
      if (cell === startCell) {
        pushUndo();
        draggingRef.current = true;
        commitPath([cell]);
        playSteps(1);
        return;
      }

      const cur = pathRef.current;
      if (cur.length === 0) return; // must begin on "1"

      // Resume from any square already on the line (trim back to it).
      const idx = cur.indexOf(cell);
      if (idx >= 0) {
        pushUndo();
        draggingRef.current = true;
        commitPath(cur.slice(0, idx + 1));
        return;
      }

      // Tap-to-extend: tapping a square in line with the tip (or right next to
      // it) draws the line over to it. Stay in drag mode so a slide continues.
      const tip = cur[cur.length - 1];
      const aligned =
        Math.floor(tip / size) === Math.floor(cell / size) ||
        tip % size === cell % size;
      if (aligned || areAdjacent(tip, cell, size)) {
        pushUndo();
        draggingRef.current = true;
        tryMove(cell);
      }
    },
    [puzzle, solved, cellFromPoint, startCell, size, commitPath, tryMove, pushUndo],
  );

  const handleMove = useCallback(
    (e: React.PointerEvent) => {
      if (!draggingRef.current) return;
      e.preventDefault();
      const native = e.nativeEvent;
      const events =
        typeof native.getCoalescedEvents === "function"
          ? native.getCoalescedEvents()
          : [];
      const list = events.length ? events : [native];
      for (const ev of list) {
        tryMove(cellFromPoint(ev.clientX, ev.clientY));
      }
    },
    [cellFromPoint, tryMove],
  );

  const endDrag = useCallback(() => {
    draggingRef.current = false;
  }, []);

  // Keyboard play: arrows / WASD move the tip one square per keypress. Holding
  // a key relies on the OS key-repeat, so a longer hold fills more squares at
  // the device's repeat rate.
  useEffect(() => {
    if (!puzzle) return;
    const DIRS: Record<string, [number, number]> = {
      arrowup: [-1, 0],
      w: [-1, 0],
      arrowdown: [1, 0],
      s: [1, 0],
      arrowleft: [0, -1],
      a: [0, -1],
      arrowright: [0, 1],
      d: [0, 1],
    };
    const onKey = (e: KeyboardEvent) => {
      const dir = DIRS[e.key.toLowerCase()];
      if (!dir) return;
      e.preventDefault();
      if (solved) return;
      primeAudio();

      const cur = pathRef.current;
      if (cur.length === 0) {
        // First press drops the line onto "1".
        pushUndo();
        commitPath([startCell]);
        playSteps(1);
        return;
      }
      const tip = cur[cur.length - 1];
      const r = Math.floor(tip / size) + dir[0];
      const c = (tip % size) + dir[1];
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      pushUndo();
      tryMove(r * size + c);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [puzzle, solved, size, startCell, commitPath, tryMove, pushUndo]);

  // Win when every square is filled AND the line ends on the last number.
  useEffect(() => {
    if (!puzzle || solved) return;
    if (
      path.length === size * size &&
      maxReached === puzzle.count &&
      path[path.length - 1] === finalCell
    ) {
      setSolved(true);
      playWin();
    }
  }, [path, puzzle, size, maxReached, solved, finalCell]);

  const toggleMute = () => {
    const next = !isMuted();
    setMuted(next);
    setMutedState(next);
  };

  // Hint: don't draw for the player — point to the next correct square and say
  // why, so they make the move themselves.
  const handleHint = useCallback(() => {
    if (!puzzle || solved) return;
    const sol = puzzle.solution;
    const cur = pathRef.current;
    let k = 0;
    while (k < cur.length && k < sol.length && cur[k] === sol[k]) k++;
    if (k >= sol.length) return; // already on the full solution
    if (!useHint()) return;
    const reason =
      cur.length === 0
        ? "Begin on the highlighted square — that's number 1, where the line starts."
        : k < cur.length
          ? "Your line turns the wrong way here — the solution goes through the highlighted square instead, so backtrack to it."
          : "Carry the line into the highlighted square next — it's the only square that keeps every number reachable in order.";
    setHint({ cell: sol[k], reason });
  }, [puzzle, solved, useHint]);

  // ---- SVG geometry (1 unit per cell) ----
  const center = (id: number) => ({
    x: (id % size) + 0.5,
    y: Math.floor(id / size) + 0.5,
  });
  const polyPoints = path
    .map((id) => {
      const { x, y } = center(id);
      return `${x},${y}`;
    })
    .join(" ");

  const filledAll = path.length === size * size;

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
          <h1 className="text-3xl font-bold tracking-tight text-ink">zip</h1>
          <p className="text-sm text-ink/50">
            Connect the numbers · fill every square
          </p>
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
          className="board-surface relative aspect-square w-full select-none overflow-hidden rounded-3xl bg-paper shadow-[0_10px_40px_-12px_rgba(80,60,30,0.25)] ring-1 ring-line"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {/* Cell grid (lines) */}
          <div
            className="grid h-full w-full"
            style={{
              gridTemplateColumns: `repeat(${size}, 1fr)`,
              gridTemplateRows: `repeat(${size}, 1fr)`,
            }}
          >
            {Array.from({ length: size * size }, (_, id) => (
              <div key={id} className="border-[0.5px] border-line" />
            ))}
          </div>

          {/* Path + numbers overlay */}
          {puzzle && (
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox={`0 0 ${size} ${size}`}
              preserveAspectRatio="none"
            >
              {path.length > 0 && (
                <>
                  <polyline
                    points={polyPoints}
                    fill="none"
                    stroke={
                      solved ? "var(--color-amber)" : "var(--color-amber-soft)"
                    }
                    strokeWidth={0.6}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    opacity={0.92}
                  />
                  <circle
                    cx={center(path[0]).x}
                    cy={center(path[0]).y}
                    r={0.16}
                    fill="var(--color-amber)"
                  />
                </>
              )}

              {[...puzzle.checkpoints.entries()].map(([id, n]) => {
                const { x, y } = center(id);
                const reached = n <= maxReached;
                return (
                  <g key={id}>
                    <circle
                      cx={x}
                      cy={y}
                      r={0.34}
                      fill={reached ? "var(--color-ink)" : "var(--color-paper)"}
                      stroke="var(--color-ink)"
                      strokeWidth={0.04}
                    />
                    <text
                      x={x}
                      y={y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={0.42}
                      fontWeight={700}
                      fill={reached ? "var(--color-paper)" : "var(--color-ink)"}
                      style={{ fontFamily: "ui-rounded, system-ui, sans-serif" }}
                    >
                      {n}
                    </text>
                  </g>
                );
              })}

              {hint && (
                <rect
                  className="animate-hint"
                  x={(hint.cell % size) + 0.08}
                  y={Math.floor(hint.cell / size) + 0.08}
                  width={0.84}
                  height={0.84}
                  rx={0.14}
                  fill="none"
                  stroke="var(--color-amber)"
                  strokeWidth={0.12}
                />
              )}
            </svg>
          )}

          {/* Win overlay */}
          {solved && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper/70 backdrop-blur-sm">
              <div className="animate-pop rounded-2xl bg-ink px-6 py-4 text-center text-paper shadow-lg">
                <div className="text-2xl font-bold">Solved! 🎉</div>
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
            commitPath([]);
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
        Start on <span className="font-semibold text-ink/60">1</span>, then
        drag, tap aligned squares, or use{" "}
        <span className="font-semibold text-ink/60">arrows / WASD</span> to draw
        one line through every square, hitting the numbers in order and ending
        on the last one.
        {filledAll && !solved
          ? " Not quite — the line must end on the last number."
          : ""}
      </p>
    </main>
  );
}
