import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { comments, context, reddit, redis } from './mock-server';
import { api } from '../../src/server/routes/api';
import { buildState, getMe, getPuzzle, getRescueTarget, getStats, KEYS, rescueHalf, submitHalf } from '../../src/server/core/store';
import { buildBoard, cellsInside, loopOf, mulberry32, randomHalf, solveCompletions, type Puzzle } from '../../src/shared/engine';
import { visibleLantern } from '../../src/shared/lantern';
import type { LanternView } from '../../src/shared/api';
import { PlayView } from '../../src/client/views/PlayView';

const halves = (day: number) => {
  const { board } = getPuzzle(day);
  const a = randomHalf(board, mulberry32(day), 1000);
  assert.ok(a, 'fixture must have a legal completable half');
  const b = solveCompletions(board, a, { cap: 1, nodeLimit: 1_200_000 }).sample;
  assert.ok(b);
  return { a, b, board };
};

test('a submitted half waits without revealing a generated partner', async () => {
  const day = 332;
  const { a } = halves(day);
  assert.equal(await submitHalf(day, 'waiting', 'waiting', a), 0);
  const me = await getMe(day, 'waiting');
  assert.equal(me.submitted, true);
  assert.deepEqual(me.path, a);
  assert.equal(me.featured, null);
  assert.deepEqual(me.lanterns, []);
  assert.equal(me.rescuesLeft, 3);
  assert.equal(me.rescuesAvailable, 0);
  assert.equal((await getStats(day)).lanterns, 0);
  assert.deepEqual(await getRescueTarget(day, 'waiting', []), { target: null, left: 3, available: 0 });
});

test('a real match reveals both halves and encloses fireflies but no wasps', async () => {
  const day = 332;
  const { a, b, board } = halves(day);
  assert.equal(await submitHalf(day, 'partner', 'partner', b), 1);
  const me = await getMe(day, 'waiting');
  assert.ok(me.featured);
  assert.deepEqual(me.featured.a.path, a);
  assert.deepEqual(me.featured.b.path, b);
  assert.equal(me.compat, 1);
  const inside = cellsInside(board, loopOf(a, b));
  assert.ok(board.p.fireflies.every((cell) => inside.has(cell)));
  assert.ok(board.p.thorns.every((cell) => !inside.has(cell)));
  assert.equal(me.rescuesAvailable, 0);
  assert.equal((await getRescueTarget(day, 'waiting', [])).target, null);
});

test('rescue availability counts only eligible unmatched players; skipping costs nothing', async () => {
  const day = 331;
  const { a, b } = halves(day);
  await submitHalf(day, 'helper', 'helper', a);
  await submitHalf(day, 'lonely', 'lonely', a);
  const me = await getMe(day, 'helper');
  assert.equal(me.rescuesAvailable, 1);
  const offer = await getRescueTarget(day, 'helper', []);
  assert.equal(offer.target?.id, 'lonely');
  assert.equal(offer.available, 1);
  const skipped = await getRescueTarget(day, 'helper', ['lonely']);
  assert.deepEqual(skipped, { target: null, left: 3, available: 1 });
  await rescueHalf(day, 'helper', 'helper', 'lonely', b);
  const after = await getMe(day, 'helper');
  assert.equal(after.rescuesLeft, 2);
  assert.equal(after.rescuesAvailable, 0);
  assert.equal(after.featured, null, 'helping someone does not complete your original half');
  assert.deepEqual(after.lanterns[0]?.a.path, b, 'rescue display uses the rescue path, not the original submission');
  assert.deepEqual(after.lanterns[0]?.b.path, a);
  assert.equal((await getMe(day, 'lonely')).featured?.b.rescue, true);
  await assert.rejects(rescueHalf(day, 'helper', 'helper', 'lonely', b));
});

test('availability scans beyond the old 60-player pool and excludes missing records and existing pairs', async () => {
  const day = 330;
  const { a } = halves(day);
  await submitHalf(day, 'viewer', 'viewer', a);
  await submitHalf(day, 'zz-eligible', 'eligible', a);
  for (let i = 0; i < 110; i++) {
    await redis.zAdd(KEYS.compat(day), { member: `stale-${i}`, score: 0 });
  }
  assert.equal((await getMe(day, 'viewer')).rescuesAvailable, 1);
  assert.equal((await getRescueTarget(day, 'viewer', [])).target?.id, 'zz-eligible');
  await redis.hSet(KEYS.lanx(day), { 'viewer|zz-eligible': '{}' });
  assert.equal((await getMe(day, 'viewer')).rescuesAvailable, 0);
  assert.equal((await getRescueTarget(day, 'viewer', [])).target, null);
});

