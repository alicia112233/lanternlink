/**
 * In-memory stand-ins for the parts of @devvit/web/server that LanternLink uses.
 * Only for the local preview harness (npm run preview:local); never shipped.
 */
import { createServer as httpCreateServer } from 'node:http';

type Ctx = {
    userId: string | undefined;
    username: string | undefined;
    postId: string | undefined;
    postData: Record<string, unknown> | undefined;
    subredditName: string;
};

export const context: Ctx = {
    userId: undefined,
    username: undefined,
    postId: 't3_localpost',
    postData: undefined,
    subredditName: 'lanternlink_dev',
};

const strings = new Map<string, string>();
const hashes = new Map<string, Map<string, string>>();
const zsets = new Map<string, Map<string, number>>();

const h = (k: string) => hashes.get(k) ?? hashes.set(k, new Map()).get(k)!;
const z = (k: string) => zsets.get(k) ?? zsets.set(k, new Map()).get(k)!;
const sorted = (k: string) => [...z(k).entries()].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));

export const redis = {
    async get(k: string) {
        return strings.get(k);
    },
    async set(k: string, v: string) {
        strings.set(k, v);
        return 'OK';
    },
    async expire(_k: string, _seconds: number) {
        // retention is not simulated locally
    },
    async hGet(k: string, f: string) {
        return h(k).get(f);
    },
    async hSet(k: string, fv: Record<string, string>) {
        let n = 0;
        for (const [f, v] of Object.entries(fv)) {
            if (!h(k).has(f)) n++;
            h(k).set(f, v);
        }
        return n;
    },
    async hSetNX(k: string, f: string, v: string) {
        if (h(k).has(f)) return 0;
        h(k).set(f, v);
        return 1;
    },
    async hMGet(k: string, fs: string[]) {
        return fs.map((f) => h(k).get(f) ?? null);
    },
    async hGetAll(k: string) {
        return Object.fromEntries(h(k));
    },
    async hIncrBy(k: string, f: string, by: number) {
        const v = Number(h(k).get(f) ?? 0) + by;
        h(k).set(f, String(v));
        return v;
    },
    async hDel(k: string, fs: string[]) {
        let n = 0;
        for (const f of fs) if (h(k).delete(f)) n++;
        return n;
    },
    async zAdd(k: string, ...ms: { member: string; score: number }[]) {
        for (const m of ms) z(k).set(m.member, m.score);
        return ms.length;
    },
    async zIncrBy(k: string, m: string, by: number) {
        const v = (z(k).get(m) ?? 0) + by;
        z(k).set(m, v);
        return v;
    },
    async zScore(k: string, m: string) {
        return z(k).get(m);
    },
    async zCard(k: string) {
        return z(k).size;
    },
    async zRemRangeByRank(k: string, start: number, stop: number) {
        const s = sorted(k);
        const end = stop < 0 ? s.length + stop : stop;
        const del = s.slice(start, end + 1);
        for (const [m] of del) z(k).delete(m);
        return del.length;
    },
    async zRange(
        k: string,
        start: number,
        stop: number,
        opts: { by: 'rank' | 'score'; reverse?: boolean; limit?: { offset: number; count: number } }
    ) {
        let s = sorted(k);
        if (opts.by === 'score') {
            s = s.filter(([, sc]) => sc >= start && sc <= stop);
            if (opts.reverse) s.reverse();
            if (opts.limit) s = s.slice(opts.limit.offset, opts.limit.offset + opts.limit.count);
        } else {
            if (opts.reverse) s.reverse();
            const end = stop < 0 ? s.length + stop : stop;
            s = s.slice(start, end + 1);
        }
        return s.map(([member, score]) => ({ member, score }));
    },
};

export const comments: { id: string; text: string; runAs?: string }[] = [];
let postCounter = 0;

export const reddit = {
    async getCurrentUsername() {
        return context.username;
    },
    async submitComment(o: { id: string; text: string; runAs?: string }) {
        comments.push(o);
        console.log(`\n--- comment on ${o.id} (${o.runAs ?? 'APP'}) ---\n${o.text}\n`);
        return { id: `t1_${comments.length}` };
    },
    async submitCustomPost(o: { title: string; postData?: Record<string, unknown> }) {
        postCounter++;
        console.log(`[post] ${o.title} ${JSON.stringify(o.postData)}`);
        return { id: `t3_local${postCounter}` };
    },
};

export const scheduler = {};
export type TaskRequest = Record<string, unknown>;
export type TaskResponse = { status: string };
export const createServer = httpCreateServer;
export const getServerPort = () => Number(process.env.PORT ?? 5174);