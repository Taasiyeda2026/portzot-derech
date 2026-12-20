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
import { ADMIN, seed, testQuestion } from './database.mjs';

const root = resolve(new URL('../..', import.meta.url).pathname);
const shots = resolve(process.env.SCREENSHOTS || resolve(root, '../work/hit-or-skip-screens'));
await mkdir(shots, { recursive: true });
const ORIGIN = 'http://127.0.0.1:4174';
const h = await harness();
// Use one official bilingual question to exercise localization over the same
// Edge/SQL path. Its correct index matches the synthetic round it replaces.
const bilingual = testQuestion(0, {
 product_key: 'bangs',
 prompt: 'מה חשוב לבדוק לפני שמשתמשים במסרק לגזירת פוני?',
 options: ['האם אפשר לכוון את אורך הגזירה בדיוק', 'האם ניתן להשתמש בו גם לניקוי נעליים',
  'האם הוא מסוגל להחליף גם מייבש השיער', 'האם הוא מתחבר ישירות לרשת האינטרנט?'],
 explanation: 'מוצר שמסייע בגזירת שיער צריך לאפשר שליטה ודיוק כדי למנוע טעויות.',
});
await h.rpc('admin.save', ADMIN, null, { question: bilingual });
for (let i = 1; i < 12; i++) await h.rpc('admin.save', ADMIN, null, { question: testQuestion(i) });
await seed(h.rpc, 2, { test_only: true });   // test-room bank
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
async function language(page, lang) {
 await page.click(`[data-course-language="${lang}"]`);
 await page.waitForFunction(lang => document.documentElement.lang === lang, {}, lang);
}

