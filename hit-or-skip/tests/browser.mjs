// End-to-end browser run: real pages, real Edge handler, real migration in
// PostgreSQL (PGlite). Supabase Realtime is emulated from the database's own
// broadcast log (realtime.send rows), so the invalidate→refetch path is real.
// Usage: CHROMIUM_PATH=/path/to/chrome node hit-or-skip/tests/browser.mjs
import puppeteer from 'puppeteer';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import assert from 'node:assert/strict';
import { harness } from './harness.mjs';
import { seed } from './database.mjs';

const root = resolve(new URL('../..', import.meta.url).pathname);
const shots = resolve(process.env.SCREENSHOTS || resolve(root, '../work/hit-or-skip-screens'));
await mkdir(shots, { recursive: true });
const ORIGIN = 'http://127.0.0.1:4174';
const h = await harness();
await seed(h.rpc, 12);
const realtimeStub = `
globalThis.supabase={createClient:()=>({
 channel(topic){const handlers=[];let seen=null,timer;return{on(type,filter,cb){handlers.push(cb);return this},
  subscribe(status){status&&status('SUBSCRIBED');const poll=async()=>{try{const r=await fetch('/__realtime?topic='+encodeURIComponent(topic));const n=Number(await r.text());if(seen!==null&&n>seen)handlers.forEach(cb=>cb({}));seen=n;}catch{}timer=setTimeout(poll,250)};poll();this._stop=()=>clearTimeout(timer);return this}}},
 removeChannel(c){c&&c._stop&&c._stop()}})};`;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
 try {
  const url = new URL(req.url, ORIGIN);
  if (url.pathname === '/__realtime') {
   const { rows } = await h.db.query('select count(*)::int n from realtime.sent where topic=$1', [url.searchParams.get('topic')]);
   res.end(String(rows[0].n)); return;
  }
  const path = resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!path.startsWith(root + '/')) throw new Error();
  res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
  res.end(await readFile(path));
 } catch { res.statusCode = 404; res.end('not found'); }
});
await new Promise(r => server.listen(4174, '127.0.0.1', r));