test('the rescue allowance is enforced separately from demand', async () => {
  const day = 329;
  const { a, b } = halves(day);
  await submitHalf(day, 'helper', 'helper', a);
  for (let i = 0; i < 4; i++) await submitHalf(day, `target-${i}`, `target-${i}`, a);
  for (let i = 0; i < 3; i++) await rescueHalf(day, 'helper', 'helper', `target-${i}`, b);
  const me = await getMe(day, 'helper');
  assert.equal(me.rescuesLeft, 0);
  assert.equal(me.rescuesAvailable, 0);
  assert.deepEqual(await getRescueTarget(day, 'helper', []), { target: null, left: 0, available: 0 });
  await assert.rejects(rescueHalf(day, 'helper', 'helper', 'target-3', b), /rescued 3 lanterns/);
});

test('a rescue target that found a match cannot consume an allowance', async () => {
  const day = 328;
  const { a, b } = halves(day);
  await submitHalf(day, 'helper', 'helper', a);
  await submitHalf(day, 'target', 'target', a);
  assert.equal((await getRescueTarget(day, 'helper', [])).target?.id, 'target');
  await submitHalf(day, 'new-match', 'new-match', b);
  await assert.rejects(rescueHalf(day, 'helper', 'helper', 'target', b), /found a match/);
  assert.equal((await getMe(day, 'helper')).rescuesLeft, 3);
});

test('legacy Keeper solutions stay hidden on the puzzle, album and personal lantern list', async () => {
  const day = 327;
  const { a, b } = halves(day);
  await submitHalf(day, 'legacy', 'legacy', a);
  const sub = JSON.parse((await redis.hGet(KEYS.subs(day), 'legacy'))!);
  sub.f = { id: 'legacy|keeper', n: 'the Lantern Keeper', p: b, g: false, k: true };
  await redis.hSet(KEYS.subs(day), { legacy: JSON.stringify(sub) });
  await redis.hSet(KEYS.lanx(day), { 'legacy|keeper': JSON.stringify({ a: 'legacy', b: 'keeper', kp: b, g: false }) });
  await redis.zAdd(KEYS.mine(day, 'legacy'), { member: 'legacy|keeper', score: 1 });
  const me = await getMe(day, 'legacy');
  assert.equal(me.featured, null);
  assert.deepEqual(me.lanterns, []);
  assert.equal(me.album.find((entry) => entry.day === day)?.partner, null);
});

test('waiting UI hides the partner and disables rescue despite unused allowance', async () => {
  const day = 326;
  const { a, board } = halves(day);
  await submitHalf(day, 'ui-player', 'ui-player', a);
  const state = await buildState(day, 'ui-player', 'ui-player');
  const html = renderToStaticMarkup(createElement(PlayView, {
    state, board, onState: () => {}, onFestival: () => {},
  }));
  assert.match(html, /Half submitted/);
  assert.match(html, /Waiting for a stranger/);
  assert.match(html, /Your allowance: 3 rescues remaining/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>None available<\/button>/);
  assert.doesNotMatch(html, /class="ll-draw"/);
  assert.doesNotMatch(html, /show one partner|Lantern completed/);

  const { b } = halves(day);
  await submitHalf(day, 'ui-match', 'ui-match', b);
  const matched = renderToStaticMarkup(createElement(PlayView, {
    state: await buildState(day, 'ui-player', 'ui-player'), board, onState: () => {}, onFestival: () => {},
  }));
  assert.match(matched, /Lantern completed/);
  assert.match(matched, /class="ll-draw"/);
});

test('display rejects invalid pairings, wasps inside, and Keeper halves', () => {
  const puzzle: Puzzle = { v: 1, day: 0, theme: 'golden', w: 3, h: 3, a: 4, b: 7,
    fireflies: [3, 4], thorns: [1], golden: [], stones: [], cracks: [], budget: 5 };
  const board = buildBoard(puzzle);
  const match: LanternView = { id: 'match', a: { name: 'a', path: [4, 8, 9, 10, 11, 7] },
    b: { name: 'b', path: [4, 5, 6, 7] }, golden: false, t: 0 };
  assert.ok(visibleLantern(board, match));
  assert.equal(visibleLantern(board, { ...match, b: { name: 'bad', path: [4, 0, 1, 2, 3, 7] } }), null);
  assert.equal(visibleLantern(board, { ...match, b: match.a }), null);
  assert.equal(visibleLantern(board, { ...match, b: { ...match.b, keeper: true } }), null);
});

