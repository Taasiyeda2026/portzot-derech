// Pure validation shared by the Edge function and the tests. The database
// re-validates everything; these checks reject bad input before any RPC.
export const PRODUCT_KEYS = ['stanley','raincoat','rhode','starface','bangs','shoes','waze','kitchen','headphones','noodles','food','airtag','umbrella','lipstick','moovit','hat','jbl','sleep','toilet'];
const UNSAFE = /[<>&"'`\\\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/u;
// Nicknames: 1–20 visible characters (Hebrew, Arabic, Latin, digits, space,
// a few punctuation marks and emoji). Markup characters and bidi controls are
// refused so a nickname can never render as HTML or reorder other text.
export function nickname(value) {
 if (typeof value !== 'string') return null;
 const clean = value.normalize('NFC').replace(/\s+/gu, ' ').trim();
 const length = [...clean].length;
 if (length < 1 || length > 20 || UNSAFE.test(clean)) return null;
 if (!/^[\p{L}\p{N}\p{M}\p{Extended_Pictographic}‍️ ._\-!?׳״]+$/u.test(clean)) return null;
 return clean;
}
export const isRoomCode = value => typeof value === 'string' && /^[0-9]{6}$/.test(value);
export const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function settings(input) {
 if (input === undefined || input === null) return {};
 if (typeof input !== 'object' || Array.isArray(input)) return null;
 const out = {};
 for (const [key, min, max] of [['points_correct', 0, 10000], ['speed_bonus', 0, 5000], ['time_limit', 5, 120]]) {
  if (input[key] === undefined) continue;
  if (!Number.isInteger(input[key]) || input[key] < min || input[key] > max) return null;
  out[key] = input[key];
 }
 if (input.leaderboard_after !== undefined) {
  if (!Array.isArray(input.leaderboard_after) || input.leaderboard_after.length > 50 || !input.leaderboard_after.every(n => Number.isInteger(n) && n >= 1 && n <= 999)) return null;
  out.leaderboard_after = input.leaderboard_after;
 }
 return out;
}
const text = (value, max) => typeof value === 'string' && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f‪-‮⁦-⁩]/u.test(value);
export function question(input) {
 if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
 const q = {
  product_key: input.product_key, prompt: input.prompt ?? '', options: input.options ?? ['', '', '', ''],
  correct: input.correct ?? null, explanation: input.explanation ?? '', time_limit: input.time_limit ?? null,
  sort_order: input.sort_order ?? 0, status: input.status ?? 'draft', test_only: input.test_only ?? false,
 };
 if (input.id !== undefined && input.id !== null) { if (!isUuid(input.id)) return null; q.id = input.id; }
 if (!PRODUCT_KEYS.includes(q.product_key) || !text(q.prompt, 300) || !text(q.explanation, 600)) return null;
 if (!Array.isArray(q.options) || q.options.length !== 4 || !q.options.every(o => text(o, 80))) return null;
 if (q.correct !== null && (!Number.isInteger(q.correct) || q.correct < 0 || q.correct > 3)) return null;
 if (q.time_limit !== null && (!Number.isInteger(q.time_limit) || q.time_limit < 5 || q.time_limit > 120)) return null;
 if (!Number.isInteger(q.sort_order) || Math.abs(q.sort_order) > 100000) return null;
 if (!['draft', 'active'].includes(q.status) || typeof q.test_only !== 'boolean') return null;
 return q;
}
