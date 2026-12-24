// Builds index.html, the page hosted here, from the page a MobileController server serves: its
// index.html and its boot.js, taken from a running game (its URL) or from two files. The result is
// one minified file with the script, the styles and the logo inside.
//
// What changes in boot.js is in hostBoot(). Every line it rewrites must be there exactly once, so
// a boot.js that changed fails the build instead of giving a broken page.

import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { transform } from 'esbuild';
import { minify } from 'terser';

const ROOT = dirname(fileURLToPath(import.meta.url));

function replaceOnce(text, from, to) {
  const parts = text.split(from);
  if (parts.length !== 2) throw new Error(`expected once, found ${parts.length - 1} times: ${from}`);
  return parts.join(to);
}

// The page is served from elsewhere, so the game is the one the fragment of the URL names:
// - the signaling goes to its address on the local network;
// - the fragment is kept for the tab, since a profile's link to "#..." changes it before a reload,
//   and a new one (another QR code opened in the same tab) loads the page again;
// - every game shares this origin, so what the page stores is kept apart by game;
// - without a game there is nothing to connect to: the page asks for the QR code;
// - no offline copy (sw.js): the browser's cache already holds the page.
export function hostBoot(boot) {
  boot = replaceOnce(boot, "typeof module === 'object' && module && module.exports", 'false');
  boot = replaceOnce(boot, 'doc.documentElement.hasAttribute(OFFLINE_MARK)', 'false');
  boot = replaceOnce(boot, "  const fragment = readFragment(String(location.hash || '').slice(1));\n", '');
  boot = replaceOnce(boot, "  const session = storage('sessionStorage');\n", `
  const GAME_KEY = 'mc_game';
  const tab = storage('sessionStorage');
  const gameIn = text => {
    const read = readFragment(text);
    return read && read.local ? read : null;
  };
  const hash = () => String(location.hash || '').slice(1);
  let fragment = gameIn(hash());
  if (fragment) store(tab, GAME_KEY, hash());
  else fragment = gameIn(load(tab, GAME_KEY));
  global.addEventListener('hashchange', () => { if (gameIn(hash())) location.reload(); });
  if (!fragment) {
    doc.getElementById('mc-boot').removeAttribute('data-busy');
    doc.getElementById('mc-boot-status').textContent = pickLanguage(languages) === 'es'
      ? 'Escanea el código QR del juego para entrar.' : 'Scan the QR code of the game to join.';
    return;
  }
  const game = fragment.local.address + ':' + fragment.local.port;
  const ofGame = store => store && {
    getItem: key => store.getItem(game + ' ' + key),
    setItem: (key, value) => store.setItem(game + ' ' + key, value),
    removeItem: key => store.removeItem(game + ' ' + key),
  };
  const session = ofGame(tab);
`);
  boot = replaceOnce(boot, "location.protocol + '//' + location.host + '/rtc'", "'http://' + game + '/rtc'");
  boot = replaceOnce(boot, "localStorage: storage('localStorage')", "localStorage: ofGame(storage('localStorage'))");
  boot = replaceOnce(boot, '    clearCopies: () => clearCopies(global),\n', '');
  boot = replaceOnce(boot, '  if (!offline) setUpOfflinePage(global, OFFLINE_PAGE, global.console);\n', '');
  return boot;
}

// The logo as a data URI, for the image and the tab's icon: neither is a request.
function logoUri(svg) {
  const text = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim().replace(/"/g, "'");
  return 'data:image/svg+xml,' + text.replace(/[%#<>]/g, c => '%' + c.charCodeAt(0).toString(16));
}

export async function buildPage({ index, boot, logo }) {
  const lf = text => text.replace(/\r\n/g, '\n');
  const script = await minify(hostBoot(lf(boot)), {
    ecma: 2020,
    compress: { passes: 4, ecma: 2020, unsafe_arrows: true },
    format: { ecma: 2020, comments: false },
  });
  let page = lf(index);
  const style = /<style>([\s\S]*?)<\/style>/.exec(page);
  if (!style) throw new Error('index.html has no <style>');
  const css = (await transform(style[1], { loader: 'css', minify: true })).code.trim();
  const uri = logoUri(logo);
  page = replaceOnce(page, style[0], '<!--style-->');
  page = replaceOnce(page, ` src="/logo.svg" alt="MobileController" onerror="this.style.visibility='hidden'"`,
    ` src="${uri}" alt="MobileController"`);
  page = replaceOnce(page, '<script src="/boot.js"></script>', '<!--script-->');
  page = replaceOnce(page, '<title>', `<link rel="icon" href="${uri}">\n<title>`);
  page = page.replace(/<!--(?!style|script)[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim();
  // Functions as replacements: the texts may hold "$&".
  page = page.replace('<!--style-->', () => `<style>${css}</style>`);
  page = page.replace('<!--script-->', () => `<script>${script.code.replace(/<\/script/gi, '<\\/script')}</script>`);
  return page + '\n';
}

export function versionOf(boot) {
  const match = /const BOOT_VERSION = '([^']+)';/.exec(boot);
  if (!match) throw new Error('boot.js has no version: use the one of a build or of a running game');
  return match[1];
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
}

async function readSources([first, second]) {
  if (/^https?:\/\//.test(first ?? '')) {
    const [index, boot, logo] = await Promise.all(['/', '/boot.js', '/logo.svg'].map(p => fetchText(new URL(p, first))));
    return { index, boot, logo };
  }
  if (!first || !second) throw new Error('usage: node build.mjs <URL of a running game> | <index.html> <boot.js>');
  const [index, boot, logo] = await Promise.all([first, second, join(dirname(first), 'logo.svg')].map(p => readFile(p, 'utf8')));
  return { index, boot, logo };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sources = await readSources(process.argv.slice(2));
  const page = await buildPage(sources);
  await writeFile(join(ROOT, 'index.html'), page);
  console.log(`index.html for ${versionOf(sources.boot)}: ${Buffer.byteLength(page)} bytes, ${gzipSync(page, { level: 9 }).length} with gzip`);
}
