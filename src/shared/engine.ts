/**
 * LanternLink puzzle engine (shared by client and server).
 *
 * The board is a lattice of (w+1) x (h+1) vertices. A "half" is a simple path
 * along grid edges from anchor A to anchor B. Two halves complete a lantern
 * when they share no vertices except A and B (so together they form a simple
 * loop) and that loop encloses every firefly and no thorn.
 *
 * Inside/outside is computed with ray-casting parity: from each special cell's
 * centre we cast a ray to the right; every vertical edge of the loop that the
 * ray crosses flips that cell's bit. Because parity is an XOR, the loop's mask
 * is simply mask(half1) XOR mask(half2), which makes compatibility checks O(1)
 * once each half's mask is known, and lets us bucket submissions by mask.
 */
import { themeForDay, type ThemeId } from './themes';

export type Path = number[];

export type Puzzle = {
    v: 1;
    day: number;
    theme: ThemeId;
    w: number;
    h: number;
    a: number;
    b: number;
    fireflies: number[];
    thorns: number[];
    golden: number[];
    stones: number[];
    cracks: number[];
    budget: number;
};

export type Board = {
    p: Puzzle;
    cols: number;
    V: number;
    adj: number[][];
    stone: Uint8Array;
    crack: Set<number>;
    /** mask toggled by the vertical edge from vertex id down to id + cols */
    downReq: Int32Array;
    downGold: Int32Array;
    target: number;
};

export type Mask = { req: number; gold: number };

// ---------------------------------------------------------------- geometry

export const vx = (b: { cols: number }, id: number) => id % b.cols;
export const vy = (b: { cols: number }, id: number) => Math.floor(id / b.cols);
export const edgeKey = (V: number, u: number, v: number) =>
    u < v ? u * V + v : v * V + u;

export const buildBoard = (p: Puzzle): Board => {
    const cols = p.w + 1;
    const rows = p.h + 1;
    const V = cols * rows;
    const stone = new Uint8Array(V);
    for (const s of p.stones) stone[s] = 1;
    const crack = new Set(p.cracks);
    const adj: number[][] = [];
    for (let id = 0; id < V; id++) {
        const x = id % cols;
        const y = Math.floor(id / cols);
        const n: number[] = [];
        const push = (o: number) => {
            if (!stone[o] && !crack.has(edgeKey(V, id, o))) n.push(o);
        };
        if (x > 0) push(id - 1);
        if (x < p.w) push(id + 1);
        if (y > 0) push(id - cols);
        if (y < p.h) push(id + cols);
        adj.push(stone[id] ? [] : n);
    }
    const downReq = new Int32Array(V);
    const downGold = new Int32Array(V);
    const specials: { cell: number; bit: number; gold: boolean }[] = [];
    p.fireflies.forEach((c, i) => specials.push({ cell: c, bit: 1 << i, gold: false }));
    p.thorns.forEach((c, i) =>
        specials.push({ cell: c, bit: 1 << (p.fireflies.length + i), gold: false })
    );
    p.golden.forEach((c, i) => specials.push({ cell: c, bit: 1 << i, gold: true }));
    for (let y = 0; y < p.h; y++) {
        for (let x = 0; x <= p.w; x++) {
            const id = y * cols + x;
            let r = 0;
            let g = 0;
            for (const s of specials) {
                const cx = s.cell % p.w;
                const cy = Math.floor(s.cell / p.w);
                if (cy === y && cx < x) {
                    if (s.gold) g ^= s.bit;
                    else r ^= s.bit;
                }
            }
            downReq[id] = r;
            downGold[id] = g;
        }
    }
    const target = (1 << p.fireflies.length) - 1;
    return { p, cols, V, adj, stone, crack, downReq, downGold, target };
};

export const isAdjacent = (b: Board, u: number, v: number) =>
    b.adj[u]?.includes(v) ?? false;

export const pathMask = (b: Board, path: Path): Mask => {
    let req = 0;
    let gold = 0;
    for (let i = 1; i < path.length; i++) {
        const u = path[i - 1]!;
        const v = path[i]!;
        if (Math.abs(u - v) === b.cols) {
            const top = Math.min(u, v);
            req ^= b.downReq[top]!;
            gold ^= b.downGold[top]!;
        }
    }
    return { req, gold };
};