async function clickText(p, text, selector = 'button') {
 await p.waitForFunction((t, s) => [...document.querySelectorAll(s)].some(b => b.textContent.includes(t) && !b.disabled), { timeout: 15000 }, text, selector);
 await p.evaluate((t, s) => [...document.querySelectorAll(s)].find(b => b.textContent.includes(t) && !b.disabled).click(), text, selector);
}
const noHorizontalScroll = async p => {
 const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1
  ? [...document.querySelectorAll('body *')].filter(n => n.getBoundingClientRect().right > window.innerWidth + 1 || n.getBoundingClientRect().left < -1).slice(0, 5).map(n => n.tagName + '.' + n.className + ' ' + Math.round(n.getBoundingClientRect().width)) : []);
 if (wide.length) console.error('overflow:', wide);
 return !wide.length;
};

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
 await reels.evaluate(() => {
  window.reelVideo = document.querySelector('.reel video');
  document.querySelector('.reel [data-action="heart"]').click();
 });
 await language(reels, 'ar');
 assert.equal(await reels.$eval('.reel h2', n => n.textContent), 'كوب ستانلي');
 assert.ok(await reels.evaluate(() => document.querySelector('.reel video') === window.reelVideo));
 assert.equal(await reels.$eval('.reel [data-action="heart"]', n => n.getAttribute('aria-pressed')), 'true');
 await shot(reels, '00-reels-ar-desktop', 200);
 await reels.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
 assert.ok(await noHorizontalScroll(reels));
 await shot(reels, '00-reels-ar-mobile', 200);
 await reels.click('.hos-entry');
 await reels.waitForFunction(() => document.documentElement.lang === 'ar' && document.querySelector('#app h1')?.textContent.includes('إدارة'));
 await reels.click('a[href="../steps/product-reels.html"]');
 await reels.waitForFunction(() => document.documentElement.lang === 'ar' && document.querySelector('.reel h2')?.textContent === 'كوب ستانلي');
 await reels.reload();
 await reels.waitForFunction(() => document.documentElement.lang === 'ar');
 await language(reels, 'he');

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
 await admin.waitForFunction(() => document.querySelectorAll('.room-list li').length === 14);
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
 // Admin: test room is available only under advanced settings and unchecked.
 const adminHome = await page({ staff: 'admin' });
 await adminHome.goto(`${ORIGIN}/hit-or-skip/teacher.html`);
 await adminHome.waitForSelector('.gate .btn.mega');
 assert.equal(await adminHome.$eval('details.advanced', d => d.open), false);
 await adminHome.click('details.advanced > summary');
 assert.equal(await adminHome.$eval('.check-row input', c => c.checked), false);
 await shot(adminHome, '03-admin-advanced-settings');
 await adminHome.click('.check-row input');
 await clickText(adminHome, 'פתיחת חדר עם ההגדרות');
 await adminHome.waitForSelector('.join-box .qr svg');
 assert.ok(await adminHome.evaluate(() => document.body.textContent.includes('חדר בדיקה') && !document.body.textContent.includes('TEST ONLY')));
 assert.equal((await h.call('teacher.state', { room_id: new URL(adminHome.url()).searchParams.get('room') }, { staff: 'admin' })).body.total, 2);

 // Regular employee: one click on "משחק חדש" with defaults; no test option.
 await teacher.waitForSelector('.gate .btn.mega');
 assert.equal(await teacher.$eval('details.advanced', d => d.open), false);
 assert.equal(await teacher.$('.check-row'), null);
 await shot(teacher, '19-teacher-gate');
 await teacher.click('details.advanced > summary');
 assert.deepEqual(await teacher.$$eval('.chip-toggle input:checked', n => n.map(x => Number(x.value))), [3, 6, 9]);
 const chipX = await teacher.$$eval('.chip-toggle', n => n.slice(2, 9).map(x => x.getBoundingClientRect().x));
 assert.deepEqual(chipX, [...chipX].sort((a, b) => a - b), 'question numbers run left-to-right');
 await teacher.click('details.advanced > summary');
 await clickText(teacher, 'משחק חדש');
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
  // QR entry: code shown, not retyped; no score anywhere on the join screen.
  assert.equal(await p.$eval('.code-chip b', n => n.textContent), code);
  assert.ok(await p.evaluate(() => !document.body.innerText.includes('נק׳') && document.querySelector('#topbar').hidden));
  if (i === 0) {
   await shot(p, '10-student-join');
   await p.type('#nickname', 'اختبار');
   await language(p, 'ar');
   assert.equal(await p.$eval('#nickname', n => n.value), 'اختبار');
   assert.equal(new URL(p.url()).searchParams.get('code'), code);
   await shot(p, '10-student-join-ar', 80);
   await language(p, 'he');
   await p.$eval('#nickname', n => { n.value = ''; });
  }
  await p.type('#nickname', i === 1 ? '<script>x</script>' : `בודקת ${i + 1}`);
  await p.click('button[type=submit]');
  if (i === 1) {
   await p.waitForFunction(() => document.querySelector('.error').textContent.includes('כינוי'));
   await p.$eval('#nickname', n => { n.value = ''; });
   await p.type('#nickname', 'כוכבת 🌟');
   await p.click('button[type=submit]');
  }
  await p.waitForFunction(() => document.body.textContent.includes('הצטרפת למשחק'));
  assert.ok(await p.evaluate(() => !document.body.innerText.includes('נק׳') && !/#\d/.test(document.body.innerText)), 'no score in lobby');
  students.push(p);
 }
 await shot(students[0], '11-student-lobby');
 await teacher.waitForFunction(() => document.querySelectorAll('#players-panel tbody tr').length === 6, { timeout: 15000 });
 await display.waitForFunction(() => document.querySelectorAll('.stage .names li').length === 6, { timeout: 15000 });
 assert.ok(await teacher.$$eval('#players-panel thead th', n => !n.some(x => x.textContent === 'ניקוד')), 'no score column in lobby');
 await shot(teacher, '20-teacher-lobby');
 await shot(display, '30-display-lobby');

 await clickText(teacher, 'התחלת המשחק');
 for (let qi = 0; qi < 12; qi++) {
  for (const p of students) await p.waitForFunction(n => document.querySelector('.q-meta')?.textContent.includes(`שאלה ${n} מתוך 12`) && document.querySelector('.opt:not([disabled])'), { timeout: 15000 }, qi + 1);
  await display.waitForFunction(n => document.querySelector('.stage .q-meta')?.textContent.includes(`שאלה ${n} מתוך`), { timeout: 15000 }, qi + 1);
  // Nothing in any DOM marks the correct answer while the round is open.
  for (const p of [teacher, display, students[0]]) assert.equal(await p.$$eval('.is-correct, .is-wrong', n => n.length), 0);
  if (qi === 0) {
   assert.ok(await students[0].evaluate(() => !document.querySelector('#topbar').hidden && document.body.innerText.includes('נק׳')));
   assert.deepEqual(await teacher.$$eval('#players-panel thead th', n => n.map(x => x.textContent)), ['שם במשחק', 'מצב השתתפות', 'מצב מענה', 'ניקוד', 'פעולות']);
   await shot(students[0], '12-student-question');
   assert.ok(await students[0].$eval('.product img', img => img.complete && img.naturalWidth > 0));
   assert.ok(await display.$eval('.product img', img => img.complete && img.naturalWidth > 0));
   await shot(display, '31-display-question');
   await shot(teacher, '21-teacher-question');
   for (const p of [students[0], display, teacher]) {
    await p.evaluate(() => { window.liveTimer = document.querySelector('.timer'); });
    await language(p, 'ar');
    assert.equal(await p.$eval('.prompt', n => n.textContent), 'ما المهمّ أن تتحقّقي منه قبل استخدام مشط قصّ غرّة الشعر؟');
    assert.ok(await p.evaluate(() => document.querySelector('.timer') === window.liveTimer));
    assert.equal(await p.$eval('.opt[data-choice="0"] .txt', n => n.textContent), 'هل يمكنكِ ضبط طول القصّ بدقّة؟');
   }
   await Promise.all([shot(students[0], '12-student-question-ar', 100), shot(display, '31-display-question-ar', 100), shot(teacher, '21-teacher-question-ar', 100)]);
   await Promise.all([display, teacher].map(p => language(p, 'he')));
   await students[0].click('.opt[data-choice="0"]');
   await students[0].waitForFunction(() => document.querySelector('.received')?.textContent.includes('سُجّلت إجابتكِ'));
   await language(students[0], 'he');
   assert.equal(await students[0].$eval('.opt.chosen', n => n.dataset.choice), '0');
  }
  for (const [i, p] of students.entries()) {
   if (qi === 0 && i === 0) continue;
   const choice = i % 2 === 0 ? qi % 4 : (qi + 1) % 4; // testQuestion correct = i % 4
   await p.click(`.opt[data-choice="${choice}"]`);
   await p.waitForFunction(() => document.querySelector('.received')?.textContent.includes('נקלטה'), { timeout: 15000 });
   if (qi === 0 && i === 0) await shot(p, '13-student-answered', 350);
   if (qi === 2 && i === 0) { await p.reload(); await p.waitForFunction(() => document.querySelector('.received')?.textContent.includes('נקלטה'), { timeout: 15000 }); }
  }
  // Everyone answered → the teacher screen closes the round on the server.
  for (const p of students) await p.waitForSelector('.feedback', { timeout: 15000 });
  await display.waitForSelector('.stage .is-correct', { timeout: 15000 });
  if (qi === 0) {
   const score = await students[0].$eval('.feedback .points bdi', n => n.textContent);
   await language(students[0], 'ar');
   assert.equal(await students[0].$eval('.feedback .points bdi', n => n.textContent), score);
   assert.match(await students[0].$eval('.explain', n => n.textContent), /تتيح لكِ أداة قصّ الشعر/);
   await shot(students[0], '14-student-reveal-ar', 100);
   await language(students[0], 'he');
   await shot(students[0], '14-student-reveal-correct'); await shot(students[1], '15-student-reveal-wrong'); await shot(display, '32-display-reveal'); await shot(teacher, '22-teacher-reveal'); }
  await clickText(teacher, qi === 11 ? 'לתוצאות הסופיות' : [2, 5, 8].includes(qi) ? 'לטבלת המובילות' : 'לשאלה הבאה');
  if ([2, 5, 8].includes(qi)) {
   await display.waitForFunction(() => document.querySelector('.stage h1')?.textContent.includes('טבלת המובילות'), { timeout: 15000 });
   await students[0].waitForSelector('.board', { timeout: 15000 });
   for (const p of [display, students[0], teacher]) assert.ok(await p.$$eval('.board, .podium', n => n.every(x => !/#\d|מקום/.test(x.innerText))), 'no place numbers');
   const order = (await h.call('teacher.state', { room_id: roomId }, { staff: 'a' })).body.leaderboard.map(e => e.nickname);
   assert.deepEqual(await display.$$eval('.stage .board .name', n => n.map(x => x.textContent)), order);
   if (qi === 2) { await shot(display, '33-display-leaderboard'); await shot(students[0], '16-student-leaderboard'); await shot(teacher, '23-teacher-leaderboard'); }
   await clickText(teacher, 'לשאלה הבאה');
  }
 }
 await display.waitForSelector('.stage .podium', { timeout: 15000 });
 for (const p of students) await p.waitForSelector('.podium', { timeout: 15000 });
 await shot(display, '34-display-podium');
 await shot(students[0], '17-student-final');
 await teacher.waitForSelector('.podium');
 assert.ok(await teacher.$$eval('.finale button', n => n.some(b => b.textContent.includes('משחק חדש'))));
 assert.equal(await teacher.$$eval('.finale .board li', n => n.length), 6);
 await shot(teacher, '24-teacher-final');
 // Results consistent across teacher, projector and phones.
 const final = (await h.call('teacher.state', { room_id: roomId }, { staff: 'a' })).body;
 const podiumNames = await display.$$eval('.stage .podium .who', n => n.map(x => x.textContent));
 assert.deepEqual(podiumNames, final.players_list.slice(0, 3).map(p => p.nickname));
 for (const p of students) {
  const nickname = await p.$eval('#me', n => n.textContent);
  const row = final.players_list.find(x => x.nickname === nickname);
  assert.ok(row && await p.evaluate(score => document.body.innerText.includes(score), row.score.toLocaleString('he-IL')));
  assert.ok(await p.$$eval('.board, .podium', n => n.every(x => !/#\d|מקום/.test(x.innerText))));
  assert.ok(await noHorizontalScroll(p), 'student horizontal scroll');
 }
 assert.ok(final.players_list[0].score > 12 * 1000);
 // The skewed phone earns exactly the bonus corresponding to server time.
 const skewed = final.players_list.find(p => p.nickname === 'בודקת 3');
 const { rows: timedAnswers } = await h.db.query(
  'select elapsed_ms, points, is_correct from public.hos_answers where room_id=$1 and player_id=$2',
  [roomId, skewed.id]
 );
 assert.equal(timedAnswers.length, 12);
 const { time_limit, points_correct, speed_bonus } = teacherState.settings;
 const limitMs = time_limit * 1000;
 for (const answer of timedAnswers) {
  assert.equal(answer.is_correct, true);
  const remainingMs = Math.max(0, limitMs - answer.elapsed_ms);
  const bonus = Math.floor((speed_bonus * remainingMs + limitMs / 2) / limitMs);
  assert.equal(answer.points, points_correct + bonus);
 }
 assert.equal(skewed.score, timedAnswers.reduce((total, answer) => total + answer.points, 0));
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
