import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const sql = fs.readFileSync(path.join(import.meta.dirname, '..', 'docs/research-space-deploy.sql'), 'utf8');
const match = sql.match(/create or replace function central_poster_private\.portzot_card_valid[\s\S]*?\$function\$;/);
assert.ok(match, 'deploy SQL includes the Portzot card validator');

test('card validator keeps existing answers and accepts a later question id', async () => {
  const db = new PGlite();
  await db.exec('create schema central_poster_private;');
  await db.exec(match[0]);
  const valid = async card => (await db.query(
    'select central_poster_private.portzot_card_valid($1::jsonb) as ok',
    [JSON.stringify(card)],
  )).rows[0].ok;

  assert.equal(await valid({
    product_name: 'מנורה',
    problem: 'חושך',
    product_type: 'digital',
    tech_ai: true,
    check_problem: false,
  }), true);
  assert.equal(await valid({ product_name: 'מנורה', future_answer: 'שלב נוסף' }), true);
  assert.equal(await valid({ product_name: 'מנורה', future_flag: true }), true);
  assert.equal(await valid({ product_type: 'robot' }), false);
  assert.equal(await valid({ 'Bad Key': 'x' }), false);
  assert.equal(await valid({ future_answer: { nested: true } }), false);

  const merged = await db.query(`select ('{"product_name":"מנורה","problem":"חושך"}'::jsonb || '{"future_answer":"נשמר"}'::jsonb) as card`);
  assert.equal(merged.rows[0].card.product_name, 'מנורה');
  assert.equal(merged.rows[0].card.problem, 'חושך');
  assert.equal(merged.rows[0].card.future_answer, 'נשמר');
  await db.close();
});