/** Returns an error message, or null if the half is a legal submission. */
export const validateHalf = (b: Board, path: Path): string | null => {
    if (!Array.isArray(path) || path.length < 2) return 'Draw a path first.';
    if (path.some((v) => !Number.isInteger(v) || v < 0 || v >= b.V))
        return 'Path leaves the map.';
    if (path[0] !== b.p.a) return 'Your string must start at the first anchor.';
    if (path[path.length - 1] !== b.p.b) return 'Your string must end at the second anchor.';
    if (path.length - 1 > b.p.budget) return `Too long: you have ${b.p.budget} moves.`;
    const seen = new Set<number>();
    for (let i = 0; i < path.length; i++) {
        const v = path[i]!;
        if (seen.has(v)) return 'Your string cannot cross itself.';
        seen.add(v);
        if (i > 0 && !isAdjacent(b, path[i - 1]!, v)) return 'That step is blocked.';
    }
    return null;
};

export type Completion = {
    ok: boolean;
    golden: boolean;
    reason?: string;
};

/** Do two (already validated) halves form a lantern? */
export const complete = (
    b: Board,
    p1: Path,
    m1: Mask,
    p2: Path,
    m2: Mask
): Completion => {
    if ((m1.req ^ m2.req) !== b.target)
        return { ok: false, golden: false, reason: 'fireflies' };
    const s = new Set(p1);
    for (let i = 1; i < p2.length - 1; i++) {
        if (s.has(p2[i]!)) return { ok: false, golden: false, reason: 'touch' };
    }
    // Identical single-edge halves are impossible because anchors are never adjacent.
    return { ok: true, golden: (m1.gold ^ m2.gold) !== 0 };
};

/** Required partner mask for a half: partners must have exactly this req mask. */
export const partnerMaskFor = (b: Board, m: Mask) => m.req ^ b.target;

/** The closed loop polygon (vertex ids) for two halves. */
export const loopOf = (p1: Path, p2: Path): Path => {
    const back = p2.slice(1, -1).reverse();
    return [...p1, ...back];
};

/** Which cells are inside a loop (for rendering). */
export const cellsInside = (b: Board, loop: Path): Set<number> => {
    const inside = new Set<number>();
    const { w, h } = b.p;
    // vertical edges of the loop
    const vert: { x: number; y: number }[] = [];
    for (let i = 0; i < loop.length; i++) {
        const u = loop[i]!;
        const v = loop[(i + 1) % loop.length]!;
        if (Math.abs(u - v) === b.cols) {
            const top = Math.min(u, v);
            vert.push({ x: vx(b, top), y: vy(b, top) });
        }
    }
    for (let cy = 0; cy < h; cy++) {
        for (let cx = 0; cx < w; cx++) {
            let par = 0;
            for (const e of vert) if (e.y === cy && e.x > cx) par ^= 1;
            if (par) inside.add(cy * w + cx);
        }
    }
    return inside;
};

// ---------------------------------------------------------------- solver

export type SolveResult = {
    /** number of complementary halves found (capped) */
    count: number;
    /** true if the search finished (count is exact up to cap) */
    exhaustive: boolean;
    sample: Path | null;
    goldenSample: Path | null;
};

export type Rng = () => number;

const bfsDist = (b: Board, from: number, blocked: Uint8Array): Int32Array => {
    const dist = new Int32Array(b.V).fill(1 << 20);
    dist[from] = 0;
    const q = [from];
    for (let qi = 0; qi < q.length; qi++) {
        const u = q[qi]!;
        for (const n of b.adj[u]!) {
            if (blocked[n] || dist[n]! <= dist[u]! + 1) continue;
            dist[n] = dist[u]! + 1;
            q.push(n);
        }
    }
    return dist;
};

const shuffled = <T>(arr: T[], rng: Rng): T[] => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
};

/**
 * Count the halves that would complete a lantern with `p1`.
 * Depth-first search over simple paths from A to B with an admissible
 * distance-to-B bound so we never explore paths that cannot finish in budget.
 */
