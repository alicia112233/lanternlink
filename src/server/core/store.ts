import { redis } from '@devvit/web/server';
import {
    buildBoard,
    complete,
    generatePuzzle,
    hashString,
    mulberry32,
    partnerMaskFor,
    pathMask,
    rarityOf,
    solveCompletions,
    validateHalf,
    type Board,
    type Path,
    type Puzzle,
} from '../../shared/engine';
import { themeForDay, todayNumber } from '../../shared/themes';
import { visibleLantern } from '../../shared/lantern';
import type {
    AlbumEntry,
    Half,
    Leader,
    LanternView,
    MyState,
    RescueTarget,
    StateResponse,
    Stats,
} from '../../shared/api';

// ------------------------------------------------------------------ keys

const K = {
    subs: (d: number) => `ll:d:${d}:subs`,
    bucket: (d: number, m: number) => `ll:d:${d}:b:${m}`,
    compat: (d: number) => `ll:d:${d}:compat`,
    lan: (d: number) => `ll:d:${d}:lan`,
    lanx: (d: number) => `ll:d:${d}:lanx`,
    stats: (d: number) => `ll:d:${d}:stats`,
    seen: (d: number) => `ll:d:${d}:seen`,
    /** lantern pair ids a player is part of */
    mine: (d: number, uid: string) => `ll:d:${d}:mine:${uid}`,
    /** rescues performed per player per day */
    rescuer: (d: number) => `ll:d:${d}:rescuer`,
    /** players who have shared their half to the comments (once per puzzle) */
    shared: (d: number) => `ll:d:${d}:shared`,
    user: (uid: string) => `ll:u:${uid}`,
    album: (uid: string) => `ll:u:${uid}:album`,
    posts: 'll:posts',
    recaps: 'll:recaps',
};

export const KEYS = K;
/** Player data (paths, usernames, streaks) is kept for 30 days, per the Devvit data rules. */
const RETENTION_SECONDS = 30 * 86_400;
export const KEEPER = 'keeper';
export const KEEPER_NAME = 'the Lantern Keeper';

/** k = completed by the Keeper, r = completed by a rescuer */
type Featured = { id: string; n: string; p: Path; g: boolean; k?: boolean; r?: boolean };
type Sub = {
    u: string;
    p: Path;
    m: number;
    g: number;
    t: number;
    f?: Featured;
    demo?: boolean;
};
/** A lantern: two halves. b is a player id, KEEPER (kp = Keeper's path) or a rescue (r = rescuer). */
type LanRec = { a: string; b: string; g: boolean; kp?: Path; r?: { n: string; p: Path } };

export const RESCUES_PER_DAY = 3;
const rescueId = (uid: string) => `rescue:${uid}`;

// ------------------------------------------------------------------ puzzle cache

const puzzleCache = new Map<number, { puzzle: Puzzle; board: Board }>();
export const getPuzzle = (day: number) => {
    let hit = puzzleCache.get(day);
    if (!hit) {
        const puzzle = generatePuzzle(day);
        hit = { puzzle, board: buildBoard(puzzle) };
        puzzleCache.set(day, hit);
    }
    return hit;
};

const parse = <T>(s: string | null | undefined): T | null => {
    if (!s) return null;
    try {
        return JSON.parse(s) as T;
    } catch {
        return null;
    }
};

const num = (s: string | null | undefined) => (s ? Number.parseInt(s, 10) || 0 : 0);

// ------------------------------------------------------------------ submit

export class GameError extends Error {
    status: 400 | 401 | 409;
    constructor(message: string, status: 400 | 401 | 409 = 400) {
        super(message);
        this.status = status;
    }
}

/**
 * Lock in a half, match it against every compatible half already submitted,
 * and record the resulting lanterns. Returns how many strangers matched now.
 */
