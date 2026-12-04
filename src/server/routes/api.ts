import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
    ErrorResponse,
    RescueRequest,
    RescueResponse,
    RescueTargetResponse,
    ShareResponse,
    StateResponse,
    SubmitRequest,
    SubmitResponse,
} from '../../shared/api';
import { todayNumber } from '../../shared/themes';
import {
    GameError,
    buildState,
    claimShare,
    getRescueTarget,
    getSub,
    releaseShare,
    rescueHalf,
    submitHalf,
} from '../core/store';
import { shareText } from '../core/posts';

export const api = new Hono();

/** The puzzle day for the current post (falls back to today for posts without data). */
const currentDay = (): number => {
    const d = (context.postData as { day?: unknown } | undefined)?.day;
    const today = todayNumber();
    if (typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= today) return d;
    return today;
};

const username = async (): Promise<string | null> => {
    if (!context.userId) return null;
    return context.username ?? (await reddit.getCurrentUsername()) ?? null;
};

const fail = (message: string): ErrorResponse => ({ type: 'error', message });

api.get('/state', async (c) => {
    try {
        const day = currentDay();
        const state = await buildState(day, context.userId, await username());
        return c.json<StateResponse>(state);
    } catch (e) {
        console.error('state failed', e);
        return c.json(fail('The lanterns flickered. Please try again.'), 500);
    }
});

api.post('/submit', async (c) => {
    const uid = context.userId;
    if (!uid) return c.json(fail('Log in to light a lantern.'), 401);
    let body: SubmitRequest;
    try {
        body = await c.req.json<SubmitRequest>();
    } catch {
        return c.json(fail('Bad request.'), 400);
    }
    if (!Array.isArray(body?.path) || body.path.length > 200) {
        return c.json(fail('Bad path.'), 400);
    }
    try {
        const day = currentDay();
        const name = (await username()) ?? 'someone';
        const matchedNow = await submitHalf(day, uid, name, body.path.map(Number));
        const state = await buildState(day, uid, name);
        return c.json<SubmitResponse>({ type: 'submit', state, matchedNow });
    } catch (e) {
        if (e instanceof GameError) return c.json(fail(e.message), e.status);
        console.error('submit failed', e);
        return c.json(fail('Something went wrong while lighting your lantern.'), 500);
    }
});

api.get('/rescue', async (c) => {
    const uid = context.userId;
    if (!uid) return c.json(fail('Log in to rescue lanterns.'), 401);
    const skip = (c.req.query('skip') ?? '').split(',').filter(Boolean).slice(0, 50);
    try {
        const result = await getRescueTarget(currentDay(), uid, skip);
        return c.json<RescueTargetResponse>({ type: 'rescue-target', ...result });
    } catch (e) {
        if (e instanceof GameError) return c.json(fail(e.message), e.status);
        console.error('rescue target failed', e);
        return c.json(fail('Could not find a lonely lantern.'), 500);
    }
});

api.post('/rescue', async (c) => {
    const uid = context.userId;
    if (!uid) return c.json(fail('Log in to rescue lanterns.'), 401);
    let body: RescueRequest;
    try {
        body = await c.req.json<RescueRequest>();
    } catch {
        return c.json(fail('Bad request.'), 400);
    }
    if (typeof body?.target !== 'string' || !Array.isArray(body.path) || body.path.length > 200) {
        return c.json(fail('Bad request.'), 400);
    }
    try {
        const day = currentDay();
        const name = (await username()) ?? 'someone';
        const r = await rescueHalf(day, uid, name, body.target, body.path.map(Number));
        const state = await buildState(day, uid, name);
        return c.json<RescueResponse>({ type: 'rescued', state, targetName: r.targetName, golden: r.golden });
    } catch (e) {
        if (e instanceof GameError) return c.json(fail(e.message), e.status);
        console.error('rescue failed', e);
        return c.json(fail('Something went wrong during the rescue.'), 500);
    }
});

api.post('/share', async (c) => {
    const uid = context.userId;
    const postId = context.postId;
    if (!uid || !postId) return c.json(fail('Log in to share.'), 401);
    const day = currentDay();
    const sub = await getSub(day, uid);
    if (!sub) return c.json(fail('Light your lantern first.'), 400);
    // one comment per player per puzzle, claimed atomically so double taps can't post twice
    if (!(await claimShare(day, uid))) {
        return c.json(fail('You already shared your lantern for this puzzle.'), 409);
    }
    try {
        const state = await buildState(day, uid, sub.u);
        const text = shareText(day, sub.u, sub.p, state.me.compat);
        try {
            await reddit.submitComment({ id: postId, text, runAs: 'USER' });
        } catch (e) {
            console.error('share as user failed, falling back to app', e);
            await reddit.submitComment({ id: postId, text });
        }
        return c.json<ShareResponse>({ type: 'share', ok: true, message: 'Shared to the comments!' });
    } catch (e) {
        console.error('share failed', e);
        await releaseShare(day, uid).catch((e2) => console.error('release share failed', e2));
        return c.json(fail('Could not post your comment.'), 500);
    }
});
