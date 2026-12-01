export type ThemeId =
    | 'garden'
    | 'frozen'
    | 'forest'
    | 'underwater'
    | 'shores'
    | 'golden'
    | 'festival';

export type Theme = {
    id: ThemeId;
    name: string;
    weekday: string;
    blurb: string;
    /** The special rule for the day, shown in the HUD. */
    rule: string;
    /** Visual tokens used by the SVG board. */
    sky: [string, string];
    grid: string;
    dot: string;
    glow: string;
    thornName: string;
    thornEmoji: string;
    stoneName: string;
    /** Generation parameters. */
    size: number;
    regionFrac: [number, number];
    fireflies: number;
    thorns: number;
    stones: number;
    cracks: number;
    golden: number;
    slack: number;
};

// Index = UTC weekday (0 = Sunday).
export const THEMES: Record<ThemeId, Theme> = {
    festival: {
        id: 'festival',
        name: 'Mega Lantern Festival',
        weekday: 'Sunday',
        blurb: 'A bigger sky for the whole community. Draw long, draw bold.',
        rule: 'Bigger map, longer budget',
        sky: ['#140b2e', '#3a1650'],
        grid: '#5b3d86',
        dot: '#c9a6ff',
        glow: '#ffb35c',
        thornName: 'storm moth',
        thornEmoji: '🦋',
        stoneName: 'pagoda',
        size: 8,
        regionFrac: [0.3, 0.42],
        fireflies: 6,
        thorns: 8,
        stones: 3,
        cracks: 0,
        golden: 0,
        slack: 1,
    },
    garden: {
        id: 'garden',
        name: 'Firefly Garden',
        weekday: 'Monday',
        blurb: 'The classic garden. Fireflies in, nettles out.',
        rule: 'Classic rules',
        sky: ['#0b1026', '#1d2a55'],
        grid: '#33427a',
        dot: '#8fa3e8',
        glow: '#ffd36b',
        thornName: 'nettle',
        thornEmoji: '🌵',
        stoneName: 'stone',
        size: 6,
        regionFrac: [0.3, 0.42],
        fireflies: 4,
        thorns: 5,
        stones: 2,
        cracks: 0,
        golden: 0,
        slack: 1,
    },
    frozen: {
        id: 'frozen',
        name: 'Frozen Lake',
        weekday: 'Tuesday',
        blurb: 'Draw around cracked connections. Keep ice spikes outside your lantern.',
        rule: 'Cracked ice blocks connections between dots; ice spikes must stay outside the lantern',
        sky: ['#06182a', '#0f3b5a'],
        grid: '#2b6a8f',
        dot: '#9fe3ff',
        glow: '#bff4ff',
        thornName: 'ice spike',
        thornEmoji: '🧊',
        stoneName: 'snowdrift',
        size: 6,
        regionFrac: [0.3, 0.42],
        fireflies: 4,
        thorns: 4,
        stones: 1,
        cracks: 7,
        golden: 0,
        slack: 1,
    },
    forest: {
        id: 'forest',
        name: 'Enchanted Forest',
        weekday: 'Wednesday',
        blurb: 'Old trees crowd the path and will-o-wisps lurk nearby.',
        rule: 'Dense trees block more paths',
        sky: ['#07140f', '#16352a'],
        grid: '#2c5c47',
        dot: '#8fe0b8',
        glow: '#d6ff8f',
        thornName: 'will-o-wisp',
        thornEmoji: '👻',
        stoneName: 'old tree',
        size: 6,
        regionFrac: [0.3, 0.42],
        fireflies: 4,
        thorns: 4,
        stones: 5,
        cracks: 0,
        golden: 0,
        slack: 1,
    },
    underwater: {
        id: 'underwater',
        name: 'Underwater Lanterns',
        weekday: 'Thursday',
        blurb: 'Glowing plankton drift in the deep. Keep the jellyfish out.',
        rule: 'Tighter string budget',
        sky: ['#03121f', '#06324a'],
        grid: '#13597a',
        dot: '#6fe7ff',
        glow: '#7dffe0',
        thornName: 'jellyfish',
        thornEmoji: '🪼',
        stoneName: 'coral',
        size: 6,
        regionFrac: [0.3, 0.42],
        fireflies: 5,
        thorns: 5,
        stones: 2,
        cracks: 0,
        golden: 0,
        slack: 1,
    },
    shores: {
        id: 'shores',
        name: 'Twin Shores',
        weekday: 'Friday',
        blurb: 'The anchors sit on far shores. Long strings, wide lanterns.',
        rule: 'Anchors far apart, larger map',
        sky: ['#120f24', '#2d2350'],
        grid: '#4a3f7d',
        dot: '#b6a8ff',
        glow: '#ff9fd2',
        thornName: 'sea urchin',
        thornEmoji: '🦔',
        stoneName: 'rock',
        size: 7,
        regionFrac: [0.3, 0.42],
        fireflies: 5,
        thorns: 6,
        stones: 3,
        cracks: 0,
        golden: 0,
        slack: 1,
    },
    golden: {
        id: 'golden',
        name: 'Golden Fireflies',
        weekday: 'Saturday',
        blurb: 'A rare golden firefly appears. Catch it together for a golden lantern.',
        rule: 'Optional golden firefly = golden lantern',
        sky: ['#1a1005', '#3d2608'],
        grid: '#6b4a1c',
        dot: '#ffd98a',
        glow: '#ffc533',
        thornName: 'wasp',
        thornEmoji: '🐝',
        stoneName: 'stone',
        size: 6,
        regionFrac: [0.3, 0.42],
        fireflies: 4,
        thorns: 4,
        stones: 2,
        cracks: 0,
        golden: 1,
        slack: 2,
    },
};

const BY_WEEKDAY: ThemeId[] = [
    'festival',
    'garden',
    'frozen',
    'forest',
    'underwater',
    'shores',
    'golden',
];

/** Day 1 is 2026-01-01 (UTC). */
export const EPOCH_MS = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;

export const dayFromDate = (ms: number): number =>
    Math.floor((ms - EPOCH_MS) / DAY_MS) + 1;

export const todayNumber = (): number => dayFromDate(Date.now());

export const dateOfDay = (day: number): Date =>
    new Date(EPOCH_MS + (day - 1) * DAY_MS);

export const themeForDay = (day: number): Theme => {
    const weekday = dateOfDay(day).getUTCDay();
    const id = BY_WEEKDAY[weekday] ?? 'garden';
    return THEMES[id];
};

export const formatDay = (day: number): string =>
    dateOfDay(day).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
    });
