import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { hostBoot, versionOf } from '../build.mjs';

const door = readFileSync(new URL('../door.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// The lines of boot.js that hostBoot() rewrites, each once.
const BOOT = `
  if (typeof module === 'object' && module && module.exports) {}
  const offline = doc.documentElement.hasAttribute(OFFLINE_MARK);
  const fragment = readFragment(String(location.hash || '').slice(1));
  const session = storage('sessionStorage');
    url: location.protocol + '//' + location.host + '/rtc',
    clearCopies: () => clearCopies(global),
    localStorage: storage('localStorage'),
    reload: () => location.reload(),
    crypto: global.crypto,
    watch: fn => watchWake(global, fn),
    view: createDomView(doc, () => boot.retry(), action => boot.entry[action](), () => boot.exit()),
  boot.start();
  if (!offline) setUpOfflinePage(global, OFFLINE_PAGE, global.console);
`;

test('the page is one request: nothing in its HTML loads from elsewhere', () => {
  const html = page.replace(/<script>[\s\S]*?<\/script>/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');
  for (const [, url] of html.matchAll(/\b(?:src|href)="([^"]*)"/g)) assert.match(url, /^data:/);
  assert.doesNotMatch(page, /url\(\s*['"]?(?!data:)/);
  assert.equal(page.match(/<script/g).length, 1);
});

test('its script parses and carries the page version the game checks', () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)[1];
  assert.doesNotThrow(() => new Function(script));
  assert.match(script, /["']\d+\.\d+\.\d+\+[0-9a-f]{16}["']/);
});

test('it stays under 24 KB as GitHub Pages sends it', () => {
  assert.ok(gzipSync(page).length < 24 * 1024, `${gzipSync(page).length} bytes`);
});

test('the signaling goes to the game of the fragment, not to the web server', () => {
  const boot = hostBoot(BOOT, door);
  assert.match(boot, /url: 'http:\/\/' \+ game \+ '\/rtc'/);
  assert.doesNotMatch(boot, /location\.host/);
  assert.match(boot, /\n  if \(directOf\(fragment, global\.crypto\)\) door\.start\(\); else openDoor\(door\);/);
  assert.match(boot, /\n    beforePost: \(\) => new Promise\(start => openDoor\(\{ \.\.\.door, start \}\)\),/);
  assert.doesNotMatch(boot, /^export /m);
});

test('a line that is gone or repeated fails the build', () => {
  for (const line of BOOT.trim().split('\n')) {
    assert.throws(() => hostBoot(BOOT.replace(line + '\n', ''), door), /expected once, found 0/, line);
    assert.throws(() => hostBoot(BOOT + line + '\n', door), /expected once, found 2/, line);
  }
});

test('a boot.js without the version of a build is refused', () => {
  assert.throws(() => versionOf("const BOOT_VERSION = '';"), /no version/);
  assert.equal(versionOf("const BOOT_VERSION = '1.2.3+0123456789abcdef';"), '1.2.3+0123456789abcdef');
});
