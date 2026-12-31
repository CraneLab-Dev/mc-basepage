// The script of the built page, run whole on a page made of stubs: what the build wires around door.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))[1];
const HASH = '#R1/P:203.0.113.7:4060/L:192.168.1.20/T:K7QX';
const PLACE = 'http://203.0.113.7:4060/?from=web' + HASH;
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(done => setImmediate(done)); };

function storage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { map, getItem: k => map.has(k) ? map.get(k) : null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); } };
}

// fetch: what the browser does with a call. asks: a Chrome that has the permission, in state permission.
// peers: the connections made; answers: the descriptions they were given; fail(): the last one fails.
function open({ hash = HASH, fetch, asks = false, permission = 'prompt', tab = storage() }) {
  const seen = { fetches: [], places: [], reloads: 0, names: [], peers: 0, answers: [], fail: null, listeners: {} };
  const element = () => {
    const el = { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, attributes: {}, listeners: {}, textContent: '',
      setAttribute(k, v) { this.attributes[k] = v; }, getAttribute(k) { return this.attributes[k] ?? null; }, removeAttribute(k) { delete this.attributes[k]; }, hasAttribute(k) { return k in this.attributes; }, toggleAttribute() {},
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }, removeEventListener() {}, appendChild: c => c, querySelector: () => null, querySelectorAll: () => [], closest: () => null };
    return el;
  };
  const elements = {}, on = (type, fn) => { (seen.listeners[type] ??= []).push(fn); };
  const document = Object.assign(element(), { documentElement: element(), head: element(), body: element(), visibilityState: 'visible', hidden: false,
    getElementById: id => elements[id] ??= element(), createElement: element, addEventListener: on });
  class RTCPeerConnection {
    constructor() { seen.peers++; seen.fail = () => { this.connectionState = 'failed'; this.onconnectionstatechange(); }; }
    createDataChannel() { return { close() {} }; }
    createOffer() { return Promise.resolve({ type: 'offer', sdp: 'v=0\r\na=mid:0\r\n' }); }
    setLocalDescription(description) { this.localDescription = description; this.iceGatheringState = 'complete'; return Promise.resolve(); }
    setRemoteDescription(description) { seen.answers.push(description.sdp); return Promise.resolve(); }
    close() {}
  }
  const context = vm.createContext({
    document, location: { hash, search: '', protocol: 'https:', host: 'page.example', replace: url => seen.places.push(url), reload: () => { seen.reloads++; } },
    navigator: { language: 'en', languages: ['en'], userAgent: 'test', maxTouchPoints: 5, permissions: { query: async ({ name }) => { seen.names.push(name); if (name === 'local-network') throw new TypeError(name); return { state: permission }; } } },
    sessionStorage: tab, localStorage: storage(), addEventListener: on, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: (url, init) => { seen.fetches.push([url, init]); return fetch(url, init); }, Request: asks ? class { get targetAddressSpace() { return ''; } } : class {},
    RTCPeerConnection, console: { log() {}, warn() {}, error() {}, debug() {} }, setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; }, clearTimeout, setInterval: () => 0, clearInterval() {},
    TextEncoder, TextDecoder, performance, URL, isSecureContext: true, innerWidth: 800, innerHeight: 400, screen: {}, crypto: globalThis.crypto,
  });
  context.window = context; context.self = context;
  vm.runInContext(script, context);
  return { ...seen, seen, elements, context, tab };
}
const refused = async () => { throw new TypeError('blocked'); };

test('a browser that refuses: to the page of the game, with the fragment as it came and the token in no request', async () => {
  const page = open({ fetch: refused });
  await settle();
  assert.deepEqual(page.places, [PLACE]);
  assert.equal(page.seen.peers, 0);
  assert.equal(page.fetches[0][0], 'http://192.168.1.20:4060/rtc?link=0');
  assert.equal(page.fetches[0][1].method, 'POST');
  for (const [url, init] of page.fetches) assert.doesNotMatch(url + JSON.stringify(init), /K7QX/);
});

