import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import type { TaskRequest, TaskResponse } from '@devvit/web/server';
import type { OnAppInstallRequest, TriggerResponse, UiResponse } from '@devvit/web/shared';
import { todayNumber } from '../../shared/themes';
import { KEYS } from '../core/store';
import { ensureDailyPost, postRecap, seedDemo } from '../core/posts';

export const internal = new Hono();

const postUrl = (id: string) =>
    `https://reddit.com/r/${context.subredditName}/comments/${id.replace(/^t3_/, '')}`;

const dayOfCurrentPost = () => {
    const d = (context.postData as { day?: unknown } | undefined)?.day;
    return typeof d === 'number' && Number.isInteger(d) ? d : todayNumber();
};

// ---------------------------------------------------------------- scheduler

/** Runs shortly after midnight UTC: publish today's puzzle and yesterday's recap. */
internal.post('/scheduler/daily', async (c) => {
    await c.req.json<TaskRequest>().catch(() => null);
    const today = todayNumber();
    try {
        const { id } = await ensureDailyPost(today);
        const recapped = await redis.hGet(KEYS.recaps, String(today - 1));
        const hadPost = await redis.hGet(KEYS.posts, String(today - 1));
        if (!recapped && hadPost) await postRecap(today - 1, id);
        return c.json<TaskResponse>({ status: 'ok' }, 200);
    } catch (e) {
        console.error('daily task failed', e);
        return c.json<TaskResponse>({ status: 'error' } as TaskResponse, 500);
    }
});

// ---------------------------------------------------------------- triggers

internal.post('/triggers/on-app-install', async (c) => {
    try {
        await c.req.json<OnAppInstallRequest>().catch(() => null);
        const { id } = await ensureDailyPost(todayNumber());
        return c.json<TriggerResponse>({ status: 'success', message: `Daily post ${id}` }, 200);
    } catch (e) {
        console.error('install trigger failed', e);
        return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
    }
});

// ---------------------------------------------------------------- mod menu

internal.post('/menu/post-today', async (c) => {
    try {
        const { id, created } = await ensureDailyPost(todayNumber());
        return c.json<UiResponse>(
            created ? { navigateTo: postUrl(id) } : { showToast: "Today's puzzle is already posted.", navigateTo: postUrl(id) },
            200
        );
    } catch (e) {
        console.error(e);
        return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
    }
});

internal.post('/menu/post-new', async (c) => {
    try {
        const { id } = await ensureDailyPost(todayNumber(), { force: true });
        return c.json<UiResponse>({ navigateTo: postUrl(id) }, 200);
    } catch (e) {
        console.error(e);
        return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
    }
});

internal.post('/menu/recap', async (c) => {
    try {
        const day = dayOfCurrentPost();
        await postRecap(day);
        return c.json<UiResponse>({ showToast: `Posted the festival recap for #${day}` }, 200);
    } catch (e) {
        console.error(e);
        return c.json<UiResponse>({ showToast: 'Failed to post recap' }, 400);
    }
});

internal.post('/menu/seed', async (c) => {
    try {
        const day = dayOfCurrentPost();
        const n = await seedDemo(day, 8);
        return c.json<UiResponse>({ showToast: `Added ${n} demo wanderers to #${day}` }, 200);
    } catch (e) {
        console.error(e);
        return c.json<UiResponse>({ showToast: 'Failed to add demo wanderers' }, 400);
    }
});