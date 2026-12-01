import { context, reddit, redis } from '@devvit/web/server';
import { RARITY_LABEL, mulberry32, randomHalf, rarityOf, type Path, type Puzzle } from '../../shared/engine';
import { formatDay, themeForDay } from '../../shared/themes';
import {
    KEYS,
    getLeaders,
    getPuzzle,
    getRare,
    getStats,
    submitHalf,
} from './store';

const titleFor = (day: number) => {
    const t = themeForDay(day);
    return `🏮 LanternLink #${day} · ${t.name}: draw half a lantern, a stranger draws the rest`;
};

/** Create the daily post for `day` once per subreddit (idempotent). */
export const ensureDailyPost = async (
    day: number,
    opts: { force?: boolean } = {}
): Promise<{ id: string; created: boolean }> => {
    const field = String(day);
    const existing = await redis.hGet(KEYS.posts, field);
    if (existing && existing !== 'pending' && !opts.force) return { id: existing, created: false };
    if (!opts.force) {
        const locked = await redis.hSetNX(KEYS.posts, field, 'pending');
        if (!locked) {
            const now = await redis.hGet(KEYS.posts, field);
            if (now && now !== 'pending') return { id: now, created: false };
        }
    }
    const theme = themeForDay(day);
    try {
        const post = await reddit.submitCustomPost({
            subredditName: context.subredditName,
            title: titleFor(day),
            entry: 'default',
            postData: { day },
            styles: {
                backgroundColor: '#0B1026FF',
                backgroundColorDark: '#0B1026FF',
            },
            textFallback: {
                text:
                    `LanternLink #${day} (${theme.name}). Draw half of a lantern's boundary between two anchors. ` +
                    `Another Redditor draws the other half; when both halves fit, the fireflies are trapped in a glowing lantern. ` +
                    `Open this post in the Reddit app or new Reddit to play.`,
            },
        });
        await redis.hSet(KEYS.posts, { [field]: post.id });
        return { id: post.id, created: true };
    } catch (e) {
        await redis.hDel(KEYS.posts, [field]);
        throw e;
    }
};

// ------------------------------------------------------------------ text art

/** Small monospace picture of a half on the board, for comments. */
export const asciiHalf = (puzzle: Puzzle, path: Path): string => {
    const { w, h } = puzzle;
    const cols = w + 1;
    const onPath = new Set(path);
    const edges = new Set<string>();
    for (let i = 1; i < path.length; i++) {
        const u = Math.min(path[i - 1]!, path[i]!);
        const v = Math.max(path[i - 1]!, path[i]!);
        edges.add(`${u}-${v}`);
    }
    const ff = new Set(puzzle.fireflies);
    const th = new Set(puzzle.thorns);
    const gold = new Set(puzzle.golden);
    const stones = new Set(puzzle.stones);
    const lines: string[] = [];
    for (let y = 0; y <= h; y++) {
        let row = '';
        for (let x = 0; x <= w; x++) {
            const id = y * cols + x;
            const vch =
                id === puzzle.a ? 'A' : id === puzzle.b ? 'B' : stones.has(id) ? '#' : onPath.has(id) ? 'o' : '.';
            row += vch;
            if (x < w) row += edges.has(`${id}-${id + 1}`) ? '---' : '   ';
        }
        lines.push(row);
        if (y < h) {
            let mid = '';
            for (let x = 0; x <= w; x++) {
                const id = y * cols + x;
                mid += edges.has(`${id}-${id + cols}`) ? '|' : ' ';
                if (x < w) {
                    const c = y * w + x;
                    mid += ff.has(c) ? ' * ' : gold.has(c) ? ' $ ' : th.has(c) ? ' x ' : '   ';
                }
            }
            lines.push(mid);
        }
    }
    return lines.map((l) => `    ${l}`).join('\n');
};

