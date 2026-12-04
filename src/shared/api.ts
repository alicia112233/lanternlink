import type { Path, Puzzle, Rarity } from './engine';
import type { ThemeId } from './themes';

export type Half = {
    name: string;
    path: Path;
    /** true when the half was drawn by the Lantern Keeper (the in-game guide) */
    keeper?: boolean;
    /** true when this half was drawn as a rescue of a lonely lantern */
    rescue?: boolean;
    demo?: boolean;
};

export type LanternView = {
    id: string;
    a: Half;
    b: Half;
    golden: boolean;
    t: number;
};

export type AlbumEntry = {
    day: number;
    theme: ThemeId;
    compat: number;
    golden: boolean;
    path: Path;
    partner: Path | null;
    puzzle: Puzzle;
};

export type MyState = {
    submitted: boolean;
    path: Path | null;
    compat: number;
    /** strangers who completed your lantern since you last looked */
    newSince: number;
    rarity: Rarity;
    featured: LanternView | null;
    lanterns: LanternView[];
    streak: number;
    bestStreak: number;
    totalLanterns: number;
    album: AlbumEntry[];
    rescuesLeft: number;
    /** Unmatched strangers this player can currently help; separate from their allowance. */
    rescuesAvailable: number;
    rescuesTotal: number;
    /** true once the player has posted their half to the comments for this puzzle */
    shared: boolean;
};

export type Stats = {
    players: number;
    lanterns: number;
    strangers: number;
    golden: number;
    rescues: number;
};

export type Leader = {
    name: string;
    compat: number;
    path: Path;
};

export type StateResponse = {
    type: 'state';
    day: number;
    today: number;
    puzzle: Puzzle;
    username: string | null;
    me: MyState;
    stats: Stats;
    festival: LanternView[];
    leaders: Leader[];
    rare: Leader[];
};

export type SubmitRequest = { path: Path };

export type SubmitResponse = {
    type: 'submit';
    state: StateResponse;
    /** how many strangers you connected with right now */
    matchedNow: number;
};

export type RescueTarget = {
    id: string;
    name: string;
    path: Path;
    /** how many strangers already fit this half */
    compat: number;
    /** how many halves are still waiting for a first match */
    lonely: number;
};

export type RescueTargetResponse = { type: 'rescue-target'; target: RescueTarget | null; left: number; available: number };

export type RescueRequest = { target: string; path: Path };

export type RescueResponse = {
    type: 'rescued';
    state: StateResponse;
    targetName: string;
    golden: boolean;
};

export type ShareResponse = { type: 'share'; ok: boolean; message: string };

export type ErrorResponse = { type: 'error'; message: string };