export const submitHalf = async (
    day: number,
    uid: string,
    username: string,
    path: Path,
    opts: { demo?: boolean } = {}
): Promise<number> => {
    const { board } = getPuzzle(day);
    const err = validateHalf(board, path);
    if (err) throw new GameError(err);

    const existing = await redis.hGet(K.subs(day), uid);
    if (existing) throw new GameError('You already submitted your half for this puzzle.', 409);

    const solved = solveCompletions(board, path, { cap: 1, nodeLimit: 800_000 });
    if (solved.exhaustive && solved.count === 0) {
        throw new GameError(
            'No stranger could ever complete this half. Try a shape that leaves room for a partner.'
        );
    }

    const m = pathMask(board, path);
    const now = Date.now();
    const sub: Sub = { u: username, p: path, m: m.req, g: m.gold, t: now };
    if (opts.demo) sub.demo = true;

    // Write first, then read: two simultaneous submitters will both see each
    // other, and the hSetNX on the pair id below makes sure the pair counts once.
    // hSetNX also makes one half per player atomic, even if a request is sent twice.
    const first = await redis.hSetNX(K.subs(day), uid, JSON.stringify(sub));
    if (!first) throw new GameError('You already submitted your half for this puzzle.', 409);
    await redis.zAdd(K.bucket(day, m.req), { member: uid, score: now });
    await redis.zIncrBy(K.compat(day), uid, 0);
    await redis.hIncrBy(K.stats(day), 'players', 1);

    const want = partnerMaskFor(board, m);
    const candidates = await redis.zRange(K.bucket(day, want), 0, 1999, {
        by: 'rank',
        reverse: true,
    });
    const ids = candidates.map((c) => c.member).filter((id) => id !== uid);
    const recs = ids.length ? await redis.hMGet(K.subs(day), ids) : [];

    const touched = new Set<string>();
    let matched = 0;
    let golden = 0;
    let best: Featured | null = null;
    const partnerUpgrades: Record<string, string> = {};

    for (let i = 0; i < ids.length; i++) {
        const pid = ids[i]!;
        const other = parse<Sub>(recs[i]);
        if (!other || validateHalf(board, other.p)) continue;
        const c = complete(board, path, m, other.p, pathMask(board, other.p));
        if (!c.ok) continue;
        const pairId = uid < pid ? `${uid}|${pid}` : `${pid}|${uid}`;
        const fresh = await redis.hSetNX(
            K.lanx(day),
            pairId,
            JSON.stringify({ a: uid, b: pid, g: c.golden } satisfies LanRec)
        );
        if (!fresh) continue;
        matched++;
        if (c.golden) golden++;
        await redis.zAdd(K.lan(day), { member: pairId, score: now });
        await redis.zIncrBy(K.compat(day), uid, 1);
        await redis.zIncrBy(K.compat(day), pid, 1);
        await redis.zAdd(K.mine(day, uid), { member: pairId, score: now });
        await redis.zAdd(K.mine(day, pid), { member: pairId, score: now });
        // the partner lit a new lantern too, even though they are not here right now
        if (!other.demo) await redis.hIncrBy(K.user(pid), 'total', 1);
        touched.add(K.mine(day, pid));
        if (!best || (c.golden && !best.g)) {
            best = { id: pairId, n: other.u, p: other.p, g: c.golden };
        }
        // the partner was waiting with only the Keeper's half: give them a real stranger
        if (!other.f || other.f.k) {
            other.f = { id: pairId, n: username, p: path, g: c.golden };
            partnerUpgrades[pid] = JSON.stringify(other);
        }
    }

    if (Object.keys(partnerUpgrades).length) await redis.hSet(K.subs(day), partnerUpgrades);

    // An unmatched submission stays a half until another player completes it.
    const lanterns = matched;
    if (best) {
        sub.f = best;
        // re-read in case a concurrent submitter already upgraded our featured lantern
        const latest = parse<Sub>(await redis.hGet(K.subs(day), uid));
        if (!latest?.f || latest.f.k) await redis.hSet(K.subs(day), { [uid]: JSON.stringify(sub) });
    }

    await redis.hIncrBy(K.stats(day), 'lanterns', lanterns);
    if (matched) await redis.hIncrBy(K.stats(day), 'strangers', matched);
    if (golden) await redis.hIncrBy(K.stats(day), 'golden', golden);

    // keep the festival list bounded
    const size = await redis.zCard(K.lan(day));
    if (size > 400) await redis.zRemRangeByRank(K.lan(day), 0, size - 401);

    if (!opts.demo) {
        await redis.hSet(K.album(uid), { [String(day)]: String(now) });
        await updateStreak(uid, day, lanterns);
    }

    // Privacy: everything we store about players expires 30 days after it was last touched.
    touched.add(K.subs(day));
    touched.add(K.bucket(day, m.req));
    touched.add(K.compat(day));
    touched.add(K.lan(day));
    touched.add(K.lanx(day));
    touched.add(K.stats(day));
    touched.add(K.seen(day));
    touched.add(K.mine(day, uid));
    if (!opts.demo) {
        touched.add(K.user(uid));
        touched.add(K.album(uid));
    }
    await Promise.all([...touched].map((k) => redis.expire(k, RETENTION_SECONDS)));
    return matched;
};

