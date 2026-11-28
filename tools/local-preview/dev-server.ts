/**
 * Local preview: runs the real Hono API routes against in-memory mocks and
 * serves the built client. Not used by Devvit.
 */
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { api } from '../../src/server/routes/api';
import { internal } from '../../src/server/routes/internal';
import { context, getServerPort } from './mock-server';

const root = join(process.cwd(), 'tools', 'local-preview', '.out', 'client');
const types: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.map': 'application/json',
};

const app = new Hono();

app.use('*', async (c, next) => {
    const cookies = Object.fromEntries(
        (c.req.header('cookie') ?? '')
            .split(';')
            .map((s) => s.trim().split('='))
            .filter((p) => p.length === 2)
            .map(([k, v]) => [k!, decodeURIComponent(v!)])
    );
    const u = cookies.mockuser;
    context.userId = u ? `t2_${u}` : undefined;
    context.username = u || undefined;
    context.postData = cookies.mockday ? { day: Number(cookies.mockday) } : undefined;
    await next();
});

app.route('/api', api);
app.route('/internal', internal);

app.get('*', async (c) => {
    const p = normalize(c.req.path === '/' ? '/splash.html' : c.req.path).replace(/^([/\\])+/, '');
    if (p.includes('..')) return c.text('no', 400);
    try {
        const body = await readFile(join(root, p));
        return c.body(body, 200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' });
    } catch {
        return c.text('not found', 404);
    }
});

serve({ fetch: app.fetch, port: getServerPort() });
console.log(`LanternLink local preview on http://localhost:${getServerPort()}/splash.html?u=alice`);