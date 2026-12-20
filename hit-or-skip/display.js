// Projector screen. Opened from the teacher screen with a read-only display key
// in the URL fragment (never sent to a server log); the key is moved to
// sessionStorage and removed from the address bar immediately.
import { api, watchRoom, el, clear } from './common.js';
import { renderStage, logo } from './views.js';
const app = document.querySelector('#app');
const fragment = new URLSearchParams(location.hash.slice(1));
if (fragment.get('k')) { sessionStorage.setItem('hit-or-skip-display', fragment.get('k')); const displayUrl = new URL(location.href); displayUrl.hash = ''; history.replaceState(history.state, '', displayUrl); }
const key = sessionStorage.getItem('hit-or-skip-display');
let stop = null, topic = null, fast = null, last = null;

function fail(message) {
 clear(app).append(el('div', { class: 'stage' }, el('div', { class: 'stage-body' }, el('div', { class: 'intro' }, logo(), el('p', { class: 'tagline' }, message)))));
}
async function refresh() {
 const state = await api('display.state', {}, key);
 last = state;
 renderStage(app, state, { names: state.names || [] });
 if (state.topic !== topic) { topic = state.topic; stop?.(); stop = watchRoom(topic, refresh); }
 // Answer counts move quickly during a round: poll a little faster then.
 clearTimeout(fast);
 if (state.phase === 'question') fast = setTimeout(() => refresh().catch(() => {}), 3000);
 return state;
}
if (!/^[0-9a-f]{48}$/.test(key || '')) fail('יש לפתוח את מסך ההקרנה מתוך מסך המדריכה.');
else refresh().catch(error => fail(error.code === 'invalid_token' ? 'מסך ההקרנה אינו זמין. פתחי אותו מחדש ממסך המדריכה.' : error.message));
// Full screen on double click (projector convenience).
document.addEventListener('dblclick', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.(); });
export { last };