const updateStreak = async (uid: string, day: number, lanterns: number) => {
    const u = await redis.hGetAll(K.user(uid));
    const last = num(u.last);
    let streak = num(u.streak);
    if (day === todayNumber()) {
        if (last === day - 1) streak += 1;
        else if (last !== day) streak = 1;
    }
    const best = Math.max(num(u.best), streak);
    await redis.hSet(K.user(uid), {
        last: String(Math.max(last, day === todayNumber() ? day : last)),
        streak: String(streak),
        best: String(best),
    });
    await redis.hIncrBy(K.user(uid), 'total', lanterns);
};

// ------------------------------------------------------------------ reads

export const getStats = async (day: number): Promise<Stats> => {
    const s = await redis.hGetAll(K.stats(day));
    return {
        players: num(s.players),
        lanterns: num(s.lanterns),
        strangers: num(s.strangers),
        golden: num(s.golden),
        rescues: num(s.rescues),
    };
};

const halfOf = (sub: Sub | null): Half | null =>
    sub ? { name: sub.u, path: sub.p, ...(sub.demo ? { demo: true } : {}) } : null;

/**
 * Build lantern views. When `viewer` is given, each view is oriented so that
 * `a` is the viewer's half and `b` is the other person's.
 */
const lanternViews = async (
    day: number,
    ids: { member: string; score: number }[],
    viewer?: string
) => {
    if (!ids.length) return [];
    const recsRaw = await redis.hMGet(
        K.lanx(day),
        ids.map((i) => i.member)
    );
    const recs = recsRaw.map((r) => parse<LanRec>(r));
    const uids = new Set<string>();
    for (const r of recs) {
        if (!r) continue;
        uids.add(r.a);
        if (r.b !== KEEPER && !r.r) uids.add(r.b);
    }
    const uidList = [...uids];
    const subsRaw = uidList.length ? await redis.hMGet(K.subs(day), uidList) : [];
    const subs = new Map(uidList.map((u, i) => [u, parse<Sub>(subsRaw[i])]));
    const out: LanternView[] = [];
    recs.forEach((r, i) => {
        if (!r) return;
        const a = halfOf(subs.get(r.a) ?? null);
        const b: Half | null =
            r.b === KEEPER
                ? r.kp
                    ? { name: KEEPER_NAME, path: r.kp, keeper: true }
                    : null
                : r.r
                    ? { name: r.r.n, path: r.r.p, rescue: true }
                    : halfOf(subs.get(r.b) ?? null);
        if (!a || !b) return;
        const viewerIsB = !!viewer && (r.b === viewer || r.b === rescueId(viewer));
        out.push({
            id: ids[i]!.member,
            a: viewerIsB ? b : a,
            b: viewerIsB ? a : b,
            golden: r.g,
            t: ids[i]!.score,
        });
    });
    return out.flatMap((lantern) => {
        const visible = visibleLantern(getPuzzle(day).board, lantern);
        return visible ? [visible] : [];
    });
};