test('a Chrome that knows the permission but does not ask for it yet counts as one that refuses', async () => {
  const page = open({ hash: '#R1/L:192.168.1.20', fetch: refused });
  await settle();
  assert.deepEqual([page.places, page.names], [['http://192.168.1.20:4060/?from=web#R1/L:192.168.1.20'], []]);
});

test('both names of the permission are tried', async () => {
  const page = open({ hash: '#R1/L:192.168.1.20', fetch: refused, asks: true, permission: 'denied' });
  await settle();
  assert.deepEqual([page.names, page.places.length], [['local-network', 'local-network-access'], 1]);
});

test('a game that answers: the page connects, and forgets that an earlier game was of another version', async () => {
  const tab = storage({ '192.168.1.20:4060 mc_outdated_reload': '1' });
  const page = open({ fetch: async () => ({ status: 409 }), tab });
  await settle();
  assert.deepEqual([page.places, page.seen.peers], [[], 1]);
  assert.equal(tab.getItem('192.168.1.20:4060 mc_outdated_reload'), null);
});

test('nothing connects while the question is open, not even when the network or the page wake', async () => {
  const page = open({ fetch: () => new Promise(() => {}), asks: true });
  await settle();
  for (const type of ['online', 'visibilitychange', 'pageshow', 'focus']) for (const fn of page.listeners[type] ?? []) fn({ type });
  await settle();
  assert.ok((page.listeners.online ?? []).length + (page.listeners.visibilitychange ?? []).length > 0);
  assert.deepEqual([page.seen.peers, page.places], [0, []]);
});

// The fingerprint of the game in its QR code (version 2 of the fragment).
const DIRECT = '#R2/P:203.0.113.7:4060/L:192.168.1.20/T:K7QX/F:AAASEA2EAWDAQCAKBJFS2DJQB6JBCESVCSLTNF22DEPBYHA7D2RS';
const until = async done => { for (let i = 0; i < 200 && !done(); i++) await settle(); };

test('with the fingerprint of the game it connects with no request and no question, at its addresses', async () => {
  const page = open({ hash: DIRECT, fetch: refused, asks: true });
  await until(() => page.seen.answers.length);
  assert.match(page.seen.answers[0], / 192\.168\.1\.20 4060 typ host\r\n.* 203\.0\.113\.7 4060 typ host/s);
  assert.match(page.seen.answers[0], /a=fingerprint:sha-256 00:01:02:/);
  assert.deepEqual([page.seen.peers, page.fetches, page.places, page.names], [1, [], [], []]);
});

test('when that does not open the door decides: to the page of the game where the browser refuses, a request where it may', async () => {
  const safari = open({ hash: DIRECT, fetch: refused });
  await until(() => safari.seen.answers.length);
  safari.seen.fail();
  await until(() => safari.places.length);
  assert.deepEqual(safari.places, ['http://203.0.113.7:4060/?from=web' + DIRECT]);
  assert.equal(safari.seen.peers, 1);

  const chrome = open({ hash: DIRECT, fetch: async () => ({ status: 409, json: async () => ({}) }), asks: true, permission: 'granted' });
  await until(() => chrome.seen.answers.length);
  chrome.seen.fail();
  await until(() => chrome.fetches.length === 2);
  assert.deepEqual(chrome.fetches.map(([url]) => url), ['http://192.168.1.20:4060/rtc?link=0', 'http://192.168.1.20:4060/rtc?link=1']);
  assert.deepEqual([chrome.seen.peers, chrome.places], [2, []]);
});

test('without a game in the address it asks for the QR code and calls nobody', async () => {
  const page = open({ hash: '', fetch: refused });
  await settle();
  assert.match(page.elements['mc-boot-status'].textContent, /QR code/);
  assert.deepEqual([page.fetches, page.places], [[], []]);
});
