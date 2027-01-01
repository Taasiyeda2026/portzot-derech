const KEY = 'portzot-research-session';
const COURSE = 'portzot-derech';
const RUNTIME = 'https://taasiyeda2026.github.io/poster-prompt-pitch/app/cloud-runtime.json';
const PROJECT = 'https://szinlhjuwyiyszdpsdop.supabase.co';
let configuration;
let active;

export const trWorkspace = (he, ar) => document.documentElement.lang === 'ar' ? ar : he;

function session() {
  try {
    const stored = active || JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (/^[0-9a-f-]{36}$/i.test(stored?.id || '') && /^[a-f0-9]{64}$/.test(stored?.session || '')) return stored;
  } catch { /* An unavailable store requires entry again. */ }
  return null;
}

export function leaveWorkspace() {
  active = null;
  try { sessionStorage.removeItem(KEY); } catch { /* storage may be unavailable */ }
}

export async function workspaceRequest(action, data = {}, identity = session()) {
  configuration ??= fetch(RUNTIME, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12000) })
    .then(async response => {
      if (!response.ok) throw Error('network');
      const { url, publishableKey } = await response.json();
      if (new URL(url).origin !== PROJECT || !publishableKey) throw Error('network');
      return publishableKey;
    }).catch(error => { configuration = null; throw error; });
  const response = await fetch(PROJECT + '/rest/v1/rpc/research_group_workspace', {
    method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000),
    headers: { apikey: await configuration, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_action: action, p: { ...data, ...identity, program: COURSE } }),
  });
  if (!response.ok) throw Error('network');
  const result = await response.json();
  if (result.error) throw Error(result.error);
  if (result.linked === false) throw Error('unlinked');
  if (action === 'portzot_poster_save') {
    window.opener?.postMessage({ type: 'group-activity-saved' }, new URL(RUNTIME).origin);
  }
  return result;
}

async function enter(code, action) {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
  const result = await workspaceRequest('resume', { code }, { session: token });
  if (result.program !== COURSE || !result.linked) throw Error('code');
  const identity = { id: result.id, session: token };
  const state = await workspaceRequest(action, {}, identity);
  active = identity;
  try { sessionStorage.setItem(KEY, JSON.stringify(identity)); } catch { /* current page can continue */ }
  return { id: identity.id, state };
}

export function codeDialog(action, message = '') {
  return new Promise((resolve, reject) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'research-code-dialog';
    dialog.dir = 'rtl';
    const form = document.createElement('form');
    const title = document.createElement('h2');
    title.id = 'research-code-title';
    title.textContent = trWorkspace('כניסה למרחב החקר', 'الدخول إلى مساحة البحث');
    dialog.setAttribute('aria-labelledby', title.id);
    const label = document.createElement('label');
    label.textContent = trWorkspace('קוד הקבוצה', 'رمز المجموعة');
    const code = document.createElement('input');
    code.inputMode = 'numeric';
    code.autocomplete = 'off';
    code.maxLength = 6;
    code.required = true;
    code.dir = 'ltr';
    label.append(code);
    const submit = document.createElement('button');
    submit.className = 'btn primary';
    submit.textContent = trWorkspace('כניסה', 'دخول');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = trWorkspace('חזרה', 'رجوع');
    const output = document.createElement('p');
    output.setAttribute('role', 'status');
    output.textContent = message;
    form.append(title, label, submit, cancel, output);
    dialog.append(form);
    const style = document.createElement('style');
    style.textContent = '.research-code-dialog{color:inherit;border:1px solid #cab8d7;border-radius:16px;max-width:min(90vw,360px);padding:22px}.research-code-dialog::backdrop{background:#22183088}.research-code-dialog label{display:grid;gap:6px;margin-block:12px}.research-code-dialog input{font:inherit;padding:9px;max-width:100%}.research-code-dialog button{margin-inline-end:8px}';
    document.head.append(style);
    document.body.append(dialog);
    let accepted = false;
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      dialog.remove();
      style.remove();
      if (!accepted) reject(Error('cancel'));
    }, { once: true });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const value = code.value.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
      if (!/^[1-9][0-9]{5}$/.test(value)) {
        output.textContent = trWorkspace('יש להזין קוד בן שש ספרות.', 'أدخلن رمزًا من ستة أرقام.');
        return;
      }
      submit.disabled = cancel.disabled = true;
      output.textContent = '';
      try {
        const result = await enter(value, action);
        if (!dialog.open) { leaveWorkspace(); return; }
        accepted = true;
        dialog.close();
        resolve(result);
      } catch (error) {
        output.textContent = ['code', 'unlinked', 'denied'].includes(error.message)
          ? trWorkspace('הקוד אינו זמין לקבוצה בפורצות דרך. פנו למדריכה.', 'الرمز غير متاح لمجموعة في هذا المساق. توجّهن إلى المرشدة.')
          : trWorkspace('לא ניתן להתחבר כרגע. נסו שוב.', 'تعذّر الاتصال الآن. حاولن مجددًا.');
      } finally { submit.disabled = cancel.disabled = false; }
    });
    dialog.showModal();
    code.focus();
  });
}