export const getFestival = async (day: number, count = 30) => {
    const ids = await redis.zRange(K.lan(day), 0, count - 1, { by: 'rank', reverse: true });
    return lanternViews(day, ids);
};

const leadersFrom = async (day: number, entries: { member: string; score: number }[]) => {
    if (!entries.length) return [];
    const raw = await redis.hMGet(
        K.subs(day),
        entries.map((e) => e.member)
    );
    const out: Leader[] = [];
    entries.forEach((e, i) => {
        const s = parse<Sub>(raw[i]);
        if (s && e.score > 0) out.push({ name: s.u, compat: e.score, path: s.p });
    });
    return out;
};

export const getLeaders = async (day: number) => {
    const top = await redis.zRange(K.compat(day), 0, 4, { by: 'rank', reverse: true });
    return leadersFrom(day, top);
};

export const getRare = async (day: number) => {
    const rare = await redis.zRange(K.compat(day), 1, 1, {
        by: 'score',
        limit: { offset: 0, count: 3 },
    });
    return leadersFrom(day, rare);
};

const emptyMe = (): MyState => ({
    submitted: false,
    path: null,
    compat: 0,
    newSince: 0,
    rarity: 'unlit',
    featured: null,
    lanterns: [],
    streak: 0,
    bestStreak: 0,
    totalLanterns: 0,
    album: [],
    rescuesLeft: RESCUES_PER_DAY,
    rescuesAvailable: 0,
    rescuesTotal: 0,
    shared: false,
});

const featuredView = (sub: Sub): LanternView | null => {
    if (!sub.f) return null;
    return {
        id: sub.f.id,
        a: { name: sub.u, path: sub.p },
        b: {
            name: sub.f.n,
            path: sub.f.p,
            ...(sub.f.k ? { keeper: true } : {}),
            ...(sub.f.r ? { rescue: true } : {}),
        },
        golden: sub.f.g,
        t: sub.t,
    };
};

const getAlbum = async (uid: string): Promise<AlbumEntry[]> => {
    const days = Object.keys(await redis.hGetAll(K.album(uid)))
        .map(Number)
        .filter((d) => Number.isFinite(d))
        .sort((a, b) => b - a)
        .slice(0, 8);
    const entries = await Promise.all(
        days.map(async (d) => {
            const [raw, compat] = await Promise.all([
                redis.hGet(K.subs(d), uid),
                redis.zScore(K.compat(d), uid),
            ]);
            const sub = parse<Sub>(raw);
            if (!sub) return null;
            const featured = visibleLantern(getPuzzle(d).board, featuredView(sub));
            const e: AlbumEntry = {
                day: d,
                theme: themeForDay(d).id,
                compat: compat ?? 0,
                golden: featured?.golden ?? false,
                path: sub.p,
                partner: featured?.b.path ?? null,
                puzzle: getPuzzle(d).puzzle,
            };
            return e;
        })
    );
    return entries.filter((e): e is AlbumEntry => e !== null);
};

export const getMe = async (day: number, uid: string | undefined): Promise<MyState> => {
    if (!uid) return emptyMe();
    const [raw, compatScore, seenRaw, user, rescuedToday, sharedAt] = await Promise.all([
        redis.hGet(K.subs(day), uid),
        redis.zScore(K.compat(day), uid),
        redis.hGet(K.seen(day), uid),
        redis.hGetAll(K.user(uid)),
        redis.hGet(K.rescuer(day), uid),
        redis.hGet(K.shared(day), uid),
    ]);
    const me = emptyMe();
    me.shared = !!sharedAt;
    me.rescuesTotal = num(user.rescues);
    me.rescuesLeft = Math.max(0, RESCUES_PER_DAY - num(rescuedToday));
    me.streak = num(user.streak);
    // a streak is only alive if you played today or yesterday
    if (num(user.last) < todayNumber() - 1) me.streak = 0;
    me.bestStreak = num(user.best);
    me.totalLanterns = num(user.total);
    me.album = await getAlbum(uid);
    const sub = parse<Sub>(raw);
    if (!sub) return me;
    const compat = compatScore ?? 0;
    me.submitted = true;
    me.path = sub.p;
    me.compat = compat;
    me.rarity = rarityOf(compat);
    const seen = seenRaw === undefined || seenRaw === null ? compat : num(seenRaw);
    me.newSince = Math.max(0, compat - seen);
    if (me.newSince > 0 || seenRaw === undefined || seenRaw === null)
        await redis.hSet(K.seen(day), { [uid]: String(compat) });
    me.featured = visibleLantern(getPuzzle(day).board, featuredView(sub));
    const mine = await redis.zRange(K.mine(day, uid), 0, 15, { by: 'rank', reverse: true });
    me.lanterns = await lanternViews(day, mine, uid);
    me.rescuesAvailable = me.rescuesLeft > 0 ? (await rescueCandidates(day, uid)).length : 0;
    return me;
};

