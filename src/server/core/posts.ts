import { context, reddit, redis } from '@devvit/web/server';
import { RARITY_LABEL, edgeKey, mulberry32, randomHalf, rarityOf, type Path, type Puzzle } from '../../shared/engine';
import { THEMES, formatDay, themeForDay, type ThemeId } from '../../shared/themes';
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

// ------------------------------------------------------------------ emoji art

/** Emoji for each theme's blocking dot (the in-game board draws them as shapes). */
const STONE_EMOJI: Record<ThemeId, string> = {
    festival: '🏯',
    garden: '🪨',
    frozen: '⛄',
    forest: '🌲',
    underwater: '🪸',
    shores: '🪨',
    golden: '🪨',
};

const E = {
    string: '🟧',
    dot: '▫️',
    empty: '⬛',
    firefly: '🟡',
    golden: '⭐',
    crack: '🚫',
    a: '🅰️',
    b: '🅱️',
};

/**
 * Picture of a half on the board, drawn with emoji so it reads like the game:
 * dots on a dark sky, the player's string in orange, fireflies and hazards in the squares between.
 * The grid is twice the board's resolution: even/even slots are dots, odd/odd slots are squares,
 * and the slots in between are the connections a string can run along.
 */
export const emojiHalf = (puzzle: Puzzle, path: Path): string => {
    const { w, h } = puzzle;
    const cols = w + 1;
    const V = cols * (h + 1);
    const theme = THEMES[puzzle.theme];
    const onPath = new Set(path);
    const edges = new Set<number>();
    for (let i = 1; i < path.length; i++) edges.add(edgeKey(V, path[i - 1]!, path[i]!));
    const cracks = new Set(puzzle.cracks);
    const ff = new Set(puzzle.fireflies);
    const th = new Set(puzzle.thorns);
    const gold = new Set(puzzle.golden);
    const stones = new Set(puzzle.stones);

    const dot = (id: number) =>
        id === puzzle.a
            ? E.a
            : id === puzzle.b
                ? E.b
                : stones.has(id)
                    ? STONE_EMOJI[puzzle.theme]
                    : onPath.has(id)
                        ? E.string
                        : E.dot;
    const link = (u: number, v: number) => {
        const k = edgeKey(V, u, v);
        return edges.has(k) ? E.string : cracks.has(k) ? E.crack : E.empty;
    };
    const square = (c: number) =>
        ff.has(c) ? E.firefly : gold.has(c) ? E.golden : th.has(c) ? theme.thornEmoji : E.empty;

    const rows: string[] = [];
    for (let y = 0; y <= h; y++) {
        let row = '';
        for (let x = 0; x <= w; x++) {
            const id = y * cols + x;
            row += dot(id);
            if (x < w) row += link(id, id + 1);
        }
        rows.push(row);
        if (y < h) {
            let mid = '';
            for (let x = 0; x <= w; x++) {
                const id = y * cols + x;
                mid += link(id, id + cols);
                if (x < w) mid += square(y * w + x);
            }
            rows.push(mid);
        }
    }
    // two trailing spaces = a line break without a paragraph gap in Reddit markdown
    return rows.join('  \n');
};

/** One-line key for the emoji picture, naming only what is on today's board. */
const emojiLegend = (puzzle: Puzzle, username: string) => {
    const theme = THEMES[puzzle.theme];
    const parts = [
        `${E.string} u/${username}'s string, ${E.a} to ${E.b}`,
        `${E.firefly} firefly (goes inside)`,
    ];
    if (puzzle.golden.length) parts.push(`${E.golden} golden firefly (optional bonus)`);
    if (puzzle.thorns.length) parts.push(`${theme.thornEmoji} ${theme.thornName} (stays outside)`);
    if (puzzle.stones.length) parts.push(`${STONE_EMOJI[puzzle.theme]} ${theme.stoneName} (blocks the string)`);
    if (puzzle.cracks.length) parts.push(`${E.crack} cracked ice (blocks that link)`);
    return parts.join(' · ');
};

export const shareText = (day: number, username: string, path: Path, compat: number) => {
    const { puzzle } = getPuzzle(day);
    const theme = themeForDay(day);
    const rarity = rarityOf(compat);
    const who =
        compat === 0
            ? 'No stranger has matched it yet. Could your half be the one that fits?'
            : compat === 1
                ? 'Exactly **one** stranger completed it. A rare connection!'
                : `**${compat} strangers** have completed it so far (${RARITY_LABEL[rarity]}).`;
    return [
        `🏮 **u/${username} ${compat > 0 ? 'lit a lantern' : 'drew half a lantern'} on LanternLink #${day} (${theme.name})**`,
        who,
        emojiHalf(puzzle, path),
        emojiLegend(puzzle, username),
        `*How to match: open the post above and draw your own string from ${E.a} to ${E.b} on the other side. ` +
            `If the two strings close into a lantern around every firefly without touching, you light it together.*`,
    ].join('\n\n');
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
