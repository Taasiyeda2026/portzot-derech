// Shared client helpers for HIT or SKIP?. DOM helpers, dashboard SSO and the
// Realtime/poll watcher are reused from Inspiration unchanged.
import { el, clear, button, dashboardLogin, watchRoom } from '../inspiration/common.js';
export { el, clear, button, dashboardLogin, watchRoom };
export const ENDPOINT = 'https://szinlhjuwyiyszdpsdop.supabase.co/functions/v1/hit-or-skip';
export const KEY = 'sb_publishable_k0IbDJlgPA9KTVuDWrCyFw_Zsa5kZIM';
const STAFF_KEY = 'inspiration-teacher-access';
export const OPTION_MARKS = [
 { shape: '▲', name: 'משולש', cls: 'a' }, { shape: '◆', name: 'מעוין', cls: 'b' },
 { shape: '●', name: 'עיגול', cls: 'c' }, { shape: '■', name: 'ריבוע', cls: 'd' },
];
export const PHASE_TEXT = { lobby: 'חדר המתנה', question: 'שאלה פעילה', reveal: 'חשיפת תשובה', leaderboard: 'טבלת מובילות', finished: 'המשחק הסתיים' };

// Server clock: offset estimated from the response with the shortest round trip.
let offset = 0, bestRtt = Infinity;
export const serverNow = () => Date.now() + offset;
function syncClock(state, sent, received) {
 if (!state?.server_now) return;
 const rtt = received - sent;
 if (rtt <= bestRtt * 1.5 || rtt < 400) { bestRtt = Math.min(bestRtt, rtt); offset = Date.parse(state.server_now) - (sent + received) / 2; }
}
export function remainingMs(question) { return question?.deadline ? Math.max(0, Date.parse(question.deadline) - serverNow()) : 0; }

export class ApiError extends Error { constructor(message, code, status) { super(message); this.code = code; this.status = status; } }
export async function api(action, payload = {}, token = null) {
 const headers = { 'Content-Type': 'application/json', apikey: KEY };
 if (action.startsWith('teacher.') || action.startsWith('admin.')) {
  const access = sessionStorage.getItem(STAFF_KEY);
  if (!access) throw new ApiError('יש להתחבר דרך דשבורד תעשיידע.', 'unauthorized', 401);
  headers.Authorization = `Bearer ${access}`;
 }
 const sent = Date.now();
 let response;
 try { response = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify({ action, payload, token }), cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' }); }
 catch { throw new ApiError('אין חיבור כרגע. בודקות שוב…', 'offline', 0); }
 const data = await response.json().catch(() => ({}));
 if (!response.ok) throw new ApiError(data.error?.message || 'הפעולה לא הושלמה. נסי שוב.', data.error?.code || 'server_error', response.status);
 syncClock(data, sent, Date.now());
 return data;
}
export const signOut = () => sessionStorage.removeItem(STAFF_KEY);
export const hasStaffSession = () => !!sessionStorage.getItem(STAFF_KEY);

// Participant device token: random, per room code, kept 8 hours on this device.
export function participantToken(code, create = true) {
 const key = `hit-or-skip:${code}`;
 let saved; try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
 if (saved?.expires > Date.now() && /^[0-9a-f]{64}$/.test(saved.token)) return saved.token;
 if (!create) return null;
 const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
 try { localStorage.setItem(key, JSON.stringify({ token, expires: Date.now() + 8 * 3600000 })); } catch {}
 return token;
}
export function forgetParticipant(code) { try { localStorage.removeItem(`hit-or-skip:${code}`); } catch {} }

export function qr(target, url) {
 const generator = globalThis.qrcode(0, 'M'); generator.addData(url); generator.make();
 const doc = new DOMParser().parseFromString(generator.createSvgTag({ scalable: true, margin: 2 }), 'image/svg+xml');
 const svg = document.importNode(doc.documentElement, true);
 svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'קוד QR להצטרפות למשחק');
 clear(target).append(svg);
}
export const joinUrl = code => { const url = new URL('./index.html', import.meta.url); url.searchParams.set('code', code); return url.href; };
export const fmt = n => Number(n || 0).toLocaleString('he-IL');
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Animated count-up for score changes; instant when motion is reduced.
export function countUp(node, to, from = 0) {
 if (reducedMotion() || from === to) { node.textContent = fmt(to); return; }
 const start = performance.now(), duration = 700;
 const tick = now => { const t = Math.min(1, (now - start) / duration); node.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3)))); if (t < 1) requestAnimationFrame(tick); };
 requestAnimationFrame(tick);
}

// A ring timer driven by the server deadline, not by the local clock.
export function timer(question, { onEnd } = {}) {
 const total = Math.max(1, Date.parse(question.deadline) - Date.parse(question.started_at));
 const ring = el('div', { class: 'timer', role: 'timer', 'aria-live': 'off' });
 const value = el('span', { class: 'timer-value' });
 const label = el('span', { class: 'sr-only' });
 ring.append(value, label);
 let ended = false, handle;
 const draw = () => {
  const left = remainingMs(question);
  ring.style.setProperty('--progress', String(left / total));
  value.textContent = String(Math.ceil(left / 1000));
  ring.classList.toggle('urgent', left <= 5000);
  label.textContent = `נותרו ${Math.ceil(left / 1000)} שניות`;
  if (left <= 0 && !ended) { ended = true; onEnd?.(); }
 };
 draw(); handle = setInterval(draw, 200);
 return { node: ring, stop() { clearInterval(handle); } };
}