export const buildState = async (
    day: number,
    uid: string | undefined,
    username: string | null
): Promise<StateResponse> => {
    const { puzzle } = getPuzzle(day);
    const [me, stats, festival, leaders, rare] = await Promise.all([
        getMe(day, uid),
        getStats(day),
        getFestival(day),
        getLeaders(day),
        getRare(day),
    ]);
    return {
        type: 'state',
        day,
        today: todayNumber(),
        puzzle,
        username,
        me,
        stats,
        festival,
        leaders,
        rare,
    };
};

export const getSub = async (day: number, uid: string) =>
    parse<Sub>(await redis.hGet(K.subs(day), uid));

// ------------------------------------------------------------------ share

/** Reserve the player's one share for this puzzle. False if they already shared. */
export const claimShare = async (day: number, uid: string): Promise<boolean> => {
    const fresh = await redis.hSetNX(K.shared(day), uid, String(Date.now()));
    if (!fresh) return false;
    await redis.expire(K.shared(day), RETENTION_SECONDS);
    return true;
};

/** Give the share back when the comment could not be posted, so the player can retry. */
export const releaseShare = async (day: number, uid: string) => {
    await redis.hDel(K.shared(day), [uid]);
};

// ------------------------------------------------------------------ rescue


const pairOf = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/** Shared eligibility for the availability count and target selection. */
const rescueCandidates = async (day: number, uid: string): Promise<RescueTarget[]> => {
    const candidates: RescueTarget[] = [];
    const pageSize = 100;
    for (let offset = 0; ; offset += pageSize) {
        const page = await redis.zRange(K.compat(day), 0, 0, {
            by: 'score', limit: { offset, count: pageSize },
        });
        const ids = page.map((p) => p.member).filter((id) => id !== uid);
        if (ids.length) {
            const [subs, existing] = await Promise.all([
                redis.hMGet(K.subs(day), ids),
                redis.hMGet(K.lanx(day), [
                    ...ids.map((id) => pairOf(uid, id)),
                    ...ids.map((id) => `${id}|${rescueId(uid)}`),
                ]),
            ]);
            ids.forEach((id, i) => {
                const sub = parse<Sub>(subs[i]);
                if (!sub || existing[i] || existing[i + ids.length]) return;
                if (validateHalf(getPuzzle(day).board, sub.p)) return;
                candidates.push({ id, name: sub.u, path: sub.p, compat: 0, lonely: 0 });
            });
        }
        if (page.length < pageSize) break;
    }
    return candidates.map((candidate) => ({ ...candidate, lonely: candidates.length }));
};

/** Pick an unmatched stranger, excluding the viewer and previous connections. */
export const getRescueTarget = async (
    day: number,
    uid: string,
    skip: string[]
): Promise<{ target: RescueTarget | null; left: number; available: number }> => {
    const [mine, rescued] = await Promise.all([redis.hGet(K.subs(day), uid), redis.hGet(K.rescuer(day), uid)]);
    if (!mine) throw new GameError('Submit your own half first.');
    const left = Math.max(0, RESCUES_PER_DAY - num(rescued));
    if (left === 0) return { target: null, left, available: 0 };
    const pool = await rescueCandidates(day, uid);
    const skipSet = new Set(skip);
    const choices = pool.filter((p) => !skipSet.has(p.id));
    // spread rescuers out instead of everyone getting the same lonely lantern
    const rng = mulberry32(hashString(`${uid}:${Date.now()}`));
    return {
        target: choices[Math.floor(rng() * choices.length)] ?? null,
        left,
        available: pool.length,
    };
};

