// Static guarantees: product catalog ↔ files ↔ SQL, no secrets or innerHTML in
// the client, service worker never caches the game, reels page untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile, readdir, stat } from 'node:fs/promises';
import { PRODUCTS } from '../products.js';
import { PRODUCT_KEYS } from '../../supabase/functions/hit-or-skip/domain.mjs';
const root = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');

test('19 products: catalog, Edge validation, SQL allowlist and existing images agree', async () => {
 assert.equal(PRODUCTS.length, 19);
 assert.deepEqual(PRODUCTS.map(p => p.key), PRODUCT_KEYS);
 const sql = await read('supabase/migrations/20261216120000_hit_or_skip.sql');
 const list = /select array\[([^\]]+)\]/.exec(sql)[1].match(/'([a-z]+)'/g).map(s => s.slice(1, -1));
 assert.deepEqual(list, PRODUCT_KEYS);
 const reels = await read('steps/product-reels.html');
 for (const p of PRODUCTS) {
  const info = await stat(new URL(`product-reels-images/${p.key}.webp`, root));
  assert.ok(info.size > 1000, p.key);
  assert.ok(reels.includes(`"title":"${p.title}","image":"../product-reels-images/${p.key}.webp"`) || reels.includes(`"image":"../product-reels-images/${p.key}.webp"`), p.key);
  assert.ok(reels.includes(`"title":"${p.title}"`), p.title);
 }
});

test('reels page keeps its 19 reels and gains only the game entry point', async () => {
 const reels = await read('steps/product-reels.html');
 assert.equal((reels.match(/"video":"\.\.\/product-reels-images\/[a-z]+\.mp4"/g) || []).length, 19);
 assert.equal((reels.match(/hit-or-skip/g) || []).length, 1);
 assert.match(reels, /<a class="hos-entry" href="\.\.\/hit-or-skip\/teacher\.html"/);
});

test('client code holds no server secret and never writes HTML from data', async () => {
 const dir = new URL('hit-or-skip/', root);
 for (const name of (await readdir(dir)).filter(n => /\.(js|html)$/.test(n))) {
  const source = await readFile(new URL(name, dir), 'utf8');
  assert.doesNotMatch(source, /service_role|SERVICE_ROLE|sb_secret_/i, name);
  assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, name);
  assert.doesNotMatch(source, /\.mp4/, name); // no reels video inside the game
 }
 assert.doesNotMatch(await read('supabase/functions/hit-or-skip/handler.mjs'), /console\.log/);
});

test('service worker bypasses every game page and the game API', async () => {
 const source = await read('service-worker.js');
 const listeners = {}, writes = [];
 vm.runInNewContext(source, { self: { location: { origin: 'https://portzot-derech.org' }, addEventListener: (e, l) => { listeners[e] = l; } }, URL, Set, Promise, console,
  fetch: async r => new Response(r.url), caches: { match: async () => undefined, open: async () => ({ put: async r => writes.push(r) }) } });
 for (const path of ['index.html?code=123456', 'teacher.html?room=x', 'display.html', 'player.js', 'styles.css']) {
  let responded = false;
  listeners.fetch({ request: { url: `https://portzot-derech.org/hit-or-skip/${path}`, method: 'GET', mode: 'navigate' }, respondWith: () => { responded = true; } });
  assert.equal(responded, false, path);
 }
 let api = false;
 listeners.fetch({ request: { url: 'https://szinlhjuwyiyszdpsdop.supabase.co/functions/v1/hit-or-skip', method: 'POST' }, respondWith: () => { api = true; } });
 assert.equal(api, false);
 assert.deepEqual(writes, []);
});


test('optional second-angle pictures are isolated from reels and use existing allowlisted keys', async () => {
 const { productAlternateImage } = await import('../products.js');
 const keys = ['umbrella','starface','food','kitchen','stanley','rhode','jbl','airtag','bangs','noodles'];
 for (const key of keys) {
  const url = productAlternateImage(key);
  assert.ok(url && url.endsWith(`/hit-or-skip/images/alternate/${key}-angle-02.webp`), key);
  const file = await stat(new URL(`hit-or-skip/images/alternate/${key}-angle-02.webp`, root));
  assert.ok(file.size > 1000, key);
 }
 for (const key of ['waze','shoes','toilet','unknown']) assert.equal(productAlternateImage(key), null);
 const views = await read('hit-or-skip/views.js');
 assert.match(views, /productAlternateImage\(key\)/);
 assert.match(views, /second\.addEventListener\('error'/);
});