export const solveCompletions = (
    b: Board,
    p1: Path,
    opts: { cap?: number; nodeLimit?: number; rng?: Rng } = {}
): SolveResult => {
    const cap = opts.cap ?? 500;
    const nodeLimit = opts.nodeLimit ?? 1_500_000;
    const rng = opts.rng;
    const m1 = pathMask(b, p1);
    const need = partnerMaskFor(b, m1);
    const blocked = new Uint8Array(b.V);
    for (let i = 1; i < p1.length - 1; i++) blocked[p1[i]!] = 1;
    const { a, b: end, budget } = b.p;
    const dist = bfsDist(b, end, blocked);
    const res: SolveResult = { count: 0, exhaustive: true, sample: null, goldenSample: null };
    if (dist[a]! > budget) return res;
    const visited = new Uint8Array(b.V);
    const stack: number[] = [a];
    visited[a] = 1;
    let nodes = 0;
    let stop = false;

    const dfs = (u: number, req: number, gold: number) => {
        if (stop) return;
        if (++nodes > nodeLimit) {
            stop = true;
            res.exhaustive = false;
            return;
        }
        if (u === end) {
            if (req === need) {
                res.count++;
                if (!res.sample) res.sample = stack.slice();
                if (!res.goldenSample && (gold ^ m1.gold) !== 0) res.goldenSample = stack.slice();
                if (res.count >= cap) {
                    stop = true;
                }
            }
            return;
        }
        const remaining = budget - (stack.length - 1);
        const ns = rng ? shuffled(b.adj[u]!, rng) : b.adj[u]!;
        for (const n of ns) {
            if (visited[n] || blocked[n]) continue;
            if (dist[n]! > remaining - 1) continue;
            // An edge directly between the anchors would duplicate a 1-edge partner; anchors are never adjacent.
            let r = req;
            let g = gold;
            if (Math.abs(n - u) === b.cols) {
                const top = Math.min(n, u);
                r ^= b.downReq[top]!;
                g ^= b.downGold[top]!;
            }
            visited[n] = 1;
            stack.push(n);
            dfs(n, r, g);
            stack.pop();
            visited[n] = 0;
            if (stop) return;
        }
    };
    dfs(a, 0, 0);
    if (res.count >= cap) res.exhaustive = false;
    return res;
};

/** A random legal half that has at least one completion (used for demo wanderers). */
export const randomHalf = (b: Board, rng: Rng, tries = 60): Path | null => {
    const { a, b: end, budget } = b.p;
    const none = new Uint8Array(b.V);
    const dist = bfsDist(b, end, none);
    for (let t = 0; t < tries; t++) {
        const minLen = dist[a]! + Math.floor(rng() * Math.max(1, budget - dist[a]! + 1));
        const visited = new Uint8Array(b.V);
        const stack = [a];
        visited[a] = 1;
        let nodes = 0;
        let found: Path | null = null;
        const dfs = (u: number) => {
            if (found || ++nodes > 20000) return;
            if (u === end) {
                if (stack.length - 1 >= Math.min(minLen, budget)) found = stack.slice();
                return;
            }
            const remaining = budget - (stack.length - 1);
            for (const n of shuffled(b.adj[u]!, rng)) {
                if (visited[n] || dist[n]! > remaining - 1) continue;
                visited[n] = 1;
                stack.push(n);
                dfs(n);
                stack.pop();
                visited[n] = 0;
                if (found) return;
            }
        };
        dfs(a);
        if (found && solveCompletions(b, found, { cap: 1, nodeLimit: 300_000 }).count > 0)
            return found;
    }
    return null;
};

// ---------------------------------------------------------------- generator

export const mulberry32 = (seed: number): Rng => {
    let t = seed >>> 0;
    return () => {
        t = (t + 0x6d2b79f5) >>> 0;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
};

export const hashString = (s: string): number => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
};

const pick = <T>(arr: T[], rng: Rng): T => arr[Math.floor(rng() * arr.length)]!;

