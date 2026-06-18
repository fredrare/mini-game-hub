// Puzzle generation + rules for "Royals" (a Queens/Kings-style game).
//
// Goal: place one crown in every row, every column, and every colored region,
// with no two crowns touching — not even diagonally.
//
// To guarantee a solvable board we work backwards: pick a valid crown layout
// first (the hidden solution), seed one colored region on each crown, then grow
// those regions to fill the grid. We then check the board has a *unique*
// solution and retry if not.

export type Royals = {
  size: number;
  /** region id (0..size-1) per cell */
  regions: number[];
  /** hidden solution: one cell id per crown */
  solution: number[];
};

// Cozy pastel region palette (supports boards up to 11 wide).
export const REGION_COLORS = [
  "#f3b0a8",
  "#f7d488",
  "#bfe3ad",
  "#a8d4ea",
  "#cdb4f0",
  "#f5c0d8",
  "#dcc6a0",
  "#a3d9cf",
  "#e6a6bd",
  "#bcc8ec",
  "#e2cd86",
];

function neighbors4(id: number, n: number): number[] {
  const r = Math.floor(id / n);
  const c = id % n;
  const out: number[] = [];
  if (r > 0) out.push(id - n);
  if (r < n - 1) out.push(id + n);
  if (c > 0) out.push(id - 1);
  if (c < n - 1) out.push(id + 1);
  return out;
}

/** Two cells touch if they're within one step in any direction (incl. diagonal). */
export function touching(a: number, b: number, n: number): boolean {
  const dr = Math.abs(Math.floor(a / n) - Math.floor(b / n));
  const dc = Math.abs((a % n) - (b % n));
  return dr <= 1 && dc <= 1 && !(dr === 0 && dc === 0);
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// A valid crown layout = a column per row such that no two crowns in adjacent
// rows are within one column of each other (the only way they could touch).
function randomLayout(n: number): number[] | null {
  const usedCol = new Array(n).fill(false);
  const perm = new Array<number>(n);
  const rec = (row: number, prevCol: number): boolean => {
    if (row === n) return true;
    for (const col of shuffle([...Array(n).keys()])) {
      if (usedCol[col]) continue;
      if (row > 0 && Math.abs(col - prevCol) === 1) continue;
      usedCol[col] = true;
      perm[row] = col;
      if (rec(row + 1, col)) return true;
      usedCol[col] = false;
    }
    return false;
  };
  return rec(0, -1) ? perm : null;
}

// Multi-source random flood fill: grow each region outward from its seed crown.
function growRegions(seeds: number[], n: number): number[] {
  const total = n * n;
  const regions = new Array(total).fill(-1);
  const cells: number[][] = seeds.map((s, i) => {
    regions[s] = i;
    return [s];
  });
  let assigned = n;
  let guard = 0;
  while (assigned < total && guard++ < total * 200) {
    const reg = Math.floor(Math.random() * n);
    const opts: number[] = [];
    for (const c of cells[reg]) {
      for (const nb of neighbors4(c, n)) if (regions[nb] === -1) opts.push(nb);
    }
    if (opts.length === 0) continue;
    const pick = opts[Math.floor(Math.random() * opts.length)];
    regions[pick] = reg;
    cells[reg].push(pick);
    assigned++;
  }
  // Sweep up any stragglers (rare) by joining an assigned neighbour.
  for (let pass = 0; pass < total && assigned < total; pass++) {
    for (let i = 0; i < total; i++) {
      if (regions[i] !== -1) continue;
      for (const nb of neighbors4(i, n)) {
        if (regions[nb] >= 0) {
          regions[i] = regions[nb];
          assigned++;
          break;
        }
      }
    }
  }
  return regions;
}

// Count solutions (up to `limit`) by trying one crown per row.
function solutionCount(regions: number[], n: number, limit: number): number {
  let count = 0;
  const usedCol = new Array(n).fill(false);
  const usedReg = new Array(n).fill(false);
  const rec = (row: number, prevCol: number): void => {
    if (count >= limit) return;
    if (row === n) {
      count++;
      return;
    }
    for (let col = 0; col < n; col++) {
      if (usedCol[col]) continue;
      if (row > 0 && Math.abs(col - prevCol) === 1) continue;
      const reg = regions[row * n + col];
      if (usedReg[reg]) continue;
      usedCol[col] = true;
      usedReg[reg] = true;
      rec(row + 1, col);
      usedCol[col] = false;
      usedReg[reg] = false;
    }
  };
  rec(0, -1);
  return count;
}

export function generateRoyals(size: number): Royals {
  let fallback: Royals | null = null;
  for (let attempt = 0; attempt < 120; attempt++) {
    const layout = randomLayout(size);
    if (!layout) continue;
    const seeds = layout.map((c, r) => r * size + c);
    const regions = growRegions(seeds, size);
    fallback = { size, regions, solution: seeds };
    if (solutionCount(regions, size, 2) === 1) return fallback;
  }
  // Always solvable by construction even if we couldn't make it unique.
  return fallback ?? { size, regions: new Array(size * size).fill(0), solution: [] };
}