let browser; const errors = []; const failedImages = [];
async function page({ staff = null, viewport = { width: 1366, height: 768 }, mobile = false } = {}) {
 const context = await browser.createBrowserContext(), p = await context.newPage();
 await p.setViewport({ ...viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
 p.on('pageerror', e => errors.push(e.message));
 p.on('dialog', d => d.accept());
 p.on('requestfinished', r => { if (r.resourceType() === 'image' && r.response()?.status() >= 400) failedImages.push(r.url()); });
 await p.setRequestInterception(true);
 p.on('request', async req => {
  try {
   if (req.url().includes('/functions/v1/hit-or-skip')) {
    const response = await h.handler(new Request(req.url(), { method: req.method(), headers: { ...req.headers(), origin: ORIGIN }, ...(req.method() === 'POST' ? { body: req.postData() } : {}) }));
    await req.respond({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
   } else if (req.url().endsWith('/inspiration/vendor/supabase.js')) await req.respond({ status: 200, contentType: 'text/javascript', body: realtimeStub });
   else if (req.url().startsWith(ORIGIN)) await req.continue();
   else await req.abort();
  } catch (e) { errors.push(e.message); if (!req.isInterceptResolutionHandled()) await req.abort(); }
 });
 if (staff) await p.evaluateOnNewDocument(v => sessionStorage.setItem('inspiration-teacher-access', v), staff);
 return p;
}
const shot = async (p, name, wait = 1300) => { await new Promise(r => setTimeout(r, wait)); await p.screenshot({ path: resolve(shots, name + '.png') }); };
async function clickText(p, text, selector = 'button') {
 await p.waitForFunction((t, s) => [...document.querySelectorAll(s)].some(b => b.textContent.includes(t) && !b.disabled), { timeout: 15000 }, text, selector);
 await p.evaluate((t, s) => [...document.querySelectorAll(s)].find(b => b.textContent.includes(t) && !b.disabled).click(), text, selector);
}
const noHorizontalScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

try {
 browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
 const started = Date.now();

 // Reels page: still 19 reels, plus the new entry point.
 const reels = await page();
 await reels.goto(`${ORIGIN}/steps/product-reels.html`);
 await reels.waitForSelector('.reel');
 assert.equal(await reels.$$eval('.reel', n => n.length), 19);
 assert.equal(await reels.$eval('a.hos-entry', a => new URL(a.href).pathname), '/hit-or-skip/teacher.html');
 await shot(reels, '00-reels-entry');

 // Teacher without a session sees the dashboard sign-in, not the game.
 const anon = await page();
 await anon.goto(`${ORIGIN}/hit-or-skip/teacher.html`);
 await anon.waitForFunction(() => document.body.textContent.includes('כניסה דרך דשבורד תעשיידע'));
 const foreign = await page({ staff: 'stranger' });
 await foreign.goto(`${ORIGIN}/hit-or-skip/teacher.html`);
 await foreign.waitForFunction(() => document.body.textContent.includes('אינו מורשה'));

 // Admin bank screen.
 const admin = await page({ staff: 'admin' });
 await admin.goto(`${ORIGIN}/hit-or-skip/admin.html`);
 await admin.waitForFunction(() => document.querySelectorAll('.room-list li').length === 12);
 await shot(admin, '01-admin-bank');
 await clickText(admin, 'עריכה');
 await admin.waitForSelector('form textarea');
 await shot(admin, '02-admin-edit');
 const teacherOnAdmin = await page({ staff: 'a' });
 await teacherOnAdmin.goto(`${ORIGIN}/hit-or-skip/admin.html`);
 await teacherOnAdmin.waitForFunction(() => document.body.textContent.includes('אין הרשאה'));

 // Teacher opens a TEST ONLY room.
 const teacher = await page({ staff: 'a' });
 await teacher.goto(`${ORIGIN}/hit-or-skip/teacher.html`);
 await teacher.waitForSelector('form input[type=checkbox]');
 await teacher.click('form input[type=checkbox]');
 await clickText(teacher, 'פתיחת חדר חדש');
 await teacher.waitForSelector('.join-box .qr svg');
 const roomId = new URL(teacher.url()).searchParams.get('room');
 const code = await teacher.$eval('.join-box .big-code', n => n.textContent);
 assert.match(code, /^\d{6}$/);
 const teacherState = (await h.call('teacher.state', { room_id: roomId }, { staff: 'a' })).body;
 // Another teacher cannot manage this room from the UI either.
 const other = await page({ staff: 'b' });
 await other.goto(`${ORIGIN}/hit-or-skip/teacher.html?room=${roomId}`);
 await other.waitForFunction(() => document.body.textContent.includes('אין הרשאה'));

 // Projector.
 const display = await page({ viewport: { width: 1920, height: 1080 } });
 await display.goto(`${ORIGIN}/hit-or-skip/display.html#k=${teacherState.display_key}`);
 await display.waitForSelector('.stage .lobby .qr svg');
 assert.equal(await display.evaluate(() => location.hash), '');
 assert.ok(!(await display.content()).includes(teacherState.display_key));

 // Students: iPhone-sized and Android-sized phones.
 const viewports = [{ width: 390, height: 844 }, { width: 412, height: 915 }, { width: 360, height: 740 }, { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 412, height: 915 }];
 const students = [];
 for (const [i, viewport] of viewports.entries()) {
  const p = await page({ viewport, mobile: true });
  // Phone 3 has a device clock 7 minutes fast: timers and scoring must not care.
  if (i === 2) await p.evaluateOnNewDocument(() => { const real = Date.now, skew = 7 * 60000; Date.now = () => real() + skew; });
  await p.goto(`${ORIGIN}/hit-or-skip/index.html?code=${code}`);
  await p.waitForSelector('#nickname');
  if (i === 0) await shot(p, '10-student-join');
  await p.type('#nickname', i === 1 ? '<script>x</script>' : `בודקת ${i + 1}`);
  await p.click('button[type=submit]');
  if (i === 1) {
   await p.waitForFunction(() => document.querySelector('.error').textContent.includes('כינוי'));
   await p.$eval('#nickname', n => { n.value = ''; });
   await p.type('#nickname', 'כוכבת 🌟');
   await p.click('button[type=submit]');
  }
  await p.waitForFunction(() => document.body.textContent.includes('את בפנים'));
  students.push(p);
 }
 await shot(students[0], '11-student-lobby');
 await teacher.waitForFunction(() => document.querySelectorAll('#players-panel li').length === 6, { timeout: 15000 });
 await display.waitForFunction(() => document.querySelectorAll('.stage .names li').length === 6, { timeout: 15000 });
 await shot(teacher, '20-teacher-lobby');
 await shot(display, '30-display-lobby');

 await clickText(teacher, 'התחלת המשחק');
 for (let qi = 0; qi < 12; qi++) {
  for (const p of students) await p.waitForFunction(n => document.querySelector('.q-meta')?.textContent.includes(`שאלה ${n} מתוך 12`) && document.querySelector('.opt:not([disabled])'), { timeout: 15000 }, qi + 1);
  await display.waitForFunction(n => document.querySelector('.stage .q-meta')?.textContent.includes(`שאלה ${n} מתוך`), { timeout: 15000 }, qi + 1);
  // Nothing in any DOM marks the correct answer while the round is open.
  for (const p of [teacher, display, students[0]]) assert.equal(await p.$$eval('.is-correct, .is-wrong', n => n.length), 0);
  if (qi === 0) {
   await shot(students[0], '12-student-question');
   assert.ok(await students[0].$eval('.product img', img => img.complete && img.naturalWidth > 0));
   assert.ok(await display.$eval('.product img', img => img.complete && img.naturalWidth > 0));
   await shot(display, '31-display-question');
   await shot(teacher, '21-teacher-question');
  }
  for (const [i, p] of students.entries()) {
   const choice = i % 2 === 0 ? qi % 4 : (qi + 1) % 4; // testQuestion correct = i % 4
   await p.click(`.opt[data-choice="${choice}"]`);
   await p.waitForFunction(() => document.querySelector('.received')?.textContent.includes('נקלטה'), { timeout: 15000 });
   if (qi === 0 && i === 0) await shot(p, '13-student-answered', 350);
   if (qi === 2 && i === 0) { await p.reload(); await p.waitForFunction(() => document.querySelector('.received')?.textContent.includes('נקלטה'), { timeout: 15000 }); }
  }
  // Everyone answered → the teacher screen closes the round on the server.
  for (const p of students) await p.waitForSelector('.feedback', { timeout: 15000 });
  await display.waitForSelector('.stage .is-correct', { timeout: 15000 });
  if (qi === 0) { await shot(students[0], '14-student-reveal-correct'); await shot(students[1], '15-student-reveal-wrong'); await shot(display, '32-display-reveal'); await shot(teacher, '22-teacher-reveal'); }
  await clickText(teacher, qi === 11 ? 'לתוצאות הסופיות' : [2, 5, 8].includes(qi) ? 'לטבלת המובילות' : 'לשאלה הבאה');
  if ([2, 5, 8].includes(qi)) {
   await display.waitForFunction(() => document.querySelector('.stage h1')?.textContent.includes('טבלת המובילות'), { timeout: 15000 });
   await students[0].waitForSelector('.board', { timeout: 15000 });
   if (qi === 2) { await shot(display, '33-display-leaderboard'); await shot(students[0], '16-student-leaderboard'); await shot(teacher, '23-teacher-leaderboard'); }
   await clickText(teacher, 'לשאלה הבאה');
  }
 }
 await display.waitForSelector('.stage .podium', { timeout: 15000 });
 for (const p of students) await p.waitForSelector('.podium', { timeout: 15000 });
 await shot(display, '34-display-podium');
 await shot(students[0], '17-student-final');
 await teacher.waitForSelector('.podium');
 await shot(teacher, '24-teacher-final');
 // Results consistent across teacher, projector and phones.
 const final = (await h.call('teacher.state', { room_id: roomId }, { staff: 'a' })).body;
 const podiumNames = await display.$$eval('.stage .podium .who', n => n.map(x => x.textContent));
 assert.deepEqual(podiumNames, final.players_list.slice(0, 3).map(p => p.nickname));
 for (const p of students) {
  const nickname = await p.$eval('#me', n => n.textContent);
  const row = final.players_list.find(x => x.nickname === nickname);
  assert.ok(await p.evaluate(r => document.body.textContent.includes(`#${r}`), row.rank));
  assert.ok(await noHorizontalScroll(p), 'student horizontal scroll');
 }
 assert.ok(final.players_list[0].score > 12 * 1000);
 // The skewed phone answered correctly every time, like the other even phones.
 const skewed = final.players_list.find(p => p.nickname === 'בודקת 3');
 assert.ok(skewed.score > 12 * 1400, String(skewed.score));
 assert.ok(await noHorizontalScroll(teacher));
 // Teacher refresh returns to the same room with results intact.
 await teacher.reload();
 await teacher.waitForSelector('.podium');
 // Single-computer projector mode.
 await clickText(teacher, 'הקרנה מהמחשב הזה');
 await teacher.waitForSelector('#stage-root .podium');
 await shot(teacher, '25-teacher-projector-mode');
 // Teacher mobile layout.
 await teacher.setViewport({ width: 390, height: 844 });
 await clickText(teacher, 'יציאה מהקרנה');
 assert.ok(await noHorizontalScroll(teacher));
 const minutes = (Date.now() - started) / 60000;
 assert.deepEqual(errors, []);
 assert.deepEqual(failedImages, []);
 console.log(`browser e2e passed: 6 phones, 12 questions, ${minutes.toFixed(1)} min wall time; screenshots in ${shots}`);
} finally {
 await browser?.close();
 server.close();
 await h.db.close();
}