test('an invalid saved half is hidden with a reload message and cannot be matched or rescued', async () => {
  const day = 325;
  const { a, b, board } = halves(day);
  await submitHalf(day, 'stale-path', 'stale-path', a);
  const sub = JSON.parse((await redis.hGet(KEYS.subs(day), 'stale-path'))!);
  sub.p = a.slice(1); // Simulate a saved path whose start no longer agrees with this board.
  await redis.hSet(KEYS.subs(day), { 'stale-path': JSON.stringify(sub) });
  const state = await buildState(day, 'stale-path', 'stale-path');
  const html = renderToStaticMarkup(createElement(PlayView, {
    state, board, onState: () => {}, onFestival: () => {},
  }));
  assert.match(html, /Saved half does not fit this board/);
  assert.match(html, /Reload puzzle/);
  assert.doesNotMatch(html, /<polyline|Half submitted|Waiting for a stranger/);
  assert.deepEqual(state.me.path, sub.p, 'do not overwrite the saved submission');
  assert.equal(await submitHalf(day, 'valid-player', 'valid-player', b), 0);
  assert.equal((await getRescueTarget(day, 'valid-player', [])).target, null);
  await assert.rejects(rescueHalf(day, 'valid-player', 'valid-player', 'stale-path', b), /does not fit this board/);
});

test('submissions must start at A and reach B', async () => {
  const day = 324;
  const { a } = halves(day);
  await assert.rejects(submitHalf(day, 'wrong-start', 'wrong-start', a.slice(1)), /start at the first anchor/);
  await assert.rejects(submitHalf(day, 'unfinished', 'unfinished', a.slice(0, -1)), /end at the second anchor/);
});

test('a player can only submit one half per puzzle, even if two requests race', async () => {
  const day = 323;
  const { a, b } = halves(day);
  const results = await Promise.allSettled([
    submitHalf(day, 'double', 'double', a),
    submitHalf(day, 'double', 'double', b),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  await assert.rejects(submitHalf(day, 'double', 'double', a), /already submitted/);
  assert.equal((await getStats(day)).players, 1);
});

test('a player can only share their half to the comments once per puzzle', async () => {
  const day = 336; // Enchanted Forest
  const { a } = halves(day);
  await submitHalf(day, 'sharer', 'sharer', a);
  context.userId = 'sharer';
  context.postData = { day };
  try {
    const before = comments.length;
    const share = () => api.request('/share', { method: 'POST' });
    const [first, second] = await Promise.all([share(), share()]);
    assert.deepEqual([first.status, second.status].sort(), [200, 409]);
    assert.equal((await share()).status, 409);
    assert.equal(comments.length, before + 1, 'exactly one comment is posted');
    assert.equal((await getMe(day, 'sharer')).shared, true);
    const text = comments.at(-1)!.text;
    assert.match(text, /🅰️/);
    assert.match(text, /🟧/);
    assert.match(text, /old tree \(blocks the string\)/);
    assert.doesNotMatch(text, /---|\|/, 'no ASCII line art');
  } finally {
    context.userId = undefined;
    context.postData = undefined;
  }
});

test('a failed comment gives the share back so the player can retry', async () => {
  const day = 335; // Frozen Lake, which also draws cracked ice
  const { a } = halves(day);
  await submitHalf(day, 'retry', 'retry', a);
  context.userId = 'retry';
  context.postData = { day };
  const original = reddit.submitComment;
  try {
    reddit.submitComment = async () => {
      throw new Error('reddit is down');
    };
    assert.equal((await api.request('/share', { method: 'POST' })).status, 500);
    assert.equal((await getMe(day, 'retry')).shared, false);
    reddit.submitComment = original;
    assert.equal((await api.request('/share', { method: 'POST' })).status, 200);
    assert.match(comments.at(-1)!.text, /🚫 cracked ice/);
  } finally {
    reddit.submitComment = original;
    context.userId = undefined;
    context.postData = undefined;
  }
});