// Accept a single handoff from the central workspace. Never reuse an
// earlier group's local session when a new handoff fails.
async function receiveGroup(nonce) {
  leaveWorkspace();
  const parent = window.opener;
  const origin = new URL(RUNTIME).origin;
  if (!parent || !/^[a-f0-9]{64}$/.test(nonce)) throw Error('invalid');
  const identity = await new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
    const receive = event => {
      if (event.origin !== origin || event.source !== parent ||
          event.data?.type !== 'poster-group:session' || event.data?.state !== nonce) return;
      cleanup();
      const data = event.data.payload;
      if (data?.program !== COURSE || !/^[a-f0-9-]{36}$/i.test(data.posterId) ||
          !/^[a-f0-9]{64}$/.test(data.session)) return reject(Error('denied'));
      resolve({ id: data.posterId, session: data.session });
    };
    const timer = setTimeout(() => { cleanup(); reject(Error('timeout')); }, 20000);
    window.addEventListener('message', receive);
    parent.postMessage({ type: 'poster-group:ready', state: nonce }, origin);
  });
  sessionStorage.setItem(KEY, JSON.stringify(identity));
  active = identity;
  const clean = new URL(location.href);
  clean.searchParams.delete('groupHandoff');
  history.replaceState(history.state, '', clean);
}

export async function requireWorkspace(action) {
  const nonce = new URLSearchParams(location.search).get('groupHandoff');
  if (nonce !== null) await receiveGroup(nonce);
  const identity = session();
  if (identity) {
    try {
      return { id: identity.id, state: await workspaceRequest(action, {}, identity) };
    } catch (error) {
      if (!['denied', 'unlinked', 'code'].includes(error.message)) throw error;
      leaveWorkspace();
    }
  }
  return codeDialog(action);
}

export function hideOnRestore(container) {
  window.addEventListener('pagehide', event => {
    if (event.persisted) container.hidden = true;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
}

// The poster has its own internal editing steps. Keep the course links outside
// that editor, with no group code or session credentials in the destination.
export function mountPosterNavigation(flush) {
  const lang = document.documentElement.lang === 'ar' ? 'ar' : 'he';
  const nav = document.createElement('nav');
  nav.className = 'research-course-nav';
  nav.dir = 'rtl';
  nav.setAttribute('aria-label', trWorkspace('שלבי העבודה', 'مراحل العمل'));
  const style = document.createElement('style');
  style.textContent = `
    .research-course-nav {display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem;padding:.5rem;background:#09192e;font:600 1rem/1.4 system-ui}
    .research-course-nav a,.research-course-nav span {padding:.4rem .65rem;border-radius:.5rem;color:#eefbff}
    .research-course-nav [aria-current] {background:#58e7ff;color:#09192e}
    @media print {.research-course-nav {display:none!important}}
  `;
  document.head.append(style);
  const stages = ['research', 'prompt', 'poster'];
  function show(active, select) {
    nav.replaceChildren();
    for (const [id, label] of [
      ['research', trWorkspace('שאלות חקר', 'أسئلة البحث')],
      ['prompt', trWorkspace('פרומפט', 'الموجّه')],
      ['poster', trWorkspace('פוסטר', 'ملصق')],
      ['pitch', trWorkspace('פיץ׳', 'العرض الموجز')],
      ['hub', trWorkspace('מרחב הקבוצה', 'مساحة المجموعة')],
    ]) {
      const item = document.createElement(id === active ? 'span' : 'a');
      item.textContent = label;
      if (id === active) item.setAttribute('aria-current', 'page');
      else {
        const local = stages.includes(id);
        const destination = local ? new URL(location.href) : new URL(COURSE + '/' + id + '/', RUNTIME);
        if (local) destination.searchParams.set('stage', id);
        else destination.search = new URLSearchParams({ mode: 'cloud', lang });
        item.href = destination.href;
        item.addEventListener('click', async event => {
          event.preventDefault();
          if (nav.hasAttribute('aria-busy')) return;
          nav.setAttribute('aria-busy', 'true');
          try {
            if (await flush?.() === false) return;
            if (local && select) select(id);
            else location.assign(destination.href);
          } finally { nav.removeAttribute('aria-busy'); }
        });
      }
      nav.append(item);
    }
  }
  const stage = new URLSearchParams(location.search).get('stage');
  show(stages.includes(stage) ? stage : 'research');
  document.body.prepend(nav);
  return show;
}

// Reuse the central poster's private, content-addressed image client.
export async function journeyMedia() {
  const activeGroup = session();
  if (!activeGroup || !configuration) throw Error('denied');
  const { projectMedia } = await import(new URL('modules/biomimicry/media.js', RUNTIME).href);
  return projectMedia({
    access: { program: COURSE, session: activeGroup.session },
    poster: { id: activeGroup.id },
    runtime: { url: PROJECT, publishableKey: await configuration },
  }, false);
}
