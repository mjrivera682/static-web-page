import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAbandonWatcher } from '../../demos/invex-solicitud-tdc/js/abandon-watcher.js';

function setup({ step = 1, onPageExit = true, fail = false } = {}) {
  let t = 0;
  const state = { step, calls: [] };
  const w = createAbandonWatcher({
    inactivityMs: 90_000,
    onPageExit,
    eligibleStep: () => state.step,
    onAbandon: async (reason) => { state.calls.push([reason, state.step]); if (fail) throw new Error('x'); },
    now: () => t,
  });
  return { w, state, advance: (ms) => { t += ms; } };
}

test('inactivity: fires once after the window, not before', async () => {
  const { w, state, advance } = setup();
  advance(89_000);
  assert.equal(await w.tick(), false);
  assert.equal(w.remainingMs(), 1_000);
  advance(1_000);
  assert.equal(await w.tick(), true);
  advance(200_000);
  assert.equal(await w.tick(), false, 'only once per pending step');
  assert.deepEqual(state.calls, [['inactividad', 1]]);
  assert.equal(w.remainingMs(), null);
});

test('interaction resets the inactivity window', async () => {
  const { w, state, advance } = setup();
  advance(80_000);
  w.activity();
  advance(80_000);
  assert.equal(await w.tick(), false);
  assert.equal(state.calls.length, 0);
});

test('a new completed step re-arms detection', async () => {
  const { w, state, advance } = setup();
  advance(90_000);
  await w.tick();
  state.step = 2;
  w.activity();
  advance(90_000);
  assert.equal(await w.tick(), true);
  assert.deepEqual(state.calls, [['inactividad', 1], ['inactividad', 2]]);
});

test('page exit fires immediately; disabled by config; not after the step was already reported', async () => {
  const a = setup();
  assert.equal(await a.w.pageExit(), true);
  assert.equal(await a.w.pageExit(), false);
  assert.deepEqual(a.state.calls, [['salida', 1]]);

  const b = setup({ onPageExit: false });
  assert.equal(await b.w.pageExit(), false);

  const c = setup();
  c.w.markSent(1); // presenter button already sent it
  assert.equal(await c.w.pageExit(), false);
  c.advance(90_000);
  assert.equal(await c.w.tick(), false);
  assert.equal(c.state.calls.length, 0);
});

test('not eligible (no identity, completed or visual mode) → never fires', async () => {
  const { w, state, advance } = setup({ step: null });
  advance(500_000);
  assert.equal(await w.tick(), false);
  assert.equal(await w.pageExit(), false);
  assert.equal(w.remainingMs(), null);
  assert.equal(state.calls.length, 0);
});

test('a failed send is not marked: a later trigger retries', async () => {
  const { w, state, advance } = setup({ fail: true });
  advance(90_000);
  assert.equal(await w.tick(), false);
  assert.equal(await w.pageExit(), false);
  assert.equal(state.calls.length, 2);
});