export const shareText = (day: number, username: string, path: Path, compat: number) => {
    const { puzzle } = getPuzzle(day);
    const theme = themeForDay(day);
    const rarity = rarityOf(compat);
    const who =
        compat === 0
            ? 'No stranger has matched it yet. Can you complete it?'
            : compat === 1
                ? 'Exactly **one** stranger completed it. A rare connection!'
                : `**${compat} strangers** have completed it so far (${RARITY_LABEL[rarity]}).`;
    return (
        `🏮 **u/${username} ${compat > 0 ? 'lit a lantern' : 'submitted a half'} on LanternLink #${day} (${theme.name})**\n\n` +
        `${who}\n\n` +
        `${asciiHalf(puzzle, path)}\n\n` +
        `^(* firefly · ${puzzle.golden.length ? '$ golden firefly · ' : ''}x ${theme.thornName} · # ${theme.stoneName} · A/B anchors)`
    );
};

// ------------------------------------------------------------------ recap

export const recapText = async (day: number) => {
    const theme = themeForDay(day);
    const [stats, leaders, rare] = await Promise.all([getStats(day), getLeaders(day), getRare(day)]);
    const lines = [
        `🎆 **Lantern Festival recap: LanternLink #${day} (${theme.name}, ${formatDay(day)})**`,
        '',
        `| | |`,
        `|:--|--:|`,
        `| 🏮 Lanterns lit | **${stats.lanterns}** |`,
        `| 🧑‍🤝‍🧑 Players | **${stats.players}** |`,
        `| 🔗 Stranger connections | **${stats.strangers}** |`,
    ];
    if (stats.rescues) lines.push(`| 🛟 Lonely lanterns rescued | **${stats.rescues}** |`);
    if (stats.golden) lines.push(`| ✨ Golden lanterns | **${stats.golden}** |`);
    lines.push('');
    const top = leaders[0];
    if (top) lines.push(`🌟 **Master connector:** u/${top.name}, whose half fit **${top.compat}** strangers.`, '');
    const r = rare[0];
    if (r) lines.push(`💎 **Rarest lantern:** u/${r.name} found a half that only *one* stranger could complete.`, '');
    if (!top && !r) lines.push('The sky stayed quiet. Be the first to light a lantern today!');
    lines.push('', 'Share your strategy below: did you go versatile, or hunt for a rare connection?');
    return lines.join('\n');
};

/** Post the recap for `day` on that day's post (and announce it on `today`'s post). */
export const postRecap = async (day: number, todayPostId?: string) => {
    const field = String(day);
    const postId = await redis.hGet(KEYS.posts, field);
    const text = await recapText(day);
    if (postId && postId.startsWith('t3_')) {
        await reddit.submitComment({ id: postId as `t3_${string}`, text });
    }
    if (todayPostId && todayPostId.startsWith('t3_')) {
        await reddit.submitComment({
            id: todayPostId as `t3_${string}`,
            text: `${text}\n\n*A new puzzle is up. Light today's lantern above!*`,
        });
    }
    await redis.hSet(KEYS.recaps, { [field]: String(Date.now()) });
};

// ------------------------------------------------------------------ demo

const DEMO_NAMES = [
    'moth_whisperer',
    'paper_crane',
    'night_gardener',
    'quiet_comet',
    'lamplighter_42',
    'firefly_fan',
    'dusk_walker',
    'silk_lantern',
    'river_of_stars',
    'tea_and_glow',
];

/** Adds demo wanderers (clearly marked as demo) so a fresh install can show matching. */
export const seedDemo = async (day: number, count = 8) => {
    const { board } = getPuzzle(day);
    const rng = mulberry32((Date.now() & 0xffffffff) >>> 0);
    let added = 0;
    for (let i = 0; i < count * 3 && added < count; i++) {
        const path = randomHalf(board, rng);
        if (!path) continue;
        const name = DEMO_NAMES[Math.floor(rng() * DEMO_NAMES.length)]!;
        const uid = `demo_${name}_${Math.floor(rng() * 1e6)}`;
        try {
            await submitHalf(day, uid, `${name} (demo)`, path, { demo: true });
            added++;
        } catch {
            // ignore an occasional unsolvable random half
        }
    }
    return added;
};