const growRegion = (w: number, h: number, size: number, rng: Rng): Set<number> => {
    const region = new Set<number>();
    const cx = Math.floor(w / 2 - 1 + rng() * 2);
    const cy = Math.floor(h / 2 - 1 + rng() * 2);
    region.add(cy * w + cx);
    while (region.size < size) {
        const frontier: number[] = [];
        for (const c of region) {
            const x = c % w;
            const y = Math.floor(c / w);
            const ns = [
                [x - 1, y],
                [x + 1, y],
                [x, y - 1],
                [x, y + 1],
            ];
            for (const [nx, ny] of ns) {
                if (nx! < 0 || ny! < 0 || nx! >= w || ny! >= h) continue;
                const id = ny! * w + nx!;
                if (!region.has(id)) frontier.push(id);
            }
        }
        if (frontier.length === 0) break;
        // frontier has duplicates for cells touching several region cells: compact shapes are likelier
        region.add(pick(frontier, rng));
    }
    return region;
};

/** Ordered boundary cycle of a region, or null if it has holes or pinch points. */
const traceBoundary = (region: Set<number>, w: number, h: number): Path | null => {
    const cols = w + 1;
    const nbr = new Map<number, number[]>();
    let edges = 0;
    const addEdge = (u: number, v: number) => {
        edges++;
        (nbr.get(u) ?? nbr.set(u, []).get(u)!).push(v);
        (nbr.get(v) ?? nbr.set(v, []).get(v)!).push(u);
    };
    const inR = (x: number, y: number) =>
        x >= 0 && y >= 0 && x < w && y < h && region.has(y * w + x);
    for (const c of region) {
        const x = c % w;
        const y = Math.floor(c / w);
        const tl = y * cols + x;
        const tr = tl + 1;
        const bl = tl + cols;
        const br = bl + 1;
        if (!inR(x, y - 1)) addEdge(tl, tr);
        if (!inR(x, y + 1)) addEdge(bl, br);
        if (!inR(x - 1, y)) addEdge(tl, bl);
        if (!inR(x + 1, y)) addEdge(tr, br);
    }
    for (const n of nbr.values()) if (n.length !== 2) return null;
    const start = nbr.keys().next().value;
    if (start === undefined) return null;
    const cycle: Path = [start];
    let prev = -1;
    let cur = start;
    for (; ;) {
        const ns = nbr.get(cur)!;
        const next = ns[0] !== prev ? ns[0]! : ns[1]!;
        if (next === start) break;
        cycle.push(next);
        prev = cur;
        cur = next;
        if (cycle.length > edges) return null;
    }
    return cycle.length === edges ? cycle : null;
};

