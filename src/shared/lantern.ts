import type { LanternView } from './api';
import { complete, pathMask, validateHalf, type Board } from './engine';

/** Saved paths must belong to this board and form a real, valid player match. */
export const visibleLantern = (board: Board, lantern: LanternView | null): LanternView | null => {
    if (!lantern || lantern.a.keeper || lantern.b.keeper) return null;
    const a = lantern.a.path;
    const b = lantern.b.path;
    if (validateHalf(board, a) || validateHalf(board, b)) return null;
    const result = complete(board, a, pathMask(board, a), b, pathMask(board, b));
    return result.ok ? { ...lantern, golden: result.golden } : null;
};
