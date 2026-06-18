// Puzzle generation for the Zip clone.
//
// A Zip board is solved by drawing ONE continuous path that:
//   1. starts on cell "1",
//   2. visits the numbered checkpoints in ascending order, and
//   3. covers every cell on the board exactly once (a Hamiltonian path).
//
// To guarantee every generated board is solvable we do the reverse: we first
// build a random Hamiltonian path over the grid, then sprinkle the numbered
// checkpoints along it in order. The path itself is the hidden solution.

export type Puzzle = {
  size: number;
  /** cellId -> checkpoint number (1-based) */
  checkpoints: Map<number, number>;
  /** total number of checkpoints */
  count: number;
  /** hidden reference solution (cell ids in visiting order) */
  solution: number[];
};

export function neighbors(id: number, size: number): number[] {
  const r = Math.floor(id / size);
  const c = id % size;
  const out: number[] = [];
  if (r > 0) out.push(id - size);
  if (r < size - 1) out.push(id + size);
  if (c > 0) out.push(id - 1);
  if (c < size - 1) out.push(id + 1);
  return out;
}

export function areAdjacent(a: number, b: number, size: number): boolean {
  const ra = Math.floor(a / size);
  const ca = a % size;
  const rb = Math.floor(b / size);
  const cb = b % size;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

// A boustrophedon ("snake") path is the simplest guaranteed Hamiltonian path.
function snakePath(size: number): number[] {
  const path: number[] = [];
  for (let r = 0; r < size; r++) {
    if (r % 2 === 0) {
      for (let c = 0; c < size; c++) path.push(r * size + c);
    } else {
      for (let c = size - 1; c >= 0; c--) path.push(r * size + c);
    }
  }
  return path;
}

// One "backbite" move: pick the path's tail, connect it to a random grid
// neighbour already in the path, and reverse the loose segment. The result is
// always another valid Hamiltonian path — repeat to thoroughly shuffle it.
function backbite(path: number[], size: number): void {
  if (Math.random() < 0.5) path.reverse();
  const tail = path[path.length - 1];
  const nbrs = neighbors(tail, size);
  const q = nbrs[Math.floor(Math.random() * nbrs.length)];
  const j = path.indexOf(q);
  if (j < 0 || j >= path.length - 2) return; // already the tail edge — no-op
  let lo = j + 1;
  let hi = path.length - 1;
  while (lo < hi) {
    const tmp = path[lo];
    path[lo] = path[hi];
    path[hi] = tmp;
    lo++;
    hi--;
  }
}

function randomHamiltonianPath(size: number): number[] {
  const path = snakePath(size);
  const iterations = size * size * 30;
  for (let i = 0; i < iterations; i++) backbite(path, size);
  return path;
}

export function generatePuzzle(size: number, count: number): Puzzle {
  const total = size * size;
  const k = Math.max(2, Math.min(count, total));
  const path = randomHamiltonianPath(size);

  // Always anchor the first and last checkpoints to the path endpoints, then
  // scatter the rest. Keep them reasonably spread so the puzzle reads well.
  const indices = new Set<number>([0, total - 1]);
  let guard = 0;
  while (indices.size < k && guard++ < 5000) {
    indices.add(1 + Math.floor(Math.random() * (total - 2)));
  }

  const ordered = [...indices].sort((a, b) => a - b);
  const checkpoints = new Map<number, number>();
  ordered.forEach((idx, i) => checkpoints.set(path[idx], i + 1));

  return { size, checkpoints, count: ordered.length, solution: path };
}