export const generatePuzzle = (day: number, salt = 'lanternlink-v1'): Puzzle => {
    const theme = themeForDay(day);
    const rng = mulberry32(hashString(`${salt}:${day}`));
    const w = theme.size;
    const h = theme.size;
    const cols = w + 1;
    const V = cols * (h + 1);
    const man = (u: number, v: number) =>
        Math.abs((u % cols) - (v % cols)) + Math.abs(Math.floor(u / cols) - Math.floor(v / cols));

    for (let attempt = 0; attempt < 2000; attempt++) {
        const frac = theme.regionFrac[0] + rng() * (theme.regionFrac[1] - theme.regionFrac[0]);
        const region = growRegion(w, h, Math.round(w * h * frac), rng);
        const cycle = traceBoundary(region, w, h);
        if (!cycle || cycle.length < 12) continue;
        const L = cycle.length;

        // choose anchors splitting the loop into two similar halves
        let best: { i: number; j: number; d: number } | null = null;
        for (let k = 0; k < 12; k++) {
            const i = Math.floor(rng() * L);
            const l1 = Math.floor(L / 2);
            const j = (i + l1) % L;
            const d = man(cycle[i]!, cycle[j]!);
            if (d < 3) continue;
            if (!best || (theme.id === 'shores' ? d > best.d : rng() < 0.5)) best = { i, j, d };
        }
        if (!best) continue;
        if (theme.id === 'shores' && best.d < w) continue;
        const { i, j } = best;
        const arc1: Path = [];
        for (let k = i; ; k = (k + 1) % L) {
            arc1.push(cycle[k]!);
            if (k === j) break;
        }
        const arc2: Path = [];
        for (let k = j; ; k = (k + 1) % L) {
            arc2.push(cycle[k]!);
            if (k === i) break;
        }
        const half1 = arc1;
        const half2 = arc2.slice().reverse();
        const a = half1[0]!;
        const b = half1[half1.length - 1]!;
        const budget = Math.max(half1.length, half2.length) - 1 + theme.slack;

        const onLoop = new Set(cycle);
        const loopEdges = new Set<number>();
        for (let k = 0; k < L; k++) loopEdges.add(edgeKey(V, cycle[k]!, cycle[(k + 1) % L]!));

        const cellNbrs = (c: number) => {
            const x = c % w;
            const y = Math.floor(c / w);
            const out: number[] = [];
            if (x > 0) out.push(c - 1);
            if (x < w - 1) out.push(c + 1);
            if (y > 0) out.push(c - w);
            if (y < h - 1) out.push(c + w);
            return out;
        };
        const inside = [...region];
        const edgeInside = inside.filter((c) => cellNbrs(c).some((n) => !region.has(n)) || cellNbrs(c).length < 4);
        const ring = new Set<number>();
        for (const c of region) for (const n of cellNbrs(c)) if (!region.has(n)) ring.add(n);
        const ringArr = [...ring];

        const take = (pool: number[], n: number, avoid: Set<number>): number[] => {
            const out: number[] = [];
            const p = shuffled(pool.filter((x) => !avoid.has(x)), rng);
            for (const x of p) {
                if (out.length >= n) break;
                out.push(x);
                avoid.add(x);
            }
            return out;
        };
        const used = new Set<number>();
        const ffPool = edgeInside.length >= theme.fireflies ? edgeInside : inside;
        const fireflies = take(ffPool, theme.fireflies, used);
        if (fireflies.length < Math.min(3, theme.fireflies)) continue;
        const thorns = take(ringArr, theme.thorns, used);
        // golden fireflies sit one ring further out, so catching one is a deliberate stretch
        const ring2 = new Set<number>();
        for (const c of ring) for (const n of cellNbrs(c)) if (!region.has(n) && !ring.has(n)) ring2.add(n);
        const golden = theme.golden ? take([...ring2], theme.golden, used) : [];
        if (theme.golden && golden.length === 0) continue;

        const stonePool: number[] = [];
        for (let v = 0; v < V; v++) {
            if (onLoop.has(v)) continue;
            const near = cycle.some((c) => man(c, v) <= 2);
            if (near) stonePool.push(v);
        }
        const stones = take(stonePool, theme.stones, new Set());

        const crackPool: number[] = [];
        if (theme.cracks) {
            for (let v = 0; v < V; v++) {
                const x = v % cols;
                const y = Math.floor(v / cols);
                const cand: number[] = [];
                if (x < w) cand.push(v + 1);
                if (y < h) cand.push(v + cols);
                for (const u of cand) {
                    const k = edgeKey(V, v, u);
                    if (loopEdges.has(k)) continue;
                    if (cycle.some((c) => man(c, v) <= 1)) crackPool.push(k);
                }
            }
        }
        const cracks = take(crackPool, theme.cracks, new Set());

        const puzzle: Puzzle = {
            v: 1,
            day,
            theme: theme.id,
            w,
            h,
            a,
            b,
            fireflies,
            thorns,
            golden,
            stones,
            cracks,
            budget,
        };
        const board = buildBoard(puzzle);
        if (validateHalf(board, half1) || validateHalf(board, half2)) continue;
        const c = complete(board, half1, pathMask(board, half1), half2, pathMask(board, half2));
        if (!c.ok) continue;
        if (golden.length) {
            // a golden lantern must be possible, but not the default outcome
            const s = solveCompletions(board, half1, { cap: 3000, nodeLimit: 600_000 });
            if (!s.goldenSample) continue;
        }
        return puzzle;
    }
    throw new Error(`Could not generate puzzle for day ${day}`);
};

/** Rarity tier from the number of strangers a half is compatible with. */
export type Rarity = 'unlit' | 'rare' | 'kindred' | 'bright' | 'master';
export const rarityOf = (compat: number): Rarity =>
    compat <= 0 ? 'unlit' : compat === 1 ? 'rare' : compat <= 5 ? 'kindred' : compat <= 20 ? 'bright' : 'master';

export const RARITY_LABEL: Record<Rarity, string> = {
    unlit: 'Waiting for a stranger',
    rare: 'Rare Connection',
    kindred: 'Kindred Spirit',
    bright: 'Bright Lantern',
    master: 'Master Connector',
};