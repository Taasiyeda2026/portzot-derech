const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer');

const root = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => {
  const target = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  if (!target.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(target, (error, body) => {
    if (error) { res.writeHead(404); return res.end(); }
    res.setHeader('Content-Type', ({
      '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
    })[path.extname(target)] || 'application/octet-stream');
    res.end(body);
  });
});

const groupId = '60000000-0000-0000-0000-000000000001';
const sessions = new Set();
const spec = {
  linked: true,
  name: 'קבוצת בדיקה',
  members: ['נועה', 'מאיה'],
  card: {
    product_name: 'מנורה',
    problem: 'קשה למצוא ציוד',
    future_answer: 'תשובה משלב עתידי',
    flow_1: 'פותחת את התיק\nמכניסה ציוד',
  },
  step: 0,
  stage: 'idea',
  version: 3,
  proposal: { name: 'מנורה', audience: '', solution: '' },
  topics: [],
  project: {
    productType: 'digital',
    splitFlowState: {
      productType: 'digital',
      research: { projectName: 'שם שכבר נערך בפוסטר', audience: '', problem: '', solution: '', studentNames: '', schoolName: '', className: '' },
    },
  },
  posterVersion: 1,
  school: 'אלון',
  className: 'ט',
};

(async () => {
  await new Promise(resolve => server.listen(8766, '127.0.0.1', resolve));
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: 1280, height: 900 });
  await page.setRequestInterception(true);
  page.on('request', async request => {
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'apikey, content-type',
    };
    if (request.url().includes('/app/cloud-runtime.json')) {
      return request.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ url: 'https://szinlhjuwyiyszdpsdop.supabase.co', publishableKey: 'fixture' }) });
    }
    if (request.url().includes('/rest/v1/rpc/research_group_workspace')) {
      if (request.method() === 'OPTIONS') return request.respond({ status: 204, headers: cors });
      const { p_action: action, p } = JSON.parse(request.postData());
      const reply = body => request.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
      if (action === 'resume') {
        if (p.code !== '123456' || p.program !== 'portzot-derech') return reply({ error: 'code' });
        sessions.add(p.session);
        return reply({ id: groupId, program: p.program, linked: true });
      }
      if (p.id !== groupId || !sessions.has(p.session)) return reply({ error: 'denied' });
      if (action === 'portzot_card_save') {
        if (p.version !== spec.version) return reply({ error: 'conflict' });
        spec.card = { ...(spec.card || {}), ...(p.card || {}) };
        spec.step = p.step;
        spec.stage = p.stage || spec.stage;
        spec.version += 1;
        spec.proposal = { ...(spec.proposal || {}), name: spec.card.product_name || '', audience: spec.card.audience || '', solution: spec.card.solution || '' };
        return reply(spec);
      }
      if (action === 'save') {
        if (p.version !== spec.version) return reply({ error: 'conflict' });
        spec.members = p.members;
        spec.name = p.name;
        spec.version += 1;
        return reply(spec);
      }
      if (action === 'portzot_poster_load') {
        return reply({
          linked: true, project: spec.project, version: spec.posterVersion,
          proposal: spec.proposal, problem: spec.card?.problem || '', card: spec.card,
          cardProduct: spec.card?.product_type || 'digital', members: spec.members,
          school: spec.school, className: spec.className,
        });
      }
      if (action === 'portzot_poster_save') {
        spec.project = p.project;
        spec.posterVersion += 1;
        return reply({ version: spec.posterVersion });
      }
      return reply(spec);
    }
    return request.url().startsWith('http://127.0.0.1:8766/') ? request.continue() : request.abort();
  });

  const base = 'http://127.0.0.1:8766/';
  await page.goto(base + 'steps/prd-card.html', { waitUntil: 'networkidle2' });
  await page.waitForSelector('dialog input', { visible: true });
  await page.type('dialog input', '123456');
  await page.click('dialog button[type="submit"], dialog button.primary');
  await page.waitForSelector('#card-workspace:not([hidden])');
  assert.equal(await page.$eval('#card-workspace h1', el => el.textContent), 'מרחב החקר | פורצות דרך');
  assert.equal(await page.$('#card-progress-note'), null);
  assert.equal(await page.$('#card-overview-heading p'), null);
  assert.equal(await page.$eval('#journey-meter-count', el => el.textContent), '0 מתוך 8');
  assert.equal(await page.$eval('#team_name', el => el.textContent), 'קבוצת בדיקה');
  assert.equal(await page.$('#card-members textarea'), null);
  assert.deepEqual(await page.$$eval('#card-members input', inputs => inputs.map(input => input.value)), ['נועה', 'מאיה']);
  assert.deepEqual(await page.$$eval('#card-members label', labels => labels.map(label => label.textContent)), ['משתתפת 1', 'משתתפת 2']);
  assert.equal(await page.$$eval('#card-roster button', buttons => buttons.filter(button => button.textContent.trim() === 'שמירת שמות').length), 1);
  assert.equal(await page.$('#print'), null);
  assert.equal(await page.$('#card-poster-link'), null);
  await page.$eval('#card-member-1', el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#save-members');
  await page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'error');
  assert.deepEqual(spec.members, ['נועה', 'מאיה']);
  await page.$eval('#card-member-1', el => { el.value = 'נועה'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#add-member');
  await page.$eval('#card-member-3', el => { el.value = 'ליה'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#save-members');
  await page.waitForFunction(() => document.querySelector('#save-status').textContent.includes('נשמר'));
  assert.deepEqual(spec.members, ['נועה', 'מאיה', 'ליה']);
  await page.click('#card-members [data-remove="2"]');
  await page.click('#save-members');
  await page.waitForFunction(() => document.querySelector('#save-status').textContent.includes('נשמר'));
  assert.deepEqual(spec.members, ['נועה', 'מאיה']);
  await page.click('#add-member');
  await page.$eval('#card-member-3', el => { el.value = 'ליה'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#save-members');
  await page.waitForFunction(() => document.querySelector('#save-status').textContent.includes('נשמר'));
  assert.deepEqual(spec.members, ['נועה', 'מאיה', 'ליה']);
  assert.equal(spec.name, 'קבוצת בדיקה');
  assert.equal(spec.card.product_name, 'מנורה');
  assert.equal(await page.$eval('#card-workspace', el => el.dataset.view), 'overview');
  assert.equal(await page.$eval('#product_name', el => el.value), 'מנורה');
  assert.equal(await page.$eval('#problem', el => el.value), 'קשה למצוא ציוד');
  assert.equal(await page.$eval('[data-stage-id="idea"]', el => el.dataset.status), 'in_progress');
  assert.equal(await page.$eval('[data-stage-id="product-type"]', el => el.dataset.status), 'not_started');
  assert.equal(await page.$eval('#continue-card', el => el.dataset.target), 'idea');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);

  await page.click('[data-stage-id="idea"]');
  await page.waitForSelector('#card-editor:not([hidden])');
  assert.equal(await page.$$eval('[data-choice-for="audience"]', els => els.length), 9);
  assert.equal(await page.$eval('#resume-field', el => el.dataset.field), 'audience');
  if (process.env.RESEARCH_EVIDENCE) await page.screenshot({path: process.env.RESEARCH_EVIDENCE + '/portzot.png'});
  await page.click('#resume-field');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.choiceFor), 'audience');
  await page.click('[data-choice-for="audience"][value="teens"]');
  await page.$eval('#audience', el => { el.value = 'תלמידות'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector('#save-status').textContent.includes('נשמר'));
  assert.equal(spec.card.future_answer, 'תשובה משלב עתידי');
  assert.equal(spec.card.product_name, 'מנורה');
  assert.equal(spec.card.audience, 'בני ובנות נוער — תלמידות');
  assert.equal(spec.card.audience_choices, 'teens');
  assert.equal(spec.card.audience_detail, 'תלמידות');
  assert.equal(spec.card.flow_1, 'פותחת את התיק\nמכניסה ציוד');
  assert.equal(spec.stage, 'idea');

  await page.click('#card-overview-back');
  await page.waitForSelector('#card-editor[hidden]');
  await page.click('[data-stage-id="product-type"]');
  await page.waitForSelector('#card-editor:not([hidden])');
  assert.equal(await page.$eval('[data-other-detail="type_reason"]', el => el.hidden), true);
  assert.equal(await page.$eval('[data-choice-for="type_reason"][value="easy"]', el => getComputedStyle(el.closest('label'), '::before').display), 'none');
  await page.click('[data-choice-for="type_reason"][value="easy"]');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-choice-for="type_reason"][value="easy"]').closest('label')).backgroundColor !== 'rgb(255, 255, 255)');
  await page.click('[data-choice-for="type_reason"][value="other"]');
  assert.equal(await page.$eval('[data-other-detail="type_reason"]', el => el.hidden), false);
  await page.click('[data-choice-for="type_reason"][value="other"]');
  assert.equal(await page.$eval('[data-other-detail="type_reason"]', el => el.hidden), true);
  await page.click('#card-overview-back');
  await page.waitForSelector('#card-editor[hidden]');
  await page.click('[data-stage-id="user-flow"]');
  await page.waitForSelector('#card-editor:not([hidden])');
  assert.equal(await page.$eval('[data-flow-step="5"]', el => el.hidden), true);
  assert.equal(await page.$eval('[data-flow-option="1"]', el => el.hidden), false);
  assert.equal(await page.$eval('[data-flow-option="2"]', el => el.hidden), true);
  assert.match(await page.$eval('[data-flow-option="1"] span', el => el.textContent), /פותחת את התיק/);
  await page.click('#add-flow-step');
  assert.equal(await page.$eval('[data-flow-step="5"]', el => el.hidden), false);
  assert.equal(await page.$eval('[data-flow-step="6"]', el => el.hidden), true);
  await page.$eval('#flow_5', el => { el.value = 'מקבלת התראה נוספת'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('[data-choice-for="friction_detail"][value="1"]');
  await page.click('[data-choice-for="friction_detail"][value="5"]');
  await page.click('[data-choice-for="friction_type"][value="other"]');
  assert.equal(await page.$eval('[data-other-detail="friction_type"]', el => el.hidden), false);
  await page.$eval('#friction_type_other', el => { el.value = 'אין חיבור'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.equal(await page.$eval('#guided-friction_detail', el => el.closest('[data-concept]').dataset.concept), 'friction');
  assert.equal(await page.$eval('#guided-friction_fix', el => el.closest('[data-concept]').dataset.concept), 'ux');
  await page.click('#card-overview-back');
  await page.waitForSelector('#card-editor[hidden]');
  assert.equal(spec.card.friction_detail_choices, '1|5');
  assert.equal(spec.card.friction_type_other, 'אין חיבור');
  assert.equal(spec.card.flow_5, 'מקבלת התראה נוספת');
  await page.click('[data-stage-id="technology"]');
  await page.waitForSelector('#card-editor:not([hidden])');
  await page.click('[data-choice-for="input_data"][value="image"]');
  await page.click('[data-choice-for="input_data"][value="sensor"]');
  await page.$eval('#input_data', el => { el.value = 'צילום של הציוד'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#card-overview-back');
  await page.waitForSelector('#card-editor[hidden]');
  assert.equal(spec.card.input_data_choices, 'image|sensor');
  assert.equal(spec.card.input_data_detail, 'צילום של הציוד');
  assert.equal(spec.card.flow_1, 'פותחת את התיק\nמכניסה ציוד');
  await page.click('#leave-card');
  await page.waitForSelector('dialog input', { visible: true });
  await page.type('dialog input', '123456');
  await page.click('dialog button[type="submit"], dialog button.primary');
  await page.waitForSelector('#card-workspace:not([hidden])');
  assert.equal(await page.$eval('#audience', el => el.value), 'תלמידות');
  assert.equal(await page.$eval('#product_name', el => el.value), 'מנורה');
  assert.equal(await page.$eval('[data-stage-id="idea"]', el => el.dataset.status), 'in_progress');

  await page.click('[data-course-language="ar"]');
  await page.waitForFunction(() => location.pathname.endsWith('/ar/steps/prd-card.html'));
  await page.waitForSelector('#card-workspace:not([hidden])');
  assert.equal(await page.$eval('#card-workspace h1', el => el.textContent), 'مساحة البحث | رائدات الطريق');
  assert.deepEqual(await page.$$eval('#card-members input', inputs => inputs.map(input => input.value)), ['נועה', 'מאיה', 'ליה']);
  assert.deepEqual(await page.$$eval('#card-members label', labels => labels.map(label => label.textContent)), ['مشاركة 1', 'مشاركة 2', 'مشاركة 3']);
  assert.equal(await page.$eval('#save-members', el => el.textContent), 'حفظ الأسماء');
  assert.equal(await page.$('#print'), null);
  assert.equal(await page.$('#card-poster-link'), null);
  assert.equal(await page.$('#card-progress-note'), null);
  assert.equal(await page.$('#card-overview-heading p'), null);
  assert.equal(await page.$eval('#journey-meter-count', el => el.textContent), '0 من 8');
  assert.equal(await page.$eval('#audience', el => el.value), 'תלמידות');
  assert.equal(await page.$eval('[data-choice-for="audience"][value="teens"]', el => el.checked), true);
  assert.equal(await page.$eval('[data-flow-step="5"]', el => el.hidden), false);
  assert.equal(await page.$eval('[data-flow-step="6"]', el => el.hidden), true);
  assert.equal(await page.$eval('[data-choice-for="friction_detail"][value="1"]', el => el.checked), true);
  assert.equal(await page.$eval('[data-choice-for="friction_detail"][value="5"]', el => el.checked), true);
  assert.match(await page.$eval('[data-flow-option="5"] span', el => el.textContent), /מקבלת התראה נוספת/);
  assert.equal(await page.$eval('#friction_type_other', el => el.value), 'אין חיבור');
  await page.setViewport({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'arabic mobile overflow');

  assert.equal(await page.$eval('.step-tab[data-stage-id="visualization"]', el => el.disabled), true);
  await page.click('.step-tab[data-stage-id="review"]');
  await page.waitForSelector('#card-editor:not([hidden])');
  await page.click('#next');
  await page.waitForSelector('.step.active[data-stage-id="decision"]');
  assert.equal(await page.$eval('#next', el => el.disabled), true);
  await page.click('[name="decision_change"][value="refine"]');
  await page.click('[name="team_decision"][value="no_go"]');
  await page.$eval('#decision_reason', el => {el.value='צריך לשפר את החיבור';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await page.$eval('#decision-no-go-hint', el => el.hidden), false);
  assert.equal(await page.$eval('#next', el => el.disabled), true);
  assert.equal(await page.$eval('#resume-field', el => el.dataset.field), 'decision_change_note');
  await page.click('#resume-field');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'decision_change_note');
  await page.$eval('#decision_change_note', el => {el.value='שינינו את אופן השימוש';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForFunction(() => !document.querySelector('#next').disabled);
  assert.equal(await page.$eval('#resume-field', el => el.hidden), true);
  await page.click('#next');
  await page.waitForSelector('#card-editor[hidden]');
  assert.equal(spec.card.team_decision,'no_go');
  assert.equal(spec.card.decision_change_note,'שינינו את אופן השימוש');
  await page.click('.step-tab[data-stage-id="decision"]');
  await page.click('[name="team_decision"][value="go"]');
  await page.click('#next');
  await page.waitForSelector('#card-editor[hidden]');
  assert.equal(spec.card.team_decision,'go');
  assert.equal(await page.$eval('.step-tab[data-stage-id="visualization"]', el => el.disabled),true);
  assert.equal(spec.card.product_name,'מנורה');
  await page.goto(base + 'poster-builder/product/digital.html?workspace=1&lang=ar', { waitUntil: 'networkidle2' });
  await page.waitForSelector('textarea[data-research="projectName"]');
  assert.equal(await page.$eval('textarea[data-research="projectName"]', el => el.value), 'שם שכבר נערך בפוסטר');
  assert.equal(await page.$eval('textarea[data-research="audience"], input[data-research="audience"]', el => el.value), 'בני ובנות נוער — תלמידות');
  assert.equal(await page.$eval('textarea[data-research="problem"]', el => el.value), 'קשה למצוא ציוד');
  assert.equal(spec.card.future_answer, 'תשובה משלב עתידי');

  assert.deepEqual(errors, []);
  console.log('PASS research space login, load, partial save, re-entry, language, retained later answer and poster prefill');
  await browser.close();
  await new Promise(resolve => server.close(resolve));
})().catch(async error => {
  console.error(error);
  process.exit(1);
});
