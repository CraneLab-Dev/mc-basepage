import test from 'node:test';
import assert from 'node:assert/strict';
import { openDoor, gamePage, ANSWER_STEPS, QUESTION_STEPS } from '../door.js';

const local = { address: '192.168.1.20', port: 4060 };
const outside = { address: '203.0.113.7', port: 4060 };
const LOCAL_PAGE = 'http://192.168.1.20:4060/?from=web#1abc';
const PUBLIC_PAGE = 'http://203.0.113.7:4060/?from=web#1abc';

// One run. ask: 'yes', 'no' or a step (it answers then, 'no' with refuses), nothing: never. permission: a value, or
// one by step. Returns what happened and how many steps it took.
async function run({ local: at = local, public: out = null, ask, refuses = false, permission = null, alive = false }) {
  let steps = 0, answer = null, said = [], end = null;
  await openDoor({
    fragment: { local: at, public: out }, hash: '1abc',
    ask: () => new Promise((yes, no) => { answer = refuses ? no : yes; if (ask === 'yes') yes(); if (ask === 'no') no(new TypeError('blocked')); }),
    alive: async () => alive,
    permission: async () => typeof permission === 'function' ? permission(steps) : permission,
    say: what => said.push(what),
    start: () => { assert.equal(end, null); end = 'start'; },
    go: url => { assert.equal(end, null); end = url; },
    // Time runs at once, but after what is already settled.
    sleep: async () => { steps++; if (steps === ask) answer(); await new Promise(done => setImmediate(done)); },
  });
  return { end, said, steps };
}

test('a game that answers: this page connects', async () => {
  assert.deepEqual(await run({ ask: 'yes', permission: 'granted' }).then(r => [r.end, r.said]), ['start', []]);
  assert.equal((await run({ ask: 'yes', public: outside })).end, 'start');
});

test('a browser that refuses the call (older Chrome, Firefox, Safari) goes to the page of the game', async () => {
  assert.deepEqual(await run({ ask: 'no' }).then(r => [r.end, r.said]), [LOCAL_PAGE, ['leaving']]);
  assert.equal((await run({ ask: 'no', public: outside })).end, PUBLIC_PAGE);
});

test('the player refuses the permission, or closes the question', async () => {
  assert.equal((await run({ ask: 'no', permission: 'denied' })).end, LOCAL_PAGE);
  assert.equal((await run({ ask: 3, refuses: true, permission: 'prompt' })).end, LOCAL_PAGE);
});

test('refused before any question could be answered: nobody is there, and this page tells', async () => {
  assert.equal((await run({ ask: 'no', permission: 'prompt' })).end, 'start');
  assert.equal((await run({ ask: 'no', permission: 'prompt', public: outside })).end, PUBLIC_PAGE);
});

test('it waits while the question is open, says so once, and connects when the player accepts', async () => {
  const late = ANSWER_STEPS + 12;
  const run1 = await run({ ask: late, permission: step => step < late ? 'prompt' : 'granted' });
  assert.deepEqual([run1.end, run1.said], ['start', ['permission']]);
});

test('a question nobody answers has an end', async () => {
  const inside = await run({ permission: 'prompt' });
  assert.deepEqual([inside.end, inside.steps], ['start', QUESTION_STEPS]);
  assert.equal((await run({ permission: 'prompt', public: outside })).end, PUBLIC_PAGE);
});

test('allowed, and no game there: this page tells, unless there is a public address to try', async () => {
  assert.equal((await run({ ask: 'no', permission: 'granted' })).end, 'start');
  assert.equal((await run({ ask: 'no', permission: 'granted', public: outside })).end, PUBLIC_PAGE);
  const silent = await run({ permission: 'granted' });
  assert.deepEqual([silent.end, silent.steps], ['start', ANSWER_STEPS]);
  assert.equal((await run({ permission: 'granted', public: outside })).end, PUBLIC_PAGE);
});

test('allowed, and a game that does not take this page (an older SDK): to its own page', async () => {
  assert.equal((await run({ ask: 'no', permission: 'granted', alive: true })).end, LOCAL_PAGE);
});

test('a code with the public address alone goes there without asking', async () => {
  assert.deepEqual(await run({ local: null, public: outside, ask: 'yes' }).then(r => [r.end, r.steps]), [PUBLIC_PAGE, 0]);
});

test('the page of the game gets the fragment as it came, with the join token', () => {
  assert.equal(gamePage({ fragment: { local, public: null }, hash: 'R1/L:192.168.1.20/T:K7QX' }), 'http://192.168.1.20:4060/?from=web#R1/L:192.168.1.20/T:K7QX');
});
