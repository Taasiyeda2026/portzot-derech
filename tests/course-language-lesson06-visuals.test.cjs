const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = p => fs.readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');

const pairs = [
  ['idea/idea-to-product.html', 'ar/idea/idea-to-product.html'],
  ['steps/prd.html', 'ar/steps/prd.html'],
  ['steps/prd-card.html', 'ar/steps/prd-card.html']
];

test('lesson 6 editorial pages preserve the ordered learning journey in both languages', () => {
  for (const [he, ar] of pairs) {
    const a = read(he), b = read(ar);
    for (const text of [a,b]) {
      assert.match(text, /product-journey-experience.css/);
      assert.match(text, /course-language.js/);
      assert.match(text, /course-lang-switch/);
    }
  }
  assert.match(read(pairs[0][0]), /href="\.\.\/steps\/prd\.html"/);
  assert.match(read(pairs[0][1]), /href="\.\.\/steps\/prd\.html"/);
  assert.match(read(pairs[1][0]), /href="prd-card\.html"/);
  assert.match(read(pairs[1][1]), /href="prd-card\.html"/);
  assert.doesNotMatch(read(pairs[0][0])+read(pairs[1][0]), /product-reels\.html|נתיב החדשנות/);
});
test('editorial illustration is translated and offers a visual story instead of a long repeat', () => {
  for (const [he,ar] of pairs.slice(0,2)) {
    const a = read(he), b = read(ar);
    assert.match(a+b, /journey-ribbon|phone-demo/);
    assert.match(a+b, /class="(?:bag-illustration|phone-demo)"/);
  }
  assert.match(read(pairs[0][0]), /dialogue-scene/);
  assert.match(read(pairs[1][0]), /phone-task/);
});
test('both cards preserve six specification steps, add the decision and a disabled prompt card', () => {
  const he = read('steps/prd-card.html'), ar = read('ar/steps/prd-card.html');
  for (const page of [he,ar]) {
    assert.equal((page.match(/<section class="step(?: active)?" data-step="/g)||[]).length, 7);
    assert.equal((page.match(/class="stage-icon"/g)||[]).length, 7);
    assert.equal((page.match(/class="tab-icon"/g)||[]).length, 8);
    assert.match(page, /data-stage-id="visualization" disabled aria-disabled="true"/);
    assert.doesNotMatch(page, /<section[^>]+data-stage-id="visualization"/);
    assert.equal((page.match(/class="step-example"/g)||[]).length, 3);
    assert.match(page, /id="journey-meter-track"/);
    assert.match(page, /id="journey-meter-fill"/);
    assert.match(page, /id="card-workspace" data-view="overview" hidden/);
    assert.match(page, /research-product-card\.js/);
    assert.doesNotMatch(page, /localStorage|portzot-prd-lesson6-2027-v1/);
    assert.match(page, /product-journey-experience.js/);
  }
  const ids = s => [...s.matchAll(/data-save(?:[^>]+)?(?:id|name)="([^"]+)"/g)].map(m=>m[1]).sort();
  assert.deepEqual(ids(he),ids(ar));
});
test('standalone visual progress script compiles without mutating saved answer data', () => {
  const js=read('js/product-journey-experience.js');
  assert.doesNotMatch(js, /localStorage|sessionStorage|fetch\(/);
  assert.match(js, /aria-valuenow/);
  assert.match(js, /document\.addEventListener\("product-card-restored"/);
  assert.doesNotThrow(() => new vm.Script(js));
});

test('connected cards have one read-only group identity and no file-based backups', () => {
  for (const path of pairs[2]) {
    const page = read(path);
    assert.match(page, /<strong class="card-identity__name" id="team_name"><\/strong>/);
    assert.equal((page.match(/id="card-members"/g)||[]).length, 1);
    assert.doesNotMatch(page, /id="(?:download|upload|backup-file)"|<input[^>]+id="team_name"/);
    assert.match(page, /id="prev" class="btn" hidden disabled/);
    assert.match(page, /id="retry-save" class="btn" hidden/);
    assert.match(page, /id="card-members" class="card-roster__grid"/);
    assert.doesNotMatch(page, /<textarea id="card-members"/);
    assert.match(page, /id="save-members"/);
    assert.match(page, /id="add-member"/);
    assert.doesNotMatch(page, /id="(?:print|card-poster-link)"/);
  }
  const js = read('js/research-product-card.js');
  assert.doesNotMatch(js, /backup-file|createObjectURL|portzot-product-spec/);
  assert.match(js, /workspaceRequest\('portzot_card_save'/);
  assert.match(js, /requireWorkspace\('portzot_card_load'/);
  assert.match(js, /setStatus\('error'/);
});

test('the connected research overview is the initial screen in both languages', () => {
  for (const path of pairs[2]) {
    const page = read(path);
    assert.match(page, /id="card-workspace" data-view="overview" hidden/);
    assert.match(page, /id="card-editor" hidden/);
    assert.match(page, /id="continue-card"/);
    assert.match(page, /id="card-overview-back"/);
  }
  const js = read('js/research-product-card.js');
  assert.match(js, /setView\('overview'\)/);
  assert.match(js, /await flush\(\)\) setView\('overview', true\)/);
});


test('research cards omit the premature completion message in both languages', () => {
  assert.doesNotMatch(read('steps/prd-card.html'), /כרטיס האפיון הראשוני שלכן מוכן|נשתמש בו בהמשך כדי לדייק את הפתרון/);
  assert.doesNotMatch(read('ar/steps/prd-card.html'), /بطاقة التوصيف الأوّلية جاهزة|سنستخدمها لاحقًا لتحسين الحلّ/);
});