/** Complete a stranger's half with a rescue string. */
export const rescueHalf = async (
    day: number,
    uid: string,
    username: string,
    targetId: string,
    path: Path
): Promise<{ golden: boolean; targetName: string }> => {
    const { board } = getPuzzle(day);
    if (targetId === uid) throw new GameError("You can't rescue your own lantern.");
    const [mineRaw, targetRaw, rescued] = await Promise.all([
        redis.hGet(K.subs(day), uid),
        redis.hGet(K.subs(day), targetId),
        redis.hGet(K.rescuer(day), uid),
    ]);
    if (!mineRaw) throw new GameError('Submit your own half first.');
    if (num(rescued) >= RESCUES_PER_DAY)
        throw new GameError(`You've rescued ${RESCUES_PER_DAY} lanterns for this puzzle. Try the next daily puzzle!`, 409);
    const target = parse<Sub>(targetRaw);
    if (!target) throw new GameError('That lantern drifted away. Try another one.');
    if (validateHalf(board, target.p))
        throw new GameError('That saved half does not fit this board. Choose another player.', 409);
    if ((await redis.zScore(K.compat(day), targetId) ?? 0) > 0)
        throw new GameError('This player has found a match. Choose another lantern to help.', 409);
    const err = validateHalf(board, path);
    if (err) throw new GameError(err);
    const m = pathMask(board, path);
    const c = complete(board, path, m, target.p, pathMask(board, target.p));
    if (!c.ok) {
        throw new GameError(
            c.reason === 'touch'
                ? 'Your string touches theirs. The halves may only meet at the anchors.'
                : 'That lantern would not hold every firefly, or it traps a thorn.'
        );
    }
    if (await redis.hGet(K.lanx(day), pairOf(uid, targetId)))
        throw new GameError('Your lanterns are already lit together.', 409);
    const pairId = `${targetId}|${rescueId(uid)}`;
    const fresh = await redis.hSetNX(
        K.lanx(day),
        pairId,
        JSON.stringify({ a: targetId, b: rescueId(uid), g: c.golden, r: { n: username, p: path } } satisfies LanRec)
    );
    if (!fresh) throw new GameError('You already rescued this lantern.', 409);

    const now = Date.now();
    await redis.zAdd(K.lan(day), { member: pairId, score: now });
    await redis.zIncrBy(K.compat(day), targetId, 1);
    await redis.zAdd(K.mine(day, targetId), { member: pairId, score: now });
    await redis.zAdd(K.mine(day, uid), { member: pairId, score: now });
    await redis.hIncrBy(K.rescuer(day), uid, 1);
    await redis.hIncrBy(K.stats(day), 'lanterns', 1);
    await redis.hIncrBy(K.stats(day), 'rescues', 1);
    if (c.golden) await redis.hIncrBy(K.stats(day), 'golden', 1);
    await redis.hIncrBy(K.user(uid), 'rescues', 1);
    await redis.hIncrBy(K.user(uid), 'total', 1);
    if (!target.demo) await redis.hIncrBy(K.user(targetId), 'total', 1);

    // the stranger was only lit by the Keeper: now a real Redditor lit it
    if (!target.f || target.f.k) {
        target.f = { id: pairId, n: username, p: path, g: c.golden, r: true };
        await redis.hSet(K.subs(day), { [targetId]: JSON.stringify(target) });
    }

    await Promise.all(
        [K.lan(day), K.lanx(day), K.compat(day), K.mine(day, targetId), K.mine(day, uid), K.rescuer(day), K.stats(day), K.user(uid)].map(
            (k) => redis.expire(k, RETENTION_SECONDS)
        )
    );
    return { golden: c.golden, targetName: target.u };
};
