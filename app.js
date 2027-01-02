/* Šapovalai – šeimos programėlė (FamilyWall tipo). Vanilla JS + Supabase. */
'use strict';
const CFG = window.APP_CONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const S = { user: null, family: null, members: [], me: null, channel: null, cal: { month: null, sel: null }, budgetMonth: null, mealWeek: null };
const COLORS = ['#2f6bff', '#ff8a3d', '#1fa971', '#e5484d', '#9b5cff', '#f5b800', '#00a3bf', '#ff5ca8'];
const $app = document.getElementById('app');

/* ---------- Pagalbinės ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}
function err(e) { console.error(e); toast('Klaida: ' + (e?.message || e)); }
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const LT_MONTHS = ['sausis', 'vasaris', 'kovas', 'balandis', 'gegužė', 'birželis', 'liepa', 'rugpjūtis', 'rugsėjis', 'spalis', 'lapkritis', 'gruodis'];
const LT_WD = ['Pr', 'An', 'Tr', 'Kt', 'Pn', 'Št', 'Sk'];
const LT_WD_LONG = ['sekmadienis', 'pirmadienis', 'antradienis', 'trečiadienis', 'ketvirtadienis', 'penktadienis', 'šeštadienis'];
const LT_MONTHS_GEN = ['sausio', 'vasario', 'kovo', 'balandžio', 'gegužės', 'birželio', 'liepos', 'rugpjūčio', 'rugsėjo', 'spalio', 'lapkričio', 'gruodžio'];
const dayLabel = d => `${LT_WD_LONG[d.getDay()][0].toUpperCase() + LT_WD_LONG[d.getDay()].slice(1)}, ${LT_MONTHS_GEN[d.getMonth()]} ${d.getDate()} d.`;
const money = n => (Number(n) || 0).toLocaleString('lt-LT', { style: 'currency', currency: 'EUR' });
function ago(ts) {
  const s = (Date.now() - new Date(ts)) / 1000;
  if (s < 60) return 'ką tik'; if (s < 3600) return Math.floor(s / 60) + ' min.';
  if (s < 86400) return Math.floor(s / 3600) + ' val.'; return Math.floor(s / 86400) + ' d.';
}
const member = id => S.members.find(m => m.user_id === id);
const initials = n => (n || '?').split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
const avatar = m => h('div', { class: 'av', style: `background:${m?.color || '#999'}` }, initials(m?.display_name));
const fid = () => S.family.id;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));

/* Lapas (apatinė forma) */
function sheet(title, body, { onSave, saveText = 'Išsaugoti', onDelete } = {}) {
  const root = document.getElementById('sheet-root');
  const close = () => { root.innerHTML = ''; };
  const save = onSave && h('button', {
    class: 'btn', onclick: async e => {
      e.target.disabled = true;
      try { if (await onSave() !== false) close(); } catch (x) { err(x); } finally { e.target.disabled = false; }
    }
  }, saveText);
  root.replaceChildren(
    h('div', { class: 'sheet-bg', onclick: close }),
    h('div', { class: 'sheet' }, h('div', { class: 'grab' }), h('h2', {}, title), body,
      h('div', { class: 'acts' },
        onDelete && h('button', { class: 'btn bad', onclick: async () => { if (confirm('Ištrinti?')) { try { await onDelete(); close(); } catch (x) { err(x); } } } }, 'Ištrinti'),
        h('button', { class: 'btn sec', onclick: close }, onSave ? 'Atšaukti' : 'Uždaryti'), save))
  );
  const first = root.querySelector('input,textarea'); if (first && !first.value) setTimeout(() => first.focus(), 250);
  return close;
}
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
const inp = (attrs) => h('input', attrs);
function memberChips(selected) {
  const set = new Set(selected || []);
  const box = h('div', { class: 'chips' }, S.members.map(m => {
    const c = h('button', { type: 'button', class: 'chip' + (set.has(m.user_id) ? ' on' : ''), onclick: () => { set.has(m.user_id) ? set.delete(m.user_id) : set.add(m.user_id); c.classList.toggle('on'); } }, m.display_name);
    return c;
  }));
  box.value = () => [...set];
  return box;
}
function memberSelect(val, emptyText = '— niekas —') {
  return h('select', {}, h('option', { value: '' }, emptyText), S.members.map(m => h('option', { value: m.user_id, selected: m.user_id === val }, m.display_name)));
}

/* Nuotraukų mažinimas prieš įkeliant */
const withTimeout = (pr, ms, msg = 'timeout') => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
function decodeImg(file) {
  // Atsarginis būdas (pvz. HEIC iPhone'e): naršyklės <img> dekoderis
  return new Promise((res, rej) => { const u = URL.createObjectURL(file); const im = new Image(); im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(u), 1000); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('img')); }; im.src = u; });
}
async function shrink(file, max = 1600) {
  if (!file.type.startsWith('image/') && !/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name || '')) return file;
  if (file.type === 'image/gif') return file;
  try {
    let src; try { src = await withTimeout(createImageBitmap(file), 8000); } catch { src = await withTimeout(decodeImg(file), 10000); }
    const w = src.width || src.naturalWidth, hh = src.height || src.naturalHeight;
    const k = Math.min(1, max / Math.max(w, hh));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(hh * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    try { src.close && src.close(); } catch { }
    return await withTimeout(new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.85)), 8000);
  } catch { return file; }
}
async function upload(folder, file, isImage = true, max = 1600) {
  const blob = isImage ? await shrink(file, max) : file;
  const ext = isImage && blob !== file ? 'jpg' : (file.name.split('.').pop() || 'bin').toLowerCase();
  const path = `${fid()}/${folder}/${uuid()}.${ext}`;
  await q(sb.storage.from('family').upload(path, blob, { contentType: blob.type || file.type || 'application/octet-stream' }));
  return path;
}
const urlCache = new Map();
async function signed(paths) {
  const need = paths.filter(p => p && !urlCache.has(p));
  if (need.length) {
    const data = await q(sb.storage.from('family').createSignedUrls(need, 60 * 60 * 6));
    data.forEach(d => d.signedUrl && urlCache.set(d.path, d.signedUrl));
  }
  return p => urlCache.get(p);
}
function pickFiles({ accept = 'image/*', multiple = false } = {}) {
  // iPhone Safari: laukas turi būti puslapyje, kitaip pasirinktas failas neperduodamas
  return new Promise(res => {
    document.querySelectorAll('input.picker').forEach(x => x.remove());
    const i = h('input', { type: 'file', accept, multiple, class: 'picker', style: 'position:fixed;left:-1000px;top:0;width:1px;height:1px;opacity:0' });
    let done = false;
    const finish = () => { if (done) return; done = true; const f = [...(i.files || [])]; setTimeout(() => i.remove(), 1000); res(f); };
    i.addEventListener('change', finish);
    i.addEventListener('input', finish);
    i.addEventListener('cancel', () => { done = true; i.remove(); res([]); });
    document.body.append(i);
    i.click();
  });
}

/* ---------- Ekrano karkasas ---------- */
const TABS = [['home', '🏠', 'Pradžia'], ['calendar', '📅', 'Kalendorius'], ['chat', '💬', 'Pokalbiai']];
const MODULES = [['lists', '🛒', 'Sąrašai'], ['photos', '🖼️', 'Nuotraukos'], ['places', '📍', 'Vietos'], ['contacts', '📇', 'Kontaktai'], ['docs', '📁', 'Dokumentai'], ['recipes', '🍲', 'Receptai'], ['meals', '🍽️', 'Savaitės meniu'], ['budget', '💶', 'Biudžetas'], ['settings', '⚙️', 'Nustatymai']];
// Linijinės ikonos temoms (klasikinėje rodomi emoji – perjungia themes.css)
const ICONS = {
  home: 'M3.5 11 12 4l8.5 7M5.5 9.6V20h13V9.6M10 20v-5.5h4V20',
  calendar: 'M4 6.5h16V20H4zM4 10.5h16M8 4v4M16 4v4M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01',
  chat: 'M4 5.5h16v11h-9L7 20v-3.5H4zM8 9.5h8M8 12.8h5',
  lists: 'M7 4h10l2 3v13H5V7zM5 7h14M9 10.5a3 3 0 0 0 6 0',
  photos: 'M3.5 5h17v14h-17zM6 7.5h12v9H6zM6 14.5l3.5-3.5 3 3 2-2 3.5 3.5M14.6 9.8h.01',
  places: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 7l.9 2 2.1.2-1.6 1.4.5 2.1-1.9-1.1-1.9 1.1.5-2.1L9 9.200l2.100-.2z',
  contacts: 'M5.500 3.500h13v17h-13zM3.500 7.500h3M3.500 12h3M3.500 16.500h3M12.500 11.800a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600zM8.800 16.800c.3-2 1.800-3 3.700-3s3.400 1 3.700 3',
  docs: 'M3.500 6.500h6l2 2.500h9v10h-17zM3.500 12h17M12 14v2.800M10.600 15.400h2.800',
  recipes: 'M4 11.500h16c0 4.500-2.500 7-5 7.500H9c-2.500-.5-5-3-5-7.500zM2.500 11.500h19M9 8.500c-1-1 1-2 0-3.500M12 8.500c-1-1 1-2 0-3.500M15 8.500c-1-1 1-2 0-3.500',
  meals: 'M12 17.500a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11zM12 14.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600zM3.500 4v4.500M3.500 8.500V20M2 4v3c0 1 .5 1.500 1.500 1.500S5 8 5 7V4M20.500 20V4c-1.500 1-2 3-2 5.500v3h2',
  budget: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM14.700 9.600a3 3 0 1 0 0 4.800M8.300 11.200h4.700M8.300 12.900h4.200',
  settings: 'M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400zM12 3v3M12 18v3M3 12h3M18 12h3M5.640 5.640l2.120 2.120M16.240 16.240l2.120 2.120M5.640 18.360l2.120-2.120M16.240 7.760l2.120-2.120M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z'
};
function icon(id, emoji) {
  const s = h('span', { class: 'emo' }, emoji);
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[id] || ''}"/></svg>`;
  return [s, t.content.firstChild];
}
function layout(title, content, { back, fab, activeTab } = {}) {
  const tab = activeTab || (location.hash.slice(2).split('/')[0] || 'home');
  const tabOn = TABS.some(t => t[0] === tab) ? tab : 'home';
  $app.replaceChildren(...[
    h('header', { class: 'top' }, back && h('button', { class: 'back', onclick: () => history.back() }, '‹ Atgal'), h('h1', {}, title)),
    h('main', {}, content),
    fab && h('button', { class: 'fab', onclick: fab, 'aria-label': 'Pridėti' }, '+'),
    h('nav', { class: 'nav' }, TABS.map(([id, i, l]) => h('a', { href: '#/' + id, class: id === tabOn ? 'on' : '' }, h('span', { class: 'i' }, icon(id, i)), l)))
  ].filter(Boolean));
  window.scrollTo(0, 0);
}

/* ---------- Prisijungimas ---------- */
// Nariai be el. pašto jungiasi vardu: „Andreja Šapovalaitė“ -> andreja.sapovalaite@nariai.sapovalai.app
const nameToEmail = n => n.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') + '@nariai.sapovalai.app';
const loginEmail = v => v.includes('@') ? v.trim() : nameToEmail(v);
function authView(mode = 'login') {
  const remembered = store.get('remember') !== '0';
  const email = inp({ type: mode === 'login' ? 'text' : 'email', name: 'email', id: 'login-email', autocomplete: 'username email', autocapitalize: mode === 'login' ? 'words' : 'off', placeholder: mode === 'login' ? 'el. paštas arba Vardas Pavardė' : 'vardas@pastas.lt', value: remembered ? (store.get('rememberEmail') || '') : '' });
  const pass = inp({ type: 'password', name: 'password', id: 'login-password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', placeholder: 'mažiausiai 6 simboliai' });
  const remember = inp({ type: 'checkbox', checked: remembered });
  const saveRemember = () => {
    if (remember.checked) { store.set('remember', '1'); store.set('rememberEmail', email.value.trim()); }
    else { store.set('remember', '0'); store.set('rememberEmail', ''); }
  };
  const go = async e => {
    e.preventDefault();
    try {
      if (mode === 'login') {
        saveRemember();
        await q(sb.auth.signInWithPassword({ email: loginEmail(email.value), password: pass.value }));
      } else {
        const data = await q(sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { emailRedirectTo: location.origin + location.pathname } }));
        if (!data.session) { toast('Patikrinkite el. paštą ir patvirtinkite paskyrą, tada prisijunkite.'); authView('login'); }
      }
    } catch (x) { err(x); }
  };
  $app.replaceChildren(h('div', { class: 'auth' },
    h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
    h('h1', {}, CFG.APP_NAME), h('p', { class: 'muted' }, 'Šeimos kalendorius, sąrašai, pokalbiai ir daugiau'),
    h('form', { class: 'card', onsubmit: go, method: 'post', action: '#', autocomplete: 'on' },
      field(mode === 'login' ? 'El. paštas arba vardas ir pavardė' : 'El. paštas', email), field('Slaptažodis', pass),
      mode === 'login' && h('label', { class: 'remember' }, remember, h('span', {}, 'Prisiminti prisijungimo vardą', h('small', {}, 'Prisijungus liksite prisijungę, kol patys neatsijungsite'))),
      h('button', { class: 'btn block', type: 'submit' }, mode === 'login' ? 'Prisijungti' : 'Susikurti paskyrą')),
    mode === 'login' && h('p', {}, h('button', { class: 'btn ghost', onclick: () => forgotView(email.value.trim()) }, 'Pamiršote slaptažodį?')),
    h('p', {}, h('button', { class: 'btn ghost', onclick: () => authView(mode === 'login' ? 'signup' : 'login') }, mode === 'login' ? 'Neturite paskyros? Registruokitės' : 'Jau turite paskyrą? Prisijunkite'))
  ));
}
function forgotView(prefill = '') {
  const email = inp({ type: 'email', autocomplete: 'email', placeholder: 'vardas@pastas.lt', value: prefill });
  const go = async e => {
    e.preventDefault();
    const v = email.value.trim(); if (!v) return toast('Įrašykite el. paštą');
    try {
      await q(sb.auth.resetPasswordForEmail(v, { redirectTo: location.origin + location.pathname }));
      $app.replaceChildren(h('div', { class: 'auth' }, h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }), h('h1', {}, 'Patikrinkite el. paštą'),
        h('p', { class: 'muted' }, `Išsiuntėme laišką adresu ${v}. Paspauskite jame esančią nuorodą – atsidarys programėlė, kurioje įvesite naują slaptažodį.`),
        h('p', { class: 'small muted' }, 'Laiško nematote? Patikrinkite „Šlamšto“ (Spam) aplanką.'),
        h('button', { class: 'btn sec block', onclick: () => authView('login') }, 'Grįžti į prisijungimą')));
    } catch (x) { err(x); }
  };
  $app.replaceChildren(h('div', { class: 'auth' },
    h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }), h('h1', {}, 'Slaptažodžio priminimas'),
    h('p', { class: 'muted' }, 'Įrašykite el. paštą – atsiųsime nuorodą naujam slaptažodžiui nustatyti.'),
    h('form', { class: 'card', onsubmit: go }, field('El. paštas', email), h('button', { class: 'btn block', type: 'submit' }, 'Siųsti')),
    h('p', {}, h('button', { class: 'btn ghost', onclick: () => authView('login') }, '‹ Atgal į prisijungimą'))));
}
function newPasswordForm(onDone) {
  const p1 = inp({ type: 'password', autocomplete: 'new-password', placeholder: 'mažiausiai 6 simboliai' });
  const p2 = inp({ type: 'password', autocomplete: 'new-password', placeholder: 'pakartokite' });
  const save = async e => {
    e?.preventDefault();
    if (p1.value.length < 6) { toast('Slaptažodis per trumpas (min. 6 simboliai)'); return false; }
    if (p1.value !== p2.value) { toast('Slaptažodžiai nesutampa'); return false; }
    await q(sb.auth.updateUser({ password: p1.value }));
    toast('✓ Slaptažodis pakeistas'); onDone && onDone();
  };
  return { fields: [field('Naujas slaptažodis', p1), field('Pakartokite', p2)], save };
}
function newPasswordView() {
  const f = newPasswordForm(() => { S.recovery = false; history.replaceState(null, '', location.pathname); boot(); });
  $app.replaceChildren(h('div', { class: 'auth' },
    h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }), h('h1', {}, 'Naujas slaptažodis'),
    h('form', { class: 'card', onsubmit: e => f.save(e).catch(err) }, f.fields, h('button', { class: 'btn block', type: 'submit' }, 'Išsaugoti'))));
}

function onboardingView() {
  const name = inp({ placeholder: 'pvz. Andrius' });
  const fam = inp({ value: 'Šapovalai' });
  const code = inp({ placeholder: 'ABC123', style: 'text-transform:uppercase' });
  let color = COLORS[0];
  const colors = h('div', { class: 'chips' }, COLORS.map(c => { const b = h('button', { type: 'button', class: 'chip' + (c === color ? ' on' : ''), style: `background:${c};border-color:${c};width:34px;height:34px;padding:0`, onclick: () => { color = c; colors.querySelectorAll('.chip').forEach(x => x.classList.remove('on')); b.classList.add('on'); b.style.outline = '3px solid var(--ink)'; colors.querySelectorAll('.chip').forEach(x => x !== b && (x.style.outline = '')); } }); return b; }));
  const need = () => { if (!name.value.trim()) { toast('Įrašykite savo vardą'); return false; } return true; };
  $app.replaceChildren(h('div', { class: 'auth' },
    h('h1', {}, 'Sveiki!'), h('p', { class: 'muted' }, 'Sukurkite šeimą arba prisijunkite su pakvietimo kodu'),
    h('div', { class: 'card' }, field('Jūsų vardas', name), h('span', { class: 'small muted' }, 'Jūsų spalva'), colors),
    h('div', { class: 'card' }, h('h3', {}, 'Nauja šeima'), field('Šeimos pavadinimas', fam),
      h('button', { class: 'btn block', onclick: async () => { if (!need()) return; try { await q(sb.rpc('create_family', { p_name: fam.value.trim() || 'Šeima', p_display_name: name.value.trim(), p_color: color })); await boot(); } catch (x) { err(x); } } }, 'Sukurti šeimą')),
    h('div', { class: 'card' }, h('h3', {}, 'Turiu kodą'), field('Pakvietimo kodas', code),
      h('button', { class: 'btn sec block', onclick: async () => { if (!need()) return; try { await q(sb.rpc('join_family', { p_code: code.value, p_display_name: name.value.trim(), p_color: color })); await boot(); } catch (x) { err(x); } } }, 'Prisijungti prie šeimos')),
    h('p', {}, h('button', { class: 'btn ghost', onclick: () => sb.auth.signOut() }, 'Atsijungti'))
  ));
}

async function loadMembers() {
  S.members = await q(sb.from('family_members').select('*').eq('family_id', fid()).order('joined_at'));
  S.me = member(S.user.id);
}

/* ---------- Pradžia ---------- */
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
async function homeView() {
  const today = new Date(); const start = new Date(today); start.setHours(0, 0, 0, 0);
  const seen = store.get('chatSeen:' + fid()) || '1970-01-01T00:00:00Z';
  const [evs, meals, unread, budget] = await Promise.all([
    q(sb.from('events').select('id').eq('family_id', fid()).gte('starts_at', start.toISOString()).lt('starts_at', addDays(start, 3).toISOString()).limit(9)),
    q(sb.from('meals').select('id').eq('family_id', fid()).eq('date', ymd(today))),
    q(sb.from('messages').select('id').eq('family_id', fid()).neq('user_id', S.user.id).gt('created_at', seen).limit(20)),
    q(sb.from('budget_entries').select('amount,kind').eq('family_id', fid()).gte('date', ymd(new Date(today.getFullYear(), today.getMonth(), 1))))
  ]);
  const exp = budget.filter(b => b.kind === 'expense').reduce((a, b) => a + +b.amount, 0);
  const inc = budget.filter(b => b.kind === 'income').reduce((a, b) => a + +b.amount, 0);
  const pst = await pushState().catch(() => 'unsupported');
  const link = (href, emo, label, dot, right) => h('a', { class: 'hlink', href },
    h('span', { class: 'hl-i' }, icon(href.slice(2), emo)), h('span', { class: 'hl-t' }, label), dot && h('span', { class: 'rdot', 'aria-label': 'yra naujienų' }),
    h('span', { class: 'grow' }), right, h('span', { class: 'hl-c' }, '›'));
  layout(`Labas, ${S.me?.display_name || ''}`, [
    pst === 'off' && isStandalone() && h('div', { class: 'card', style: 'display:flex;gap:10px;align-items:center' }, h('span', { style: 'font-size:26px' }, '🔔'), h('div', { class: 'grow small' }, 'Įjunkite pranešimus, kad matytumėte šeimos pakeitimus'), h('button', { class: 'btn', onclick: async () => { try { await enablePush(); homeView(); } catch (x) { err(x); } } }, 'Įjungti')),
    h('div', { class: 'crest', 'aria-hidden': 'true' }, h('span', { class: 'mono' }, (S.family?.name || 'Š').trim()[0].toUpperCase())),
    h('p', { class: 'muted home-date', style: 'margin:0 0 10px' }, dayLabel(today)),
    h('div', { class: 'tiles big' }, MODULES.map(([id, i, l]) => h('a', { class: 'tile', href: '#/' + id }, h('span', { class: 'i' }, icon(id, i)), h('span', { class: 'l' }, l)))),
    h('div', { class: 'hlinks' },
      link('#/calendar', '📅', 'Artimiausi įvykiai', evs.length > 0),
      link('#/meals', '🍽️', 'Šiandien valgome', meals.length > 0),
      link('#/chat', '💬', 'Naujausios žinutės', unread.length > 0),
      link('#/budget', '💶', 'Mėnesio biudžetas', false, h('b', { class: 'small ' + (inc - exp < 0 ? 'neg' : '') }, money(inc - exp))))
  ]);
}

/* ---------- Kalendorius ---------- */
function eventRow(e) {
  const d = new Date(e.starts_at);
  const who = (e.member_ids || []).map(member).filter(Boolean);
  const color = e.color || who[0]?.color || 'var(--pri)';
  const nAtt = (e.attachments || []).length;
  return h('div', { class: 'ev', onclick: () => eventView(e) },
    h('div', { class: 'bar', style: `background:${color}` }),
    h('div', { class: 'tm' }, e.all_day ? 'Visą d.' : hm(d), h('div', { class: 'small' }, `${d.getMonth() + 1}-${pad(d.getDate())}`)),
    h('div', { class: 'grow' }, h('div', { class: 't' }, e.title), h('div', { class: 's' }, [who.map(w => w.display_name).join(', '), e.location && '📍 ' + e.location, nAtt && '📎 ' + nAtt].filter(Boolean).join(' · '))));
}
async function calendarView() {
  const now = new Date();
  S.cal.month ||= new Date(now.getFullYear(), now.getMonth(), 1);
  S.cal.sel ||= ymd(now);
  const m0 = S.cal.month;
  const gridStart = addDays(m0, -((m0.getDay() + 6) % 7));
  const gridEnd = addDays(gridStart, 42);
  const evs = await q(sb.from('events').select('*').eq('family_id', fid()).gte('starts_at', gridStart.toISOString()).lt('starts_at', gridEnd.toISOString()).order('starts_at'));
  const byDay = {};
  evs.forEach(e => (byDay[ymd(new Date(e.starts_at))] ||= []).push(e));
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i); const k = ymd(d);
    const dots = (byDay[k] || []).slice(0, 3).map(e => h('i', { style: `background:${e.color || member(e.member_ids?.[0])?.color || 'var(--pri)'}` }));
    cells.push(h('button', { class: 'd' + (d.getMonth() !== m0.getMonth() ? ' out' : '') + (byDay[k] ? ' has' : '') + (k === ymd(now) ? ' today' : '') + (k === S.cal.sel ? ' sel' : ''), onclick: () => { S.cal.sel = k; calendarView(); } }, d.getDate(), h('span', { class: 'dots' }, dots)));
  }
  const selEvs = byDay[S.cal.sel] || [];
  const shift = n => { S.cal.month = new Date(m0.getFullYear(), m0.getMonth() + n, 1); calendarView(); };
  layout('Kalendorius', [
    h('div', { class: 'cal-head' }, h('button', { class: 'btn ghost', onclick: () => shift(-1) }, '‹'), h('b', {}, `${m0.getFullYear()} ${LT_MONTHS[m0.getMonth()]}`), h('button', { class: 'btn ghost', onclick: () => shift(1) }, '›')),
    h('div', { class: 'cal' }, LT_WD.map(w => h('div', { class: 'wd' }, w)), cells),
    h('div', { class: 'card' }, h('h3', {}, dayLabel(parseYmd(S.cal.sel))), selEvs.length ? selEvs.map(eventRow) : h('div', { class: 'muted small' }, 'Įvykių nėra'))
  ], { fab: () => eventForm(null, S.cal.sel) });
}
/* Vietos paieška (OpenStreetMap / Photon) */
function placePicker(e) {
  const state = { label: e?.location || '', lat: e?.lat ?? null, lng: e?.lng ?? null };
  const input = inp({ value: state.label, placeholder: 'Adresas arba pastato pavadinimas', autocomplete: 'off' });
  const list = h('div', { class: 'suggest' });
  const status = h('div', { class: 'small muted' });
  const mapBox = h('div', { class: 'minimap' });
  let mini, timer, seq = 0;
  const showMap = () => {
    if (state.lat == null) { mapBox.style.display = 'none'; status.textContent = state.label ? 'Taškas nerastas – pasirinkite iš pasiūlymų' : ''; return; }
    mapBox.style.display = 'block'; status.textContent = '✓ Vieta rasta žemėlapyje';
    if (!window.L) return;
    setTimeout(() => {
      if (!mini) { mini = L.map(mapBox, { zoomControl: false, attributionControl: false }); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(mini); }
      mini.setView([state.lat, state.lng], 16); mini.eachLayer(l => l instanceof L.Marker && mini.removeLayer(l)); L.marker([state.lat, state.lng]).addTo(mini); mini.invalidateSize();
    }, 50);
  };
  const fmt = f => {
    const p = f.properties || {};
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    const main = p.name && p.name !== street ? p.name : street || p.name || '';
    const rest = [main !== street && street, p.city || p.town || p.village, p.country !== 'Lietuva' && p.country !== 'Lithuania' && p.country].filter(Boolean);
    return { main: main || rest.shift() || '', rest: rest.join(', ') };
  };
  const search = async () => {
    const qv = input.value.trim(); const my = ++seq;
    if (qv.length < 3) { list.replaceChildren(); return; }
    try {
      const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(qv)}&limit=6&lat=54.9&lon=23.9&location_bias_scale=0.3`);
      const d = await r.json(); if (my !== seq) return;
      list.replaceChildren(...(d.features || []).map(f => {
        const t = fmt(f);
        return h('button', { type: 'button', class: 'sg', onclick: () => {
          state.label = [t.main, t.rest].filter(Boolean).join(', '); state.lng = f.geometry.coordinates[0]; state.lat = f.geometry.coordinates[1];
          input.value = state.label; list.replaceChildren(); showMap();
        } }, h('b', {}, t.main), t.rest && h('span', { class: 'small muted' }, ' ' + t.rest));
      }));
      if (!d.features?.length) list.replaceChildren(h('div', { class: 'small muted', style: 'padding:6px 2px' }, 'Nieko nerasta – patikslinkite adresą'));
    } catch { list.replaceChildren(); }
  };
  input.addEventListener('input', () => { state.label = input.value; state.lat = state.lng = null; showMap(); clearTimeout(timer); timer = setTimeout(search, 400); });
  setTimeout(showMap, 0);
  const box = h('div', { class: 'field' }, h('span', {}, 'Vieta'), input, list, status, mapBox);
  box.value = () => ({ location: state.label.trim() || null, lat: state.lat, lng: state.lng });
  return box;
}

/* Įvykio priedai: nuotraukos, failai, nuorodos */
function attachmentsEditor(initial) {
  const items = [...(initial || [])];
  const box = h('div', { class: 'att-list' });
  const draw = async () => {
    const url = await signed(items.filter(a => a.path && a.type === 'photo').map(a => a.path));
    box.replaceChildren(...items.map((a, i) => h('div', { class: 'att' },
      a.type === 'photo' ? h('img', { src: url(a.path) }) : h('span', { class: 'att-i' }, a.type === 'link' ? '🔗' : '📄'),
      h('span', { class: 'att-n' }, a.name || a.url || 'Failas'),
      h('button', { type: 'button', class: 'btn bad', onclick: () => { items.splice(i, 1); draw(); } }, '✕'))));
  };
  const add = async (kind) => {
    try {
      if (kind === 'link') {
        let u = prompt('Įklijuokite nuorodą'); if (!u) return; u = u.trim(); if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        items.push({ type: 'link', url: u, name: u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) }); return draw();
      }
      const files = await pickFiles({ accept: kind === 'photo' ? 'image/*' : '*/*', multiple: true }); if (!files.length) return;
      toast('Įkeliama…');
      for (const f of files) {
        const isImg = f.type.startsWith('image/');
        const path = await upload('events', f, isImg);
        items.push({ type: isImg ? 'photo' : 'file', path, name: f.name, mime: f.type });
      }
      draw();
    } catch (x) { err(x); }
  };
  draw();
  const wrap = h('div', { class: 'field' }, h('span', {}, 'Priedai'), box,
    h('div', { class: 'chips', style: 'margin:6px 0 0' },
      h('button', { type: 'button', class: 'chip', onclick: () => add('photo') }, '📷 Nuotrauka'),
      h('button', { type: 'button', class: 'chip', onclick: () => add('file') }, '📎 Failas'),
      h('button', { type: 'button', class: 'chip', onclick: () => add('link') }, '🔗 Nuoroda')));
  wrap.value = () => items;
  return wrap;
}
async function openAttachment(a) {
  if (a.type === 'link') return window.open(a.url, '_blank');
  const w = window.open('', '_blank');
  try { const { data } = await sb.storage.from('family').createSignedUrl(a.path, 600); if (w) w.location = data.signedUrl; else location.href = data.signedUrl; } catch (x) { w?.close(); err(x); }
}
const mapsLinks = e => {
  const qd = e.lat != null ? `${e.lat},${e.lng}` : encodeURIComponent(e.location || '');
  return [h('a', { class: 'chip', href: `https://maps.apple.com/?daddr=${qd}`, target: '_blank' }, '🧭 Apple Maps'),
    h('a', { class: 'chip', href: `https://www.google.com/maps/dir/?api=1&destination=${qd}`, target: '_blank' }, '🗺️ Google Maps'),
    h('a', { class: 'chip', href: `https://waze.com/ul?${e.lat != null ? 'll=' + qd : 'q=' + qd}&navigate=yes`, target: '_blank' }, '🚗 Waze')];
};

/* Įvykio peržiūra */
async function eventView(e) {
  const d = new Date(e.starts_at); const en = e.ends_at ? new Date(e.ends_at) : null;
  const who = (e.member_ids || []).map(member).filter(Boolean);
  const att = e.attachments || [];
  const url = await signed(att.filter(a => a.type === 'photo').map(a => a.path));
  const mapBox = e.lat != null ? h('div', { class: 'minimap', style: 'display:block' }) : null;
  const close = sheet(e.title, [
    e.feed_id && h('div', { class: 'chip', style: `display:inline-block;margin-bottom:8px;border-color:${e.color || '#34a853'}` }, '📅 ' + (S.feedNames?.[e.feed_id] || 'Prijungtas kalendorius')),
    h('div', { class: 'row' }, h('span', { style: 'font-size:20px' }, '🕒'), h('div', { class: 'grow' }, h('div', { class: 't' }, dayLabel(d)), h('div', { class: 's' }, e.all_day ? 'Visą dieną' : hm(d) + (en ? ' – ' + hm(en) : '')))),
    who.length > 0 && h('div', { class: 'row' }, h('span', { style: 'font-size:20px' }, '👥'), h('div', { class: 'grow', style: 'display:flex;gap:6px;flex-wrap:wrap' }, who.map(m => h('span', { class: 'chip', style: `border-color:${m.color}` }, h('span', { class: 'dot', style: `background:${m.color};margin-right:6px` }), m.display_name)))),
    e.location && h('div', { class: 'row', style: 'flex-wrap:wrap' }, h('span', { style: 'font-size:20px' }, '📍'), h('div', { class: 'grow' }, h('div', { class: 't', style: 'white-space:normal' }, e.location)),
      h('div', { class: 'chips', style: 'width:100%;margin:6px 0 0' }, mapsLinks(e))),
    mapBox,
    e.notes && h('div', { class: 'row' }, h('span', { style: 'font-size:20px' }, '📝'), h('pre', { class: 'txt grow' }, linkify(e.notes))),
    att.length > 0 && h('div', {}, h('h3', { class: 'small muted', style: 'margin:12px 0 6px;text-transform:uppercase' }, 'Priedai'),
      h('div', { class: 'att-grid' }, att.filter(a => a.type === 'photo').map(a => h('img', { src: url(a.path), onclick: () => viewer(url(a.path)) }))),
      att.filter(a => a.type !== 'photo').map(a => {
        const wallet = /pkpass/.test(a.mime || '') || /\.pkpass$/i.test(a.name || '');
        return h('div', { class: 'row' + (wallet ? ' wallet' : ''), onclick: () => openAttachment(a) }, h('span', { style: 'font-size:22px' }, a.type === 'link' ? '🔗' : wallet ? '🎫' : /pdf/.test(a.mime || a.name || '') ? '🎟️' : '📄'),
          h('div', { class: 'grow' }, h('div', { class: 't' }, wallet ? 'Pridėti į Apple Wallet' : (a.name || a.url)), wallet && h('div', { class: 's' }, a.name)), h('span', { class: 'muted' }, '›'));
      })),
    e.feed_id ? h('p', { class: 'small muted', style: 'margin-top:12px' }, '📅 Įvykis iš prijungto kalendoriaus – keiskite jį ten (pvz. Google kalendoriuje), čia atsinaujins per 15 min.')
      : h('button', { class: 'btn sec block', style: 'margin-top:12px', onclick: () => { close(); eventForm(e); } }, '✏️ Redaguoti'),
    e.source === 'email' && h('p', { class: 'small muted' }, '🎟️ Sukurta automatiškai iš bilieto laiško')
  ]);
  if (mapBox && window.L) setTimeout(() => { const m = L.map(mapBox, { zoomControl: false, attributionControl: false }).setView([e.lat, e.lng], 15); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(m); L.marker([e.lat, e.lng]).addTo(m); m.invalidateSize(); }, 250);
}

function eventForm(e, dateStr) {
  const st = e ? new Date(e.starts_at) : null; const en = e?.ends_at ? new Date(e.ends_at) : null;
  const title = inp({ value: e?.title || '', placeholder: 'Pavadinimas' });
  const date = inp({ type: 'date', value: st ? ymd(st) : (dateStr || ymd(new Date())) });
  const allDay = inp({ type: 'checkbox', checked: e?.all_day });
  const t1 = inp({ type: 'time', value: st ? hm(st) : '09:00' });
  const t2 = inp({ type: 'time', value: en ? hm(en) : (st ? hm(new Date(st.getTime() + 3600e3)) : '10:00') });
  const times = h('div', { class: 'two' }, field('Nuo', t1), field('Iki', t2));
  const syncAll = () => { times.style.display = allDay.checked ? 'none' : ''; }; allDay.addEventListener('change', syncAll); syncAll();
  const who = memberChips(e?.member_ids || [S.user.id]);
  const remind = memberChips(e?.remind_ids || e?.member_ids || S.members.map(m => m.user_id));
  const place = placePicker(e);
  const att = attachmentsEditor(e?.attachments);
  const notes = h('textarea', { placeholder: 'Pastabos' }, e?.notes || '');
  sheet(e ? 'Redaguoti įvykį' : 'Naujas įvykis', [
    field('Pavadinimas', title), field('Data', date),
    h('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' }, allDay, 'Visą dieną'),
    times,
    h('span', { class: 'small muted' }, 'Kas dalyvauja'), who,
    h('span', { class: 'small muted' }, '🔔 Kam priminti'), remind, place, att, field('Pastabos', notes)
  ], {
    onSave: async () => {
      if (!title.value.trim()) { toast('Įrašykite pavadinimą'); return false; }
      const d = date.value;
      const s = allDay.checked ? new Date(d + 'T00:00') : new Date(`${d}T${t1.value || '09:00'}`);
      const f = allDay.checked ? null : new Date(`${d}T${t2.value || t1.value}`);
      const pl = place.value();
      const row = { family_id: fid(), title: title.value.trim(), starts_at: s.toISOString(), ends_at: f?.toISOString() || null, all_day: allDay.checked, member_ids: who.value(), remind_ids: remind.value(), location: pl.location, lat: pl.lat, lng: pl.lng, attachments: att.value(), notes: notes.value || null };
      if (e) await q(sb.from('events').update(row).eq('id', e.id)); else await q(sb.from('events').insert(row));
      S.cal.sel = d; route();
    },
    onDelete: e && (async () => {
      await q(sb.from('events').delete().eq('id', e.id));
      await removeUnusedFiles((e.attachments || []).map(a => a.path));
      route();
    })
  });
}

/* ---------- Sąrašai ---------- */
async function listsView() {
  const [lists, items] = await Promise.all([
    q(sb.from('lists').select('*').eq('family_id', fid()).order('created_at')),
    q(sb.from('list_items').select('list_id,done').eq('family_id', fid()))
  ]);
  const cnt = id => { const a = items.filter(i => i.list_id === id); return `${a.filter(i => !i.done).length} liko iš ${a.length}`; };
  layout('Sąrašai', lists.length ? h('div', { class: 'card' }, lists.map(l => h('a', { class: 'row', href: '#/list/' + l.id, style: 'text-decoration:none;color:inherit' },
    h('span', { style: 'font-size:22px' }, '🛒'), h('div', { class: 'grow' }, h('div', { class: 't' }, l.name), h('div', { class: 's' }, cnt(l.id))), h('span', { class: 'muted' }, '›'))))
    : h('div', { class: 'empty' }, 'Sukurkite pirmą sąrašą, pvz. „Pirkiniai“'),
  { back: true, fab: () => listForm() });
}
function listForm(l) {
  const name = inp({ value: l?.name || '', placeholder: 'pvz. Pirkiniai' });
  const kind = 'shopping';
  sheet(l ? 'Sąrašas' : 'Naujas sąrašas', [field('Pavadinimas', name)], {
    onSave: async () => {
      if (!name.value.trim()) return false;
      if (l) await q(sb.from('lists').update({ name: name.value.trim(), kind }).eq('id', l.id));
      else { const [n] = await q(sb.from('lists').insert({ family_id: fid(), name: name.value.trim(), kind }).select()); location.hash = '#/list/' + n.id; return; }
      route();
    },
    onDelete: l && (async () => {
      const its = await q(sb.from('list_items').select('photo_path').eq('list_id', l.id).not('photo_path', 'is', null));
      await q(sb.from('lists').delete().eq('id', l.id)); dropListPhotos(its); location.hash = '#/lists';
    })
  });
}
/* Pakeitimai kaupiami ir kitiems pranešama tik uždarius sąrašą */
function flushListSession() {
  const ls = S.listSess; S.listSess = null;
  if (!ls || (!ls.added.length && !ls.checked.length)) return;
  sb.rpc('notify_list_update', { p_list: ls.id, p_added: ls.added, p_checked: ls.checked }).then(() => { }, () => { });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushListSession(); });
window.addEventListener('pagehide', flushListSession);
const dropListPhotos = its => { const ps = (its || []).map(i => i.photo_path).filter(Boolean); if (ps.length) sb.storage.from('family').remove(ps).catch(() => { }); };
async function listView(id) {
  if (S.listSess?.id !== id) { flushListSession(); S.listSess = { id, added: [], checked: [] }; }
  const sess = S.listSess;
  const [[l], items] = await Promise.all([
    q(sb.from('lists').select('*').eq('id', id)),
    q(sb.from('list_items').select('*').eq('list_id', id).order('done').order('created_at'))
  ]);
  if (!l) { location.hash = '#/lists'; return; }
  const url = await signed(items.map(i => i.photo_path).filter(Boolean));
  // Juodraštis (tekstas ir nuotrauka) laikomas sesijoje, kad nedingtų sąrašui atsinaujinus
  const add = inp({ class: 'inp', placeholder: 'Pridėti į sąrašą', value: sess.draft || '' });
  add.addEventListener('input', () => { sess.draft = add.value; });
  const prev = h('div');
  const setPhoto = f => {
    if (sess.photoUrl) URL.revokeObjectURL(sess.photoUrl);
    sess.photo = f; sess.photoUrl = f ? URL.createObjectURL(f) : null; drawPhoto();
  };
  const drawPhoto = () => {
    add.placeholder = sess.photo ? 'Pavadinimas' : 'Pridėti į sąrašą';
    prev.replaceChildren(...(sess.photo ? [h('div', { class: 'add-photo' }, h('img', { src: sess.photoUrl, alt: '' }),
      h('span', { class: 'grow small muted' }, 'Įrašykite pavadinimą arba iškart spauskite „Pridėti“'),
      h('button', { class: 'btn ghost', 'aria-label': 'Pašalinti nuotrauką', onclick: () => setPhoto(null) }, '✕'))] : []));
  };
  drawPhoto();
  const addBtn = h('button', { class: 'btn', onclick: () => doAdd() }, 'Pridėti');
  const doAdd = async () => {
    const t = add.value.trim(), photo = sess.photo; if ((!t && !photo) || sess.busy) return;
    sess.busy = true; addBtn.disabled = true; let path = null;
    try {
      if (photo) { addBtn.textContent = 'Įkeliama…'; path = await withTimeout(upload('lists', photo, true, 1200), 60000, 'nuotrauka neįkelta, bandykite dar kartą'); }
      await q(sb.from('list_items').insert({ family_id: fid(), list_id: id, text: t, photo_path: path }));
    } catch (x) { if (path) dropListPhotos([{ photo_path: path }]); err(x); return; } finally { sess.busy = false; addBtn.disabled = false; addBtn.textContent = 'Pridėti'; }
    add.value = ''; sess.draft = ''; setPhoto(null);
    sess.added.push(t || '📷 nuotrauka');
    if (location.hash === '#/list/' + id) listView(id).then(() => { if (!photo) document.querySelector('.add-row .inp')?.focus(); });
  };
  add.addEventListener('keydown', e => { if (e.key === 'Enter') doAdd(); });
  const open = items.filter(i => !i.done), done = items.filter(i => i.done);
  const row = i => h('div', { class: 'row' + (i.done ? ' done' : '') },
    h('button', { class: 'check' + (i.done ? ' on' : ''), onclick: async () => { await q(sb.from('list_items').update({ done: !i.done }).eq('id', i.id)); if (!i.done) sess.checked.push(i.text); else sess.checked = sess.checked.filter(x => x !== i.text); listView(id); } }, i.done ? '✓' : ''),
    i.photo_path && h('img', { class: 'li-photo', src: url(i.photo_path), alt: i.text || 'Nuotrauka', loading: 'lazy', onclick: () => viewer(url(i.photo_path)) }),
    h('div', { class: 'grow', onclick: () => itemForm(i) }, h('div', { class: 't' + (i.text ? '' : ' muted') }, i.text || 'Nuotrauka')));
  layout(l.name, [
    h('div', { class: 'add-row' }, add,
      h('button', { class: 'btn sec cam', 'aria-label': 'Pridėti nuotrauką', onclick: async () => { const [f] = await pickFiles(); if (f) setPhoto(f); } }, '📷'), addBtn),
    prev,
    h('div', { class: 'card' }, open.length ? open.map(row) : h('div', { class: 'muted small' }, 'Sąrašas tuščias')),
    done.length > 0 && h('div', { class: 'card' }, h('h3', {}, `Pažymėta (${done.length})`), done.map(row),
      h('button', { class: 'btn ghost', onclick: async () => { try { dropListPhotos(await q(sb.from('list_items').delete().eq('list_id', id).eq('done', true).select('photo_path'))); listView(id); } catch (x) { err(x); } } }, 'Išvalyti pažymėtus')),
    h('button', { class: 'btn ghost', onclick: () => listForm(l) }, 'Sąrašo nustatymai')
  ], { back: true });
}
async function itemForm(i) {
  const url = await signed([i.photo_path].filter(Boolean));
  const text = inp({ value: i.text });
  let photo = null, keep = i.photo_path;
  const box = h('div', { class: 'recipe-prev' });
  const draw = () => {
    const src = photo ? URL.createObjectURL(photo) : keep ? url(keep) : null;
    box.replaceChildren(...[src && h('img', { src, alt: '' }), h('div', { class: 'chips' },
      h('button', { type: 'button', class: 'chip', onclick: async () => { const [f] = await pickFiles(); if (f) { photo = f; draw(); } } }, src ? '📷 Keisti nuotrauką' : '📷 Pridėti nuotrauką'),
      src && h('button', { type: 'button', class: 'chip', onclick: () => { photo = null; keep = null; draw(); } }, 'Pašalinti nuotrauką'))].filter(Boolean));
  };
  draw();
  sheet('Sąrašo įrašas', [box, field('Pavadinimas', text)], {
    onSave: async () => {
      const t = text.value.trim();
      if (!t && !photo && !keep) { toast('Įrašykite pavadinimą arba pridėkite nuotrauką'); return false; }
      const path = photo ? await withTimeout(upload('lists', photo, true, 1200), 60000, 'nuotrauka neįkelta, bandykite dar kartą') : keep;
      await q(sb.from('list_items').update({ text: t, photo_path: path }).eq('id', i.id));
      if (i.photo_path && i.photo_path !== path) dropListPhotos([i]);
      route();
    },
    onDelete: async () => { await q(sb.from('list_items').delete().eq('id', i.id)); dropListPhotos([i]); route(); }
  });
}

/* ---------- Pokalbiai ---------- */
async function chatView() {
  store.set('chatSeen:' + fid(), new Date().toISOString());
  const msgs = (await q(sb.from('messages').select('*').eq('family_id', fid()).order('created_at', { ascending: false }).limit(100))).reverse();
  const url = await signed(msgs.map(m => m.photo_path).filter(Boolean));
  const list = h('div', { class: 'chat' }, msgs.length ? msgs.map(m => msgBubble(m, url)) : h('div', { class: 'empty' }, 'Parašykite pirmą žinutę šeimai'));
  const box = inp({ class: 'inp', placeholder: 'Žinutė…', enterkeyhint: 'send' });
  const send = async () => { const t = box.value.trim(); if (!t) return; box.value = ''; try { await q(sb.from('messages').insert({ family_id: fid(), user_id: S.user.id, body: t })); } catch (x) { err(x); } };
  box.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  const photo = async () => {
    const [f] = await pickFiles(); if (!f) return;
    toast('Siunčiama…');
    try { const p = await upload('chat', f); await q(sb.from('messages').insert({ family_id: fid(), user_id: S.user.id, photo_path: p })); await q(sb.from('photos').insert({ family_id: fid(), path: p, album: 'Pokalbiai' })); } catch (x) { err(x); }
  };
  layout('Pokalbiai', [list, h('div', { class: 'composer' }, h('button', { class: 'icon-btn', onclick: photo }, '📷'), box, h('button', { class: 'icon-btn', onclick: send }, '➤'))]);
  window.scrollTo(0, document.body.scrollHeight);
}
function linkify(text) {
  const parts = String(text).split(/(https?:\/\/[^\s]+|www\.[^\s]+)/g);
  return parts.map((p, i) => i % 2 ? h('a', { href: p.startsWith('http') ? p : 'https://' + p, target: '_blank', rel: 'noopener' }, p) : p);
}
async function deleteMessage(m) {
  if (!confirm(m.photo_path ? 'Ištrinti šią nuotrauką iš pokalbio?' : 'Ištrinti šią žinutę?')) return;
  try {
    await q(sb.from('messages').delete().eq('id', m.id));
    if (m.photo_path) {
      await q(sb.from('photos').delete().eq('family_id', fid()).eq('path', m.photo_path));
      await sb.storage.from('family').remove([m.photo_path]);
    }
    document.querySelector(`.msg[data-id="${m.id}"]`)?.remove();
  } catch (x) { err(x); }
}
function msgBubble(m, url) {
  const mine = m.user_id === S.user.id; const who = member(m.user_id);
  return h('div', { class: 'msg' + (mine ? ' me' : ''), 'data-id': m.id },
    !mine && h('div', { class: 'who', style: `color:${who?.color}` }, who?.display_name || '?'),
    m.body && h('div', {}, linkify(m.body)),
    m.photo_path && h('img', { src: url(m.photo_path), loading: 'lazy', onclick: () => viewer(url(m.photo_path)) }),
    h('div', { class: 'when' }, mine && h('button', { class: 'del', 'aria-label': 'Ištrinti', onclick: () => deleteMessage(m) }, 'Ištrinti'), hm(new Date(m.created_at))));
}

/* Realaus laiko atnaujinimai */
function subscribe() {
  if (S.channel) sb.removeChannel(S.channel);
  S.channel = sb.channel('fam-' + fid())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `family_id=eq.${fid()}` }, async p => {
      const m = p.new;
      if (location.hash.startsWith('#/chat')) {
        const url = await signed([m.photo_path].filter(Boolean));
        const list = document.querySelector('.chat'); if (!list) return;
        list.querySelector('.empty')?.remove();
        list.append(msgBubble(m, url)); window.scrollTo(0, document.body.scrollHeight);
      } else if (m.user_id !== S.user.id) toast(`💬 ${member(m.user_id)?.display_name}: ${m.body || 'nuotrauka'}`);
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, p => { document.querySelector(`.msg[data-id="${p.old?.id}"]`)?.remove(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'list_items', filter: `family_id=eq.${fid()}` }, () => { if (location.hash.startsWith('#/list/') && !document.querySelector('.sheet') && document.activeElement?.tagName !== 'INPUT') route(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `family_id=eq.${fid()}` }, () => { if (location.hash.startsWith('#/calendar') && !document.querySelector('.sheet')) route(); })
    .subscribe();
}

/* ---------- Nuotraukos ---------- */
let photoAlbum = 'Visos';
async function photosView() {
  const photos = await q(sb.from('photos').select('*').eq('family_id', fid()).order('created_at', { ascending: false }).limit(300));
  const albums = ['Visos', ...new Set(photos.map(p => p.album || 'Bendras'))];
  const shown = photoAlbum === 'Visos' ? photos : photos.filter(p => (p.album || 'Bendras') === photoAlbum);
  const url = await signed(shown.map(p => p.path));
  layout('Nuotraukos', [
    h('div', { class: 'chips' }, albums.map(a => h('button', { class: 'chip' + (a === photoAlbum ? ' on' : ''), onclick: () => { photoAlbum = a; photosView(); } }, a))),
    shown.length ? h('div', { class: 'grid' }, shown.map(p => h('img', { src: url(p.path), loading: 'lazy', onclick: () => viewer(url(p.path), p) }))) : h('div', { class: 'empty' }, 'Nuotraukų dar nėra')
  ], { back: true, fab: async () => {
    const files = await pickFiles({ multiple: true }); if (!files.length) return;
    const album = prompt('Albumas', photoAlbum === 'Visos' ? 'Bendras' : photoAlbum) || 'Bendras';
    toast(`Įkeliama ${files.length}…`);
    try { for (const f of files) { const p = await upload('photos', f); await q(sb.from('photos').insert({ family_id: fid(), path: p, album })); } toast('Įkelta'); photosView(); } catch (x) { err(x); }
  } });
}
function viewer(src, photo) {
  const v = h('div', { class: 'viewer' },
    h('div', { class: 'bar' }, h('button', { onclick: () => v.remove() }, 'Uždaryti'),
      photo && h('button', { onclick: async () => { if (!confirm('Ištrinti nuotrauką?')) return; try { await q(sb.from('photos').delete().eq('id', photo.id)); await sb.storage.from('family').remove([photo.path]); v.remove(); photosView(); } catch (x) { err(x); } } }, 'Ištrinti')),
    h('img', { src }), photo?.caption && h('div', { style: 'color:#fff;padding:12px' }, photo.caption));
  document.body.append(v);
}

/* ---------- Vietos ---------- */
let leafletMap;
async function placesView() {
  const locs = await q(sb.from('locations').select('*').eq('family_id', fid()));
  const share = async () => {
    if (!navigator.geolocation) return toast('Įrenginys nepalaiko vietos nustatymo');
    toast('Nustatoma vieta…');
    navigator.geolocation.getCurrentPosition(async p => {
      try {
        await q(sb.from('locations').upsert({ family_id: fid(), user_id: S.user.id, lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, updated_at: new Date().toISOString() }));
        toast('Vieta pasidalinta'); placesView();
      } catch (x) { err(x); }
    }, e => toast('Nepavyko gauti vietos: ' + e.message), { enableHighAccuracy: true, timeout: 15000 });
  };
  layout('Vietos', [
    h('div', { id: 'map' }),
    h('button', { class: 'btn block', onclick: share, style: 'margin-bottom:12px' }, '📍 Pasidalinti mano vieta dabar'),
    h('div', { class: 'card' }, S.members.map(m => {
      const l = locs.find(x => x.user_id === m.user_id);
      return h('div', { class: 'row', onclick: () => l && leafletMap?.setView([l.lat, l.lng], 15) }, avatar(m), h('div', { class: 'grow' }, h('div', { class: 't' }, m.display_name), h('div', { class: 's' }, l ? `atnaujinta prieš ${ago(l.updated_at)}` : 'vieta nebendrinta')),
        l && h('a', { class: 'btn ghost', href: `https://maps.apple.com/?daddr=${l.lat},${l.lng}`, target: '_blank', onclick: e => e.stopPropagation() }, 'Kelias'));
    })),
    h('p', { class: 'small muted' }, 'iPhone programėlės fone vietos nesiunčia, todėl vieta atnaujinama paspaudus mygtuką.')
  ], { back: true });
  if (!window.L) return;
  leafletMap = L.map('map').setView(locs[0] ? [locs[0].lat, locs[0].lng] : [54.6872, 25.2797], locs[0] ? 13 : 7);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(leafletMap);
  const pts = [];
  locs.forEach(l => {
    const m = member(l.user_id); if (!m) return;
    pts.push([l.lat, l.lng]);
    L.circleMarker([l.lat, l.lng], { radius: 11, color: '#fff', weight: 3, fillColor: m.color, fillOpacity: 1 }).addTo(leafletMap).bindPopup(`<b>${m.display_name}</b><br>prieš ${ago(l.updated_at)}`);
  });
  if (pts.length > 1) leafletMap.fitBounds(pts, { padding: [40, 40] });
}

/* ---------- Kontaktai ---------- */
const CONTACT_CATS = ['Šeima', 'Gydytojai', 'Mokykla', 'Draugai', 'Meistrai', 'Skubūs', 'Kita'];
async function contactsView() {
  const cs = await q(sb.from('contacts').select('*').eq('family_id', fid()).order('name'));
  const search = inp({ class: 'inp', placeholder: '🔍 Ieškoti', style: 'margin-bottom:12px' });
  const listBox = h('div');
  const draw = () => {
    const s = search.value.toLowerCase();
    const f = cs.filter(c => !s || [c.name, c.phone, c.email, c.category].join(' ').toLowerCase().includes(s));
    const groups = {}; f.forEach(c => (groups[c.category || 'Kita'] ||= []).push(c));
    listBox.replaceChildren(...(f.length ? Object.entries(groups).map(([g, arr]) => h('div', { class: 'card' }, h('h3', {}, g), arr.map(c => h('div', { class: 'row' },
      h('div', { class: 'grow', onclick: () => contactForm(c) }, h('div', { class: 't' }, c.name), h('div', { class: 's' }, [c.phone, c.email].filter(Boolean).join(' · '))),
      c.phone && h('a', { class: 'icon-btn', style: 'display:grid;place-items:center;text-decoration:none', href: 'tel:' + c.phone.replace(/\s/g, '') }, '📞'))))) : [h('div', { class: 'empty' }, 'Kontaktų nėra')]));
  };
  search.addEventListener('input', draw); draw();
  layout('Kontaktai', [search, listBox], { back: true, fab: () => contactForm() });
}
function contactForm(c) {
  const name = inp({ value: c?.name || '' }), phone = inp({ type: 'tel', value: c?.phone || '' }), email = inp({ type: 'email', value: c?.email || '' }), addr = inp({ value: c?.address || '' });
  const cat = h('select', {}, CONTACT_CATS.map(x => h('option', { selected: x === (c?.category || 'Kita') }, x)));
  const notes = h('textarea', {}, c?.notes || '');
  sheet(c ? c.name : 'Naujas kontaktas', [field('Vardas', name), field('Kategorija', cat), field('Telefonas', phone), field('El. paštas', email), field('Adresas', addr),
    c?.address && h('a', { class: 'btn ghost', href: 'https://maps.apple.com/?q=' + encodeURIComponent(c.address), target: '_blank' }, 'Atidaryti žemėlapyje'), field('Pastabos', notes)], {
    onSave: async () => {
      if (!name.value.trim()) return false;
      const row = { family_id: fid(), name: name.value.trim(), category: cat.value, phone: phone.value || null, email: email.value || null, address: addr.value || null, notes: notes.value || null };
      if (c) await q(sb.from('contacts').update(row).eq('id', c.id)); else await q(sb.from('contacts').insert(row));
      route();
    },
    onDelete: c && (async () => { await q(sb.from('contacts').delete().eq('id', c.id)); route(); })
  });
}


/* Failas saugykloje gali būti naudojamas ir renginyje, ir dokumentuose – triname tik nebenaudojamus */
async function removeUnusedFiles(paths) {
  paths = [...new Set(paths.filter(Boolean))]; if (!paths.length) return;
  const [docs, evs] = await Promise.all([
    q(sb.from('documents').select('path').eq('family_id', fid()).in('path', paths)),
    q(sb.from('events').select('attachments').eq('family_id', fid()).not('attachments', 'eq', '[]'))
  ]);
  const used = new Set([...docs.map(d => d.path), ...evs.flatMap(e => (e.attachments || []).map(a => a.path))]);
  const free = paths.filter(p => !used.has(p));
  if (free.length) await sb.storage.from('family').remove(free);
}
/* ---------- Dokumentai ---------- */
const docIcon = m => m?.includes('pkpass') ? '🎫' : m?.includes('pdf') ? '📕' : m?.startsWith('image') ? '🖼️' : m?.includes('sheet') || m?.includes('excel') ? '📊' : m?.includes('word') ? '📘' : '📄';
async function openDoc(d) { const w = window.open('', '_blank'); try { const { data } = await sb.storage.from('family').createSignedUrl(d.path, 600); if (w) w.location = data.signedUrl; else location.href = data.signedUrl; } catch (x) { w?.close(); err(x); } }
async function docFolders() {
  const [fs, docs] = await Promise.all([
    q(sb.from('document_folders').select('*').eq('family_id', fid()).order('name')),
    q(sb.from('documents').select('*').eq('family_id', fid()).order('created_at', { ascending: false }))
  ]);
  const names = [...new Set([...fs.map(f => f.name), ...docs.map(d => d.folder || 'Bendri')])].sort((x, y) => x.localeCompare(y, 'lt'));
  return { fs, docs, names };
}
async function docsView(folderArg) {
  const folder = folderArg ? decodeURIComponent(folderArg) : null;
  const { fs, docs, names } = await docFolders();
  if (!folder) {
    layout('Dokumentai', names.length ? h('div', { class: 'card' }, names.map(n => {
      const cnt = docs.filter(d => (d.folder || 'Bendri') === n).length;
      return h('a', { class: 'row', href: '#/docs/' + encodeURIComponent(n), style: 'text-decoration:none;color:inherit' }, h('span', { style: 'font-size:28px' }, '📁'),
        h('div', { class: 'grow' }, h('div', { class: 't' }, n), h('div', { class: 's' }, cnt ? `${cnt} failai` : 'tuščias')), h('span', { class: 'muted' }, '›'));
    })) : h('div', { class: 'empty' }, 'Sukurkite aplanką (pvz. „Draudimai“, „Garantijos“, „Vaikų dokumentai“) ir įkelkite failus. Spauskite +'),
    { back: true, fab: () => docMenu(null, names) });
    return;
  }
  const shown = docs.filter(d => (d.folder || 'Bendri') === folder);
  const fRow = fs.find(f => f.name === folder);
  layout('📁 ' + folder, [
    shown.length ? h('div', { class: 'card' }, shown.map(d => h('div', { class: 'row' }, h('span', { style: 'font-size:24px' }, docIcon(d.mime)),
      h('div', { class: 'grow', onclick: () => openDoc(d) }, h('div', { class: 't' }, d.title), h('div', { class: 's' }, `${new Date(d.created_at).toLocaleDateString('lt-LT')}${d.size ? ' · ' + Math.round(d.size / 1024) + ' KB' : ''}`)),
      h('button', { class: 'btn ghost', onclick: () => docEdit(d, names) }, '⋯'))))
      : h('div', { class: 'empty' }, 'Aplankas tuščias. Spauskite +, kad įkeltumėte failą.'),
    h('button', { class: 'btn ghost', onclick: () => folderEdit(folder, fRow, shown) }, 'Aplanko nustatymai')
  ], { back: true, fab: () => docMenu(folder, names) });
}
function docMenu(folder, names) {
  const close = sheet(folder ? `Pridėti į „${folder}“` : 'Pridėti', [
    h('button', { class: 'btn block big-opt', onclick: () => { close(); docForm(folder, names); } }, '📄 Įkelti failą', h('small', {}, 'PDF, nuotrauka, Word, Excel ar kt. Galima nufotografuoti')),
    h('button', { class: 'btn sec block big-opt', onclick: () => { close(); folderForm(); } }, '📁 Pridėti aplanką', h('small', {}, 'pvz. Draudimai, Garantijos, Sveikata'))
  ]);
}
function folderForm() {
  const name = inp({ placeholder: 'Aplanko pavadinimas' });
  sheet('Naujas aplankas', [field('Pavadinimas', name)], {
    saveText: 'Sukurti',
    onSave: async () => {
      const n = name.value.trim(); if (!n) { toast('Įrašykite pavadinimą'); return false; }
      try { await q(sb.from('document_folders').insert({ family_id: fid(), name: n })); } catch (x) { if (!/duplicate|unique/i.test(x.message)) throw x; }
      location.hash = '#/docs/' + encodeURIComponent(n);
    }
  });
}
function folderEdit(folder, fRow, files) {
  const name = inp({ value: folder });
  sheet('Aplankas', [field('Pavadinimas', name), files.length > 0 && h('p', { class: 'small muted' }, `Ištrinant aplanką bus ištrinti ir ${files.length} jame esantys failai.`)], {
    onSave: async () => {
      const n = name.value.trim(); if (!n || n === folder) return;
      if (fRow) await q(sb.from('document_folders').update({ name: n }).eq('id', fRow.id)); else await q(sb.from('document_folders').insert({ family_id: fid(), name: n }));
      if (files.length) await q(sb.from('documents').update({ folder: n }).eq('family_id', fid()).eq('folder', folder));
      location.hash = '#/docs/' + encodeURIComponent(n);
    },
    onDelete: async () => {
      if (files.length) { await q(sb.from('documents').delete().eq('family_id', fid()).eq('folder', folder)); await removeUnusedFiles(files.map(f => f.path)); }
      if (fRow) await q(sb.from('document_folders').delete().eq('id', fRow.id));
      location.hash = '#/docs';
    }
  });
}
function folderSelect(current, names) {
  const all = [...new Set([...(names || []), current || 'Bendri'])];
  return h('select', {}, all.map(n => h('option', { selected: n === (current || 'Bendri') }, n)));
}
function docForm(folder, names) {
  const title = inp({ placeholder: 'pvz. Automobilio draudimas' });
  const sel = folderSelect(folder, names);
  let files = []; const lbl = h('div', { class: 'muted small' }, 'Failas nepasirinktas');
  sheet('Įkelti failą', [
    h('button', { class: 'btn sec block', type: 'button', style: 'margin-bottom:6px', onclick: async () => { const f = await pickFiles({ accept: '*/*', multiple: true }); if (f.length) { files = f; lbl.textContent = f.map(x => x.name).join(', '); if (!title.value && f.length === 1) title.value = f[0].name.replace(/\.[^.]+$/, ''); } } }, '📎 Pasirinkti failą / nufotografuoti'), lbl,
    h('div', { style: 'height:10px' }), field('Pavadinimas', title), field('Aplankas', sel)], {
    saveText: 'Įkelti',
    onSave: async () => {
      if (!files.length) { toast('Pasirinkite failą'); return false; }
      const done = busy(`Įkeliama ${files.length}…`);
      try {
        for (const file of files) {
          const p = await upload('docs', file, false);
          await q(sb.from('documents').insert({ family_id: fid(), title: (files.length === 1 && title.value.trim()) || file.name.replace(/\.[^.]+$/, ''), folder: sel.value, path: p, mime: file.type, size: file.size }));
        }
      } finally { done(); }
      const target = '#/docs/' + encodeURIComponent(sel.value);
      if (location.hash === target) route(); else location.hash = target;
    }
  });
}
function docEdit(d, names) {
  const title = inp({ value: d.title }); const sel = folderSelect(d.folder, names);
  sheet('Dokumentas', [field('Pavadinimas', title), field('Perkelti į aplanką', sel), h('button', { class: 'btn sec block', type: 'button', onclick: () => openDoc(d) }, 'Atidaryti')], {
    onSave: async () => { await q(sb.from('documents').update({ title: title.value.trim() || d.title, folder: sel.value }).eq('id', d.id)); route(); },
    onDelete: async () => { await q(sb.from('documents').delete().eq('id', d.id)); await removeUnusedFiles([d.path]); route(); }
  });
}

/* ---------- Receptai ---------- */
// Paieška be lietuviškų raidžių: „vistiena“ randa ir „Vištienos filė“. Visi įrašyti žodžiai turi tikti, tvarka nesvarbi.
const foldLt = t => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const recipeHay = r => ' ' + foldLt([r.title, r.tags, r.ingredients, r.category, r.meal_type].filter(Boolean).join(' ')).replace(/[^\p{L}\p{N}]+/gu, ' ');
function recipeMatcher(text) {
  const words = foldLt(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => {
    const st = w.replace(/[aeiouys]+$/, ''); // žodžio šaknis be galūnės
    return [w, w.length >= 4 && st.length >= 3 ? ' ' + st : null];
  });
  return r => { if (!words.length) return true; const t = recipeHay(r); return words.every(([w, st]) => t.includes(w) || (st && t.includes(st))); };
}
const MEAL_TYPES = ['Pusryčiai', 'Priešpiečiai', 'Pietūs', 'Vakarienė', 'Garnyrai', 'Užkandžiai', 'Desertai', 'Kokteiliai'];
const COCKTAIL_CATS = ['Alkoholiniai kokteiliai', 'Nealkoholiniai kokteiliai'];
const GARNISH_CATS = ['Bulvių garnyrai', 'Daržovių garnyrai', 'Kruopos ir ryžiai'];
const RECIPE_CATS = ['Sriubos', 'Troškiniai', 'Kepsniai', 'Mėsos patiekalai', 'Paukštiena', 'Žuvis', 'Makaronai', 'Salotos', 'Daržovių patiekalai', 'Košės', 'Blynai', 'Kepiniai', 'Desertai', 'Padažai', 'Gėrimai', ...GARNISH_CATS, ...COCKTAIL_CATS, 'Kita'];
const CAT_ICON = { 'Bulvių garnyrai': '🥔', 'Daržovių garnyrai': '🥕', 'Kruopos ir ryžiai': '🍚', 'Sriubos': '🍲', 'Troškiniai': '🥘', 'Kepsniai': '🥩', 'Mėsos patiekalai': '🍖', 'Paukštiena': '🍗', 'Žuvis': '🐟', 'Makaronai': '🍝', 'Salotos': '🥗', 'Daržovių patiekalai': '🥦', 'Košės': '🥣', 'Blynai': '🥞', 'Kepiniai': '🥐', 'Desertai': '🍰', 'Padažai': '🫙', 'Gėrimai': '🥤', 'Alkoholiniai kokteiliai': '🍹', 'Nealkoholiniai kokteiliai': '🧃', 'Kita': '🍽️' };
let recipeMeal = 'Visi', cocktailCat = 'Visi';
const recipeImg = (r, url) => r.photo_path ? url(r.photo_path) : r.image_url || null;
async function recipesView() {
  const rs = await q(sb.from('recipes').select('*').eq('family_id', fid()).order('title'));
  const url = await signed(rs.map(r => r.photo_path).filter(Boolean));
  const search = inp({ class: 'inp', placeholder: '🔍 Ieškoti recepto ar ingrediento', style: 'margin-bottom:10px' });
  const chips = h('div', { class: 'chips scroll' });
  const sub = h('div', { class: 'seg' });
  const box = h('div');
  const draw = () => {
    chips.replaceChildren(...['Visi', 'Kokteiliai', ...MEAL_TYPES.filter(m => m !== 'Kokteiliai')].map(m => h('button', { class: 'chip' + (m === recipeMeal ? ' on' : ''), onclick: () => { recipeMeal = m; draw(); } }, m === 'Kokteiliai' ? '🍹 ' + m : m)));
    const bar = recipeMeal === 'Kokteiliai'; sub.hidden = !bar;
    sub.replaceChildren(...[['Visi', 'Visi'], [COCKTAIL_CATS[0], 'Alkoholiniai'], [COCKTAIL_CATS[1], 'Nealkoholiniai']].map(([c, l]) => h('button', { class: c === cocktailCat ? 'on' : '', onclick: () => { cocktailCat = c; draw(); } }, l)));
    const s = search.value.trim();
    const found = rs.filter(recipeMatcher(s));
    let f = found.filter(r => (recipeMeal === 'Visi' || r.meal_type === recipeMeal) && (!bar || cocktailCat === 'Visi' || r.category === cocktailCat));
    const wide = s && !f.length && found.length; if (wide) f = found; // pasirinktoje skiltyje nėra – rodome iš visų
    const groups = {}; f.forEach(r => (groups[r.category || 'Kita'] ||= []).push(r));
    const order = Object.keys(groups).sort((x, y) => RECIPE_CATS.indexOf(x) - RECIPE_CATS.indexOf(y));
    box.replaceChildren(...(wide ? [h('div', { class: 'empty', style: 'padding:8px' }, `Skiltyje „${recipeMeal}“ nerasta – rodoma iš visų receptų`)] : []), ...(f.length ? order.map(g => h('div', { class: 'card' }, h('h3', {}, `${CAT_ICON[g] || '🍽️'} ${g} (${groups[g].length})`), groups[g].map(r => h('a', { class: 'row', href: '#/recipe/' + r.id, style: 'text-decoration:none;color:inherit' },
      recipeImg(r, url) ? h('img', { src: recipeImg(r, url), style: 'width:56px;height:56px;border-radius:12px;object-fit:cover', referrerpolicy: 'no-referrer' }) : h('span', { style: 'font-size:30px;width:56px;text-align:center' }, CAT_ICON[r.category] || '🍲'),
      h('div', { class: 'grow' }, h('div', { class: 't' }, r.title), h('div', { class: 's' }, [r.meal_type, r.minutes && '⏱ ' + r.minutes + ' min.', r.servings && r.servings + ' porc.'].filter(Boolean).join(' · ')))))))
      : [h('div', { class: 'empty' }, bar && !s ? 'Kokteilių čia dar nėra. Spauskite +, kad pridėtumėte.' : rs.length ? 'Nieko nerasta' : 'Receptų dar nėra. Spauskite +, kad įkeltumėte iš nuorodos, nuotraukos arba įrašytumėte ranka.')]));
  };
  search.addEventListener('input', draw); draw();
  layout('Receptai', [search, chips, sub, box], { back: true, fab: newRecipeMenu });
}
function newRecipeMenu() {
  const close = sheet('Naujas receptas', [
    h('button', { class: 'btn block big-opt', onclick: () => { close(); importFromUrl(); } }, '🔗 Iš nuorodos', h('small', {}, 'Įklijuokite recepto svetainės adresą')),
    h('button', { class: 'btn block big-opt', onclick: () => { close(); importFromImage(); } }, '📷 Iš nuotraukų', h('small', {}, 'Galite pasirinkti kelias: Pinterest, ekrano nuotraukos, knygos puslapiai')),
    h('button', { class: 'btn sec block big-opt', onclick: () => { close(); recipeForm(); } }, '✍️ Įrašyti ranka')
  ]);
}
const AI_ERR = {
  no_ai_key: 'Automatinis atpažinimas dar neįjungtas (reikia DI rakto). Užpildykite likusią dalį ranka.',
  not_recipe: 'Čia recepto neatpažinta.', fetch_failed: 'Nepavyko atidaryti svetainės.', bad_url: 'Neteisinga nuoroda.',
  ai_failed: 'DI atpažinimas nepavyko, bandykite dar kartą.', ai_busy: 'Google DI šiuo metu perkrautas. Palaukite minutę ir spauskite „Bandyti dar kartą“.', ai_key_bad: 'DI raktas neteisingas – patikrinkite GEMINI_API_KEY Supabase nustatymuose.', ai_parse: 'Nepavyko sudėlioti recepto.', no_image: 'Nepavyko perskaityti nuotraukos.'
};
function busy(text) {
  const t = h('span', {}, text);
  const el = h('div', { class: 'busy' }, h('div', { class: 'spin' }), t);
  document.body.append(el);
  const done = () => el.remove(); done.text = (x) => { t.textContent = x; }; return done;
}
async function callRecipe(body) {
  const { data, error } = await withTimeout(sb.functions.invoke('recipe', { body }), 110000, 'ai_timeout');
  if (error) throw error;
  return data || {};
}
function draftFrom(d) {
  return {
    title: d.title || '', minutes: d.minutes || null, servings: d.servings || null, tags: d.tags || '',
    ingredients: Array.isArray(d.ingredients) ? d.ingredients.join('\n') : (d.ingredients || ''),
    steps: Array.isArray(d.steps) ? d.steps.map((x, i) => /^\d+[.)]/.test(x) || /^—/.test(x) ? x : `${i + 1}. ${x}`).join('\n') : (d.steps || ''),
    meal_type: MEAL_TYPES.includes(d.meal_type) ? d.meal_type : null, category: RECIPE_CATS.includes(d.category) ? d.category : null,
    image_url: d.image_url || null, source_url: d.source_url || null, photo_path: d.photo_path || null
  };
}
function importFromUrl() {
  const u = inp({ type: 'url', placeholder: 'https://…', inputmode: 'url' });
  const pasteBtn = navigator.clipboard?.readText && h('button', { type: 'button', class: 'chip', onclick: async () => { try { u.value = (await navigator.clipboard.readText()).trim(); } catch { } } }, '📋 Įklijuoti');
  sheet('Receptas iš nuorodos', [field('Recepto nuoroda', u), pasteBtn, h('p', { class: 'small muted' }, 'Programėlė pati ištrauks pavadinimą, nuotrauką, ingredientus, laiką ir gaminimo eigą. Prieš išsaugant viską galėsite pataisyti.')], {
    saveText: 'Ištraukti',
    onSave: async () => {
      let v = u.value.trim(); if (!v) { toast('Įklijuokite nuorodą'); return false; }
      if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
      const done = busy('Skaitomas receptas…');
      let d; try { d = await callRecipe({ mode: 'url', url: v }); } finally { done(); }
      if (d.error) toast(AI_ERR[d.error] || 'Nepavyko ištraukti recepto');
      setTimeout(() => recipeForm(null, draftFrom({ ...d, source_url: v })), 50);
    }
  });
}
async function recognizeImage(paths) {
  paths = [].concat(paths);
  const done = busy(paths.length > 1 ? `Kuriamas receptas iš ${paths.length} nuotraukų…` : 'Atpažįstamas receptas iš nuotraukos…');
  let d = {};
  try { d = await callRecipe({ mode: 'image', paths }); } catch (x) { d = { error: x?.message === 'ai_timeout' ? 'ai_busy' : 'ai_failed' }; console.error(x); } finally { done(); }
  const draft = draftFrom({ ...d, photo_path: paths[0] });
  if (d.error) { draft._error = AI_ERR[d.error] || 'Nepavyko atpažinti'; draft._retry = () => recognizeImage(paths); }
  recipeForm(null, draft);
}
async function importFromImage() {
  let files = await pickFiles({ multiple: true }); if (!files.length) return;
  if (files.length > 6) { toast('Naudojamos pirmos 6 nuotraukos'); files = files.slice(0, 6); }
  const done = busy('Įkeliama nuotrauka…');
  const paths = [];
  try {
    for (let i = 0; i < files.length; i++) {
      done.text(files.length > 1 ? `Įkeliama nuotrauka ${i + 1} iš ${files.length}…` : 'Įkeliama nuotrauka…');
      try { paths.push(await withTimeout(upload('recipes', files[i], true, 1400), 60000)); } catch (x) { console.error(x); }
    }
  } finally { done(); }
  if (!paths.length) { toast('Nepavyko įkelti nuotraukos – patikrinkite internetą ir bandykite dar kartą'); return; }
  if (paths.length < files.length) toast(`Įkelta ${paths.length} iš ${files.length} nuotraukų`);
  recognizeImage(paths);
}
async function recipeView(id) {
  const [r] = await q(sb.from('recipes').select('*').eq('id', id));
  if (!r) { location.hash = '#/recipes'; return; }
  const url = await signed([r.photo_path].filter(Boolean));
  const ingr = (r.ingredients || '').split('\n').map(s => s.trim()).filter(Boolean);
  const img = recipeImg(r, url);
  layout(r.title, [
    img && h('img', { src: img, referrerpolicy: 'no-referrer', style: 'width:100%;border-radius:16px;margin-bottom:12px;max-height:300px;object-fit:cover' }),
    h('div', { class: 'chips' }, r.meal_type && h('span', { class: 'chip' }, r.meal_type), r.category && h('span', { class: 'chip' }, (CAT_ICON[r.category] || '') + ' ' + r.category),
      r.minutes && h('span', { class: 'chip' }, '⏱ ' + r.minutes + ' min.'), r.servings && h('span', { class: 'chip' }, '🍽 ' + r.servings + ' porc.')),
    ingr.length > 0 && h('button', { class: 'btn block', style: 'margin-bottom:12px', onclick: () => ingredientsToList(ingr, r.title) }, '🛒 Ingredientus į pirkinių sąrašą'),
    h('div', { class: 'card' }, h('h3', {}, `Ingredientai (${ingr.length})`), ingr.length ? ingr.map(i => h('div', { class: 'row' }, h('span', { class: 'dot', style: 'background:var(--acc)' }), h('div', { class: 'grow' }, i))) : h('div', { class: 'muted small' }, '—')),
    h('div', { class: 'card' }, h('h3', {}, 'Gaminimas'), (r.steps || '—').split('\n').filter(x => x.trim()).map(st => h('p', { class: 'step' }, st))),
    r.source_url && h('a', { class: 'btn ghost', href: r.source_url, target: '_blank' }, '🔗 Originalus receptas'),
    h('div', { class: 'two', style: 'margin-top:8px' }, h('button', { class: 'btn', onclick: () => mealForm(null, ymd(new Date()), r.id) }, '📅 Į planą'), h('button', { class: 'btn sec', onclick: () => recipeForm(r) }, 'Redaguoti'))
  ], { back: true });
}
async function shoppingList() {
  let [l] = await q(sb.from('lists').select('*').eq('family_id', fid()).order('created_at').limit(1));
  if (!l) [l] = await q(sb.from('lists').insert({ family_id: fid(), name: 'Pirkiniai', kind: 'shopping' }).select());
  return l;
}
async function toShopping(lines) {
  try {
    const l = await shoppingList();
    await q(sb.from('list_items').insert(lines.map(t => ({ family_id: fid(), list_id: l.id, text: t }))));
    sb.rpc('notify_list_update', { p_list: l.id, p_added: lines, p_checked: [] }).then(() => { }, () => { });
    toast(`Pridėta į „${l.name}“: ${lines.length}`);
  } catch (x) { err(x); }
}
async function ingredientsToList(ingr, title) {
  const lists = await q(sb.from('lists').select('*').eq('family_id', fid()).order('created_at'));
  const sel = h('select', {}, lists.map(l => h('option', { value: l.id }, l.name)), h('option', { value: '__new' }, '+ Naujas sąrašas…'));
  if (!lists.length) sel.value = '__new';
  const checks = ingr.map(t => { const c = inp({ type: 'checkbox', checked: true }); return { c, t, el: h('label', { class: 'row', style: 'gap:12px' }, c, h('span', { class: 'grow' }, t)) }; });
  const all = h('button', { type: 'button', class: 'btn ghost', onclick: () => { const on = !checks.every(x => x.c.checked); checks.forEach(x => x.c.checked = on); } }, 'Žymėti / nužymėti visus');
  sheet('Į pirkinių sąrašą', [field('Sąrašas', sel), all, h('div', { class: 'card', style: 'padding:4px 12px' }, checks.map(x => x.el))], {
    saveText: 'Pridėti',
    onSave: async () => {
      const lines = checks.filter(x => x.c.checked).map(x => x.t);
      if (!lines.length) { toast('Nieko nepažymėta'); return false; }
      let lid = sel.value, lname = sel.selectedOptions[0]?.textContent;
      if (lid === '__new') {
        const n = prompt('Naujo sąrašo pavadinimas', 'Pirkiniai'); if (!n) return false;
        const [l] = await q(sb.from('lists').insert({ family_id: fid(), name: n.trim(), kind: 'shopping' }).select()); lid = l.id; lname = l.name;
      }
      await q(sb.from('list_items').insert(lines.map(t => ({ family_id: fid(), list_id: lid, text: t }))));
      sb.rpc('notify_list_update', { p_list: lid, p_added: lines, p_checked: [] }).then(() => { }, () => { });
      toast(`✓ ${lines.length} ingred. į „${lname}“`);
    }
  });
}
function recipeForm(r, draft) {
  const v = { ...(r || draft || {}) };
  // Kuriant iš „Kokteiliai“ skilties – valgis ir grupė parenkami iš karto
  if (!r && location.hash.startsWith('#/recipes') && recipeMeal === 'Kokteiliai') {
    v.meal_type = 'Kokteiliai';
    if (!COCKTAIL_CATS.includes(v.category)) v.category = cocktailCat === 'Visi' ? null : cocktailCat;
  }
  const title = inp({ value: v.title || '' }), minutes = inp({ type: 'number', inputmode: 'numeric', value: v.minutes || '' }), servings = inp({ type: 'number', inputmode: 'numeric', value: v.servings || '' });
  const meal = h('select', {}, h('option', { value: '' }, '— pasirinkite —'), MEAL_TYPES.map(m => h('option', { selected: m === v.meal_type }, m)));
  const cat = h('select');
  const drawCats = cur => cat.replaceChildren(h('option', { value: '' }, '— pasirinkite —'),
    ...RECIPE_CATS.filter(c => COCKTAIL_CATS.includes(c) === (meal.value === 'Kokteiliai')).map(c => h('option', { selected: c === cur }, c)));
  drawCats(v.category); meal.addEventListener('change', () => drawCats(cat.value));
  const tags = inp({ value: v.tags || '', placeholder: 'pvz. greita, vaikams' });
  const ingr = h('textarea', { placeholder: 'Kiekvienas ingredientas naujoje eilutėje', style: 'min-height:140px' }, v.ingredients || '');
  const steps = h('textarea', { placeholder: 'Gaminimo eiga', style: 'min-height:160px' }, v.steps || '');
  const src = inp({ value: v.source_url || '', placeholder: 'https://…' });
  let photo = null; let photoPath = v.photo_path || null;
  const prev = h('div', { class: 'recipe-prev' });
  const drawPrev = async () => {
    let src2 = null;
    if (photo) src2 = URL.createObjectURL(photo); else if (photoPath) src2 = (await signed([photoPath]))(photoPath); else if (v.image_url) src2 = v.image_url;
    prev.replaceChildren(...(src2 ? [h('img', { src: src2, referrerpolicy: 'no-referrer' })] : []));
  };
  drawPrev();
  let closeForm;
  const banner = draft?._error && h('div', { class: 'ai-err' }, h('div', {}, '⚠️ ' + draft._error),
    draft._retry && h('button', { class: 'btn', type: 'button', onclick: () => { closeForm && closeForm(); draft._retry(); } }, '🔄 Bandyti dar kartą'));
  closeForm = sheet(r ? 'Redaguoti receptą' : (draft ? 'Patikrinkite receptą' : 'Naujas receptas'), [banner, prev,
    h('button', { class: 'btn sec', type: 'button', style: 'margin-bottom:12px', onclick: async () => { const [f] = await pickFiles(); if (f) { photo = f; drawPrev(); } } }, '📷 ' + (prev.childElementCount ? 'Keisti nuotrauką' : 'Pridėti nuotrauką')),
    field('Pavadinimas', title), h('div', { class: 'two' }, field('Valgis', meal), field('Grupė', cat)),
    h('div', { class: 'two' }, field('Laikas, min.', minutes), field('Porcijos', servings)), field('Ingredientai', ingr), field('Gaminimas', steps), field('Žymos', tags), field('Šaltinis', src)], {
    onSave: async () => {
      if (!title.value.trim()) { toast('Įrašykite pavadinimą'); return false; }
      if (!meal.value || !cat.value) { toast('Pasirinkite valgį ir grupę'); return false; }
      const row = { family_id: fid(), title: title.value.trim(), minutes: +minutes.value || null, servings: +servings.value || null, tags: tags.value || null, ingredients: ingr.value, steps: steps.value, meal_type: meal.value, category: cat.value, source_url: src.value.trim() || null };
      if (photo) row.photo_path = await upload('recipes', photo); else if (photoPath && !r) row.photo_path = photoPath;
      if (!r && v.image_url) row.image_url = v.image_url;
      if (r) { await q(sb.from('recipes').update(row).eq('id', r.id)); route(); }
      else { const [n] = await q(sb.from('recipes').insert(row).select()); location.hash = '#/recipe/' + n.id; }
    },
    onDelete: r && (async () => { await q(sb.from('recipes').delete().eq('id', r.id)); location.hash = '#/recipes'; })
  });
}

/* ---------- Patiekalų planas (savaitės meniu) ---------- */
const SLOTS = ['pusryčiai', 'priešpiečiai', 'pietūs', 'vakarienė', 'užkandis'];
const SLOT_MEAL = { 'pusryčiai': ['Pusryčiai'], 'priešpiečiai': ['Priešpiečiai', 'Užkandžiai'], 'pietūs': ['Pietūs'], 'vakarienė': ['Vakarienė'], 'užkandis': ['Užkandžiai', 'Desertai'] };
const SLOT_ICON = { 'pusryčiai': '🍳', 'priešpiečiai': '🥪', 'pietūs': '🍲', 'vakarienė': '🍽️', 'užkandis': '🍎' };
const peopleCount = () => S.family?.meal_people || 4;
let recipeCache = null;
async function allRecipes(force) {
  if (!recipeCache || force) recipeCache = await q(sb.from('recipes').select('id,title,meal_type,category,servings,minutes,ingredients,photo_path,image_url').eq('family_id', fid()).order('title'));
  return recipeCache;
}
function pickForSlot(recipes, slot, avoid) {
  const types = SLOT_MEAL[slot] || [];
  let pool = recipes.filter(r => types.includes(r.meal_type) && !avoid.has(r.id));
  if (!pool.length) pool = recipes.filter(r => types.includes(r.meal_type));
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

async function mealsView() {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  S.mealWeek ||= addDays(t, -((t.getDay() + 6) % 7));
  const w0 = S.mealWeek, w1 = addDays(w0, 6);
  const [meals, recipes] = await Promise.all([
    q(sb.from('meals').select('*, recipes(id,title,ingredients,servings,photo_path,image_url,minutes)').eq('family_id', fid()).gte('date', ymd(w0)).lte('date', ymd(w1))),
    allRecipes(true)
  ]);
  const urls = await signed(meals.map(m => m.recipes?.photo_path).filter(Boolean));
  const shift = n => { S.mealWeek = addDays(w0, 7 * n); mealsView(); };
  const days = [...Array(7)].map((_, i) => addDays(w0, i));
  const swap = async m => {
    const used = new Set(meals.map(x => x.recipe_id).filter(Boolean));
    const r = pickForSlot(recipes, m.slot, used);
    if (!r) return toast('Šiam valgiui receptų nėra');
    await q(sb.from('meals').update({ recipe_id: r.id, title: null }).eq('id', m.id)); mealsView();
  };
  layout('Savaitės meniu', [
    h('div', { class: 'cal-head' }, h('button', { class: 'btn ghost', onclick: () => shift(-1) }, '‹'), h('b', { style: 'font-size:16px' }, `${LT_MONTHS_GEN[w0.getMonth()]} ${w0.getDate()} – ${LT_MONTHS_GEN[w1.getMonth()]} ${w1.getDate()} d.`), h('button', { class: 'btn ghost', onclick: () => shift(1) }, '›')),
    h('div', { class: 'two', style: 'margin-bottom:10px' },
      h('button', { class: 'btn', onclick: () => suggestMenu(w0, meals, recipes) }, '✨ Pasiūlyk meniu'),
      h('button', { class: 'btn sec', onclick: () => weekShoppingList(meals) }, '🛒 Į pirkinių sąrašą')),
    h('div', { class: 'muted small', style: 'margin:-2px 0 10px;text-align:center' }, `Valgytojų: ${peopleCount()} · `, h('a', { href: 'javascript:void 0', onclick: peopleForm }, 'keisti')),
    days.map(d => {
      const k = ymd(d); const dm = meals.filter(m => m.date === k).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
      return h('div', { class: 'card day' + (k === ymd(t) ? ' today' : '') }, h('h4', {}, dayLabel(d)),
        dm.map(m => {
          const img = m.recipes && recipeImg(m.recipes, urls);
          return h('div', { class: 'mslot', onclick: () => m.recipes ? (location.hash = '#/recipe/' + m.recipes.id) : mealForm(m) },
            img ? h('img', { src: img, referrerpolicy: 'no-referrer', loading: 'lazy' }) : h('span', { class: 'mico' }, SLOT_ICON[m.slot] || '🍽️'),
            h('div', { class: 'grow' }, h('div', { class: 'lb' }, m.slot), h('div', { class: 'tt' }, m.recipes?.title || m.title)),
            m.recipe_id && h('button', { class: 'ib', title: 'Kitas receptas', onclick: e => { e.stopPropagation(); swap(m); } }, '🔄'),
            h('button', { class: 'ib', title: 'Keisti', onclick: e => { e.stopPropagation(); mealForm(m); } }, '✏️'),
            h('button', { class: 'ib', title: 'Pašalinti', onclick: async e => { e.stopPropagation(); await q(sb.from('meals').delete().eq('id', m.id)); mealsView(); } }, '✕'));
        }),
        h('button', { class: 'btn ghost', style: 'padding:4px 0', onclick: () => mealForm(null, k) }, '+ Pridėti'));
    }),
    meals.length > 0 && h('button', { class: 'btn ghost block', style: 'margin-top:6px', onclick: async () => { if (!confirm('Išvalyti visą šios savaitės meniu?')) return; await q(sb.from('meals').delete().eq('family_id', fid()).gte('date', ymd(w0)).lte('date', ymd(w1))); mealsView(); } }, '🗑 Išvalyti savaitę')
  ], { back: true });
}

function peopleForm() {
  const n = inp({ type: 'number', inputmode: 'numeric', min: 1, max: 20, value: peopleCount() });
  sheet('Kiek žmonių valgo?', [field('Valgytojų skaičius', n), h('p', { class: 'small muted' }, 'Pagal šį skaičių perskaičiuojami ingredientų kiekiai pirkinių sąraše (pvz. receptas 2 porcijoms, valgo 4 – kiekiai dvigubinami).')], {
    onSave: async () => {
      const v = Math.max(1, Math.min(20, +n.value || 4));
      await q(sb.from('families').update({ meal_people: v }).eq('id', fid()));
      S.family.meal_people = v; mealsView();
    }
  });
}

function suggestMenu(w0, meals, recipes) {
  const slotChecks = ['pusryčiai', 'pietūs', 'vakarienė', 'priešpiečiai', 'užkandis'].map(s => {
    const c = inp({ type: 'checkbox', checked: ['pusryčiai', 'pietūs', 'vakarienė'].includes(s) });
    return { s, c, el: h('label', { class: 'row', style: 'gap:12px' }, c, h('span', { class: 'grow' }, (SLOT_ICON[s] || '') + ' ' + s[0].toUpperCase() + s.slice(1)), h('span', { class: 'muted small' }, recipes.filter(r => SLOT_MEAL[s].includes(r.meal_type)).length + ' rec.')) };
  });
  const dayChecks = [...Array(7)].map((_, i) => { const d = addDays(w0, i); const c = inp({ type: 'checkbox', checked: true }); return { d, c, el: h('label', { class: 'chip-check' }, c, LT_WD_LONG[d.getDay()].slice(0, 3)) }; });
  const replace = inp({ type: 'checkbox' });
  sheet('✨ Pasiūlyti savaitės meniu', [
    h('p', { class: 'small muted' }, 'Programėlė parinks įvairius receptus iš jūsų receptų (be pasikartojimų per savaitę). Vėliau bet kurį patiekalą galėsite pakeisti 🔄 mygtuku.'),
    h('div', { class: 'card', style: 'padding:4px 12px' }, slotChecks.map(x => x.el)),
    h('div', { class: 'field' }, h('span', {}, 'Dienos'), h('div', { class: 'chips' }, dayChecks.map(x => x.el))),
    h('label', { class: 'row', style: 'gap:12px' }, replace, h('span', { class: 'grow' }, 'Pakeisti ir jau suplanuotus patiekalus'))
  ], {
    saveText: 'Sudaryti',
    onSave: async () => {
      const slots = slotChecks.filter(x => x.c.checked).map(x => x.s);
      const ds = dayChecks.filter(x => x.c.checked).map(x => ymd(x.d));
      if (!slots.length || !ds.length) { toast('Pasirinkite valgius ir dienas'); return false; }
      // Neseniai (praėjusios 2 sav.) valgytų receptų vengiame
      const recent = await q(sb.from('meals').select('recipe_id').eq('family_id', fid()).gte('date', ymd(addDays(w0, -14))).lt('date', ymd(w0)));
      const avoid = new Set(recent.map(x => x.recipe_id).filter(Boolean));
      const keep = replace.checked ? [] : meals;
      keep.forEach(m => m.recipe_id && avoid.add(m.recipe_id));
      if (replace.checked) {
        const ids = meals.filter(m => ds.includes(m.date) && slots.includes(m.slot)).map(m => m.id);
        if (ids.length) await q(sb.from('meals').delete().in('id', ids));
      }
      const rows = [];
      for (const d of ds) for (const s of slots) {
        if (keep.some(m => m.date === d && m.slot === s)) continue;
        const r = pickForSlot(recipes, s, avoid);
        if (!r) continue;
        avoid.add(r.id);
        rows.push({ family_id: fid(), date: d, slot: s, recipe_id: r.id });
      }
      if (!rows.length) { toast('Nėra ką pridėti – viskas jau suplanuota'); return; }
      await q(sb.from('meals').insert(rows));
      toast(`✓ Suplanuota patiekalų: ${rows.length}`);
      mealsView();
    }
  });
}

async function mealForm(m, dateStr, recipeId) {
  const recipes = await allRecipes();
  const date = inp({ type: 'date', value: m?.date || dateStr || ymd(new Date()) });
  let slotV = m?.slot || 'vakarienė';
  let chosen = recipes.find(r => r.id === (m?.recipe_id || recipeId)) || null;
  if (!m && chosen) slotV = Object.keys(SLOT_MEAL).find(s => SLOT_MEAL[s].includes(chosen.meal_type)) || slotV;
  const slot = h('select', {}, SLOTS.map(s => h('option', { selected: s === slotV }, s)));
  const title = inp({ value: m?.title || '', placeholder: 'arba tiesiog įrašykite, pvz. „Picos vakaras“' });
  const search = inp({ type: 'search', placeholder: '🔍 Ieškoti recepto…', autocomplete: 'off' });
  const onlySlot = inp({ type: 'checkbox', checked: !chosen });
  const list = h('div', { class: 'rpick' });
  const sel = h('div', { class: 'rsel' });
  const drawSel = () => sel.replaceChildren(chosen ? h('div', { class: 'row' }, h('b', { class: 'grow' }, '✓ ' + chosen.title), h('button', { type: 'button', class: 'btn ghost', onclick: () => { chosen = null; drawSel(); draw(); } }, '✕')) : h('div', { class: 'muted small' }, 'Receptas nepasirinktas'));
  const draw = () => {
    const qv = recipeMatcher(search.value);
    const types = SLOT_MEAL[slot.value] || [];
    const items = recipes.filter(r => (!onlySlot.checked || types.includes(r.meal_type)) && qv(r)).slice(0, 60);
    list.replaceChildren(...(items.length ? items.map(r => h('button', { type: 'button', class: 'ropt' + (chosen?.id === r.id ? ' on' : ''), onclick: () => { chosen = r; drawSel(); draw(); } },
      h('span', { class: 'grow' }, r.title), h('span', { class: 'muted small' }, [r.category, r.minutes && r.minutes + ' min.'].filter(Boolean).join(' · ')))) : [h('div', { class: 'muted small', style: 'padding:10px' }, 'Nerasta')]));
  };
  search.addEventListener('input', draw); slot.addEventListener('change', draw); onlySlot.addEventListener('change', draw);
  drawSel(); draw();
  sheet('Patiekalas', [h('div', { class: 'two' }, field('Data', date), field('Valgis', slot)), sel, search,
    h('label', { class: 'row', style: 'gap:10px;margin:6px 0' }, onlySlot, h('span', { class: 'small' }, 'Rodyti tik šiam valgiui tinkančius')), list,
    field('Arba pavadinimas be recepto', title)], {
    onSave: async () => {
      if (!chosen && !title.value.trim()) { toast('Pasirinkite receptą arba įrašykite pavadinimą'); return false; }
      const row = { family_id: fid(), date: date.value, slot: slot.value, recipe_id: chosen?.id || null, title: chosen ? null : title.value.trim() };
      if (m) await q(sb.from('meals').update(row).eq('id', m.id)); else await q(sb.from('meals').insert(row));
      toast('Įtraukta į meniu');
      if (location.hash.startsWith('#/meals')) mealsView();
    },
    onDelete: m && (async () => { await q(sb.from('meals').delete().eq('id', m.id)); mealsView(); })
  });
}

/* ---- Ingredientų sujungimas pirkinių sąrašui ---- */
const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const UNIT_RX = '(kg|g|mg|l|ml|dl|vnt\\.?|v\\.\\s?š\\.?|a\\.\\s?š\\.?|šaukšt\\w*|šaukštel\\w*|riek\\w*|skiltel\\w*|sauj\\w*|pak\\.?|pakel\\w*|stiklin\\w*|puodel\\w*|žiupsnel\\w*|šlakel\\w*|lapel\\w*|stieb\\w*|gabal\\w*)';
function parseNum(s) {
  s = String(s).trim().replace(',', '.');
  for (const [k, v] of Object.entries(FRAC)) if (s.includes(k)) { const w = parseFloat(s.replace(k, '')) || 0; return w + v; }
  const r = s.match(/^(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)$/); if (r) return +r[2]; // intervalas – imame didesnį
  return parseFloat(s);
}
function normUnit(u) {
  u = (u || '').toLowerCase().replace(/\s/g, '');
  if (/^vnt/.test(u)) return 'vnt.';
  if (/^v\.?š|^šaukšt(?!el)/.test(u)) return 'v. š.';
  if (/^a\.?š|^šaukštel/.test(u)) return 'a. š.';
  if (/^riek/.test(u)) return 'riekės';
  if (/^skiltel/.test(u)) return 'skiltelės';
  if (/^(stiklin|puodel)/.test(u)) return 'stikl.';
  return u;
}
function parseIngredient(line) {
  const raw = line.trim().replace(/^[•\-–*·]\s*/, '');
  const note = (raw.match(/\(([^)]*)\)/) || [])[1] || '';
  let s = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  let name = s, qtyTxt = '';
  const dash = s.split(/\s[–—-]\s/);
  if (dash.length >= 2) { name = dash[0]; qtyTxt = dash.slice(1).join(' '); }
  const NUM = '(\\d+(?:[.,]\\d+)?(?:\\s*[–-]\\s*\\d+(?:[.,]\\d+)?)?|\\d*\\s?[½¼¾⅓⅔])';
  let qty = null, unit = '';
  const m1 = qtyTxt.match(new RegExp('^' + NUM + '\\s*' + UNIT_RX + '?', 'i'));
  if (m1) { qty = parseNum(m1[1]); unit = m1[2] || ''; }
  else if (!qtyTxt) {
    const m2 = s.match(new RegExp('^' + NUM + '\\s*' + UNIT_RX + '?\\s+(.+)$', 'i'));
    if (m2 && !/%/.test(s.slice(0, m2[1].length + 3))) { qty = parseNum(m2[1]); unit = m2[2] || ''; name = m2[3]; }
  }
  unit = normUnit(unit);
  if (unit === 'kg') { qty *= 1000; unit = 'g'; } else if (unit === 'l') { qty *= 1000; unit = 'ml'; } else if (unit === 'dl') { qty *= 100; unit = 'ml'; }
  if (qty != null && !unit) unit = 'vnt.';
  const toTaste = /pagal skonį|žiupsnel|šlakel|nebūtina|pasirinktinai|papuošimui/i.test(raw) || /^(verdantis |šiltas |šaltas )?vanduo\b/i.test(raw);
  name = name.replace(/\s+/g, ' ').trim();
  name = name.charAt(0).toUpperCase() + name.slice(1);
  // Paprastas kamienas, kad „kiaušinis“ ir „kiaušiniai“ susijungtų
  const stem = w => w.length > 4 ? w.replace(/(iai|iui|ių|ės|ys|is|as|us|os|ai|ų|ė|a|i|e)$/, '') : w;
  const key = name.toLowerCase().replace(/[„“"]/g, '').split(/\s+/).map(stem).join(' ');
  return { raw, name, key, qty: isFinite(qty) ? qty : null, unit, note, toTaste };
}
function fmtQty(q, unit) {
  const lt = n => String(n).replace('.', ',');
  if (unit === 'g' || unit === 'ml') { if (q >= 1000) return `${lt(+(q / 1000).toFixed(2))} ${unit === 'g' ? 'kg' : 'l'}`; return `${q >= 100 ? Math.round(q / 10) * 10 : Math.round(q)} ${unit}`; }
  if (unit === 'vnt.') return `${Math.ceil(q - 0.05)} vnt.`;
  return `${lt(+q.toFixed(1))} ${unit}`;
}
function combineIngredients(entries) {
  // entries: [{ line, factor, recipe }]
  const map = new Map();
  for (const e of entries) {
    const p = parseIngredient(e.line);
    if (!p.name) continue;
    const k = p.key + '|' + (p.qty != null ? p.unit : '');
    const cur = map.get(k) || { name: p.name, unit: p.unit, qty: p.qty != null ? 0 : null, toTaste: p.toTaste, recipes: new Set(), raws: [] };
    if (p.qty != null) cur.qty += p.qty * e.factor;
    cur.toTaste = cur.toTaste && p.toTaste;
    cur.recipes.add(e.recipe); cur.raws.push(p.raw);
    map.set(k, cur);
  }
  return [...map.values()].map(x => ({ ...x, text: x.qty != null ? `${x.name} – ${fmtQty(x.qty, x.unit)}` : x.raws[0] }))
    .sort((a, b) => (a.toTaste - b.toTaste) || a.name.localeCompare(b.name, 'lt'));
}
async function weekShoppingList(meals) {
  const withR = meals.filter(m => m.recipes?.ingredients);
  if (!withR.length) return toast('Šią savaitę nėra suplanuotų receptų su ingredientais');
  const ppl = peopleCount();
  const entries = withR.flatMap(m => {
    const f = (m.servings || ppl) / (m.recipes.servings || ppl);
    return m.recipes.ingredients.split('\n').map(s => s.trim()).filter(Boolean).map(line => ({ line, factor: f, recipe: m.recipes.title }));
  });
  const items = combineIngredients(entries);
  const lists = await q(sb.from('lists').select('*').eq('family_id', fid()).order('created_at'));
  const sel = h('select', {}, lists.map(l => h('option', { value: l.id }, l.name)), h('option', { value: '__new' }, '+ Naujas sąrašas…'));
  if (!lists.length) sel.value = '__new';
  const rows = items.map(it => {
    const c = inp({ type: 'checkbox', checked: !it.toTaste });
    const t = inp({ value: it.text, class: 'inp', style: 'padding:6px 8px;font-size:14px' });
    return { c, t, el: h('div', { class: 'shop-row' + (it.toTaste ? ' taste' : '') }, c, h('div', { class: 'grow' }, t, h('div', { class: 'muted small' }, [...it.recipes].join(', ')))) };
  });
  const all = h('button', { type: 'button', class: 'btn ghost', onclick: () => { const on = !rows.every(x => x.c.checked); rows.forEach(x => x.c.checked = on); } }, 'Žymėti / nužymėti visus');
  sheet(`🛒 Savaitės pirkiniai (${withR.length} pat.)`, [
    h('p', { class: 'small muted' }, `Kiekiai perskaičiuoti ${ppl} valgytojams ir sujungti. Nužymėkite tai, ką jau turite namuose. Prieskoniai „pagal skonį“ nepažymėti.`),
    field('Sąrašas', sel), all, h('div', { class: 'card', style: 'padding:4px 10px' }, rows.map(x => x.el))
  ], {
    saveText: 'Pridėti į sąrašą',
    onSave: async () => {
      const lines = rows.filter(x => x.c.checked).map(x => x.t.value.trim()).filter(Boolean);
      if (!lines.length) { toast('Nieko nepažymėta'); return false; }
      let lid = sel.value, lname = sel.selectedOptions[0]?.textContent;
      if (lid === '__new') {
        const n = prompt('Naujo sąrašo pavadinimas', 'Savaitės pirkiniai'); if (!n) return false;
        const [l] = await q(sb.from('lists').insert({ family_id: fid(), name: n.trim(), kind: 'shopping' }).select()); lid = l.id; lname = l.name;
      }
      await q(sb.from('list_items').insert(lines.map(t => ({ family_id: fid(), list_id: lid, text: t }))));
      sb.rpc('notify_list_update', { p_list: lid, p_added: lines, p_checked: [] }).then(() => { }, () => { });
      toast(`✓ ${lines.length} prekių į „${lname}“`);
    }
  });
}

/* ---------- Biudžetas ---------- */
async function budgetView() {
  const t = new Date();
  S.budgetMonth ||= new Date(t.getFullYear(), t.getMonth(), 1);
  const m0 = S.budgetMonth, m1 = new Date(m0.getFullYear(), m0.getMonth() + 1, 1);
  const [cats, entries] = await Promise.all([
    q(sb.from('budget_categories').select('*').eq('family_id', fid()).order('name')),
    q(sb.from('budget_entries').select('*').eq('family_id', fid()).gte('date', ymd(m0)).lt('date', ymd(m1)).order('date', { ascending: false }).order('created_at', { ascending: false }))
  ]);
  if (!cats.length) {
    await q(sb.from('budget_categories').insert(['Maistas', 'Būstas', 'Transportas', 'Vaikai', 'Sveikata', 'Pramogos', 'Kita'].map((n, i) => ({ family_id: fid(), name: n, color: COLORS[i % COLORS.length] }))));
    return budgetView();
  }
  const inc = entries.filter(e => e.kind === 'income').reduce((a, e) => a + +e.amount, 0);
  const exp = entries.filter(e => e.kind === 'expense').reduce((a, e) => a + +e.amount, 0);
  const cat = id => cats.find(c => c.id === id);
  const shift = n => { S.budgetMonth = new Date(m0.getFullYear(), m0.getMonth() + n, 1); budgetView(); };
  layout('Biudžetas', [
    h('div', { class: 'cal-head' }, h('button', { class: 'btn ghost', onclick: () => shift(-1) }, '‹'), h('b', {}, `${m0.getFullYear()} ${LT_MONTHS[m0.getMonth()]}`), h('button', { class: 'btn ghost', onclick: () => shift(1) }, '›')),
    h('div', { class: 'sum' }, h('div', {}, h('span', { class: 'small muted' }, 'Pajamos'), h('b', { class: 'pos' }, money(inc))), h('div', {}, h('span', { class: 'small muted' }, 'Išlaidos'), h('b', { class: 'neg' }, money(exp))), h('div', {}, h('span', { class: 'small muted' }, 'Likutis'), h('b', {}, money(inc - exp)))),
    h('div', { class: 'card' }, h('h3', {}, 'Kategorijos'), cats.map(c => {
      const spent = entries.filter(e => e.kind === 'expense' && e.category_id === c.id).reduce((a, e) => a + +e.amount, 0);
      const lim = +c.monthly_limit || 0; const pct = lim ? Math.min(100, spent / lim * 100) : 0;
      return h('div', { class: 'row', onclick: () => categoryForm(c) }, h('span', { class: 'dot', style: `background:${c.color || '#999'}` }),
        h('div', { class: 'grow' }, h('div', { style: 'display:flex;justify-content:space-between' }, h('span', { class: 't' }, c.name), h('span', { class: 'small' }, money(spent), lim ? ` / ${money(lim)}` : '')),
          lim > 0 && h('div', { class: 'prog' }, h('i', { class: spent > lim ? 'over' : '', style: `width:${pct}%` }))));
    }), h('button', { class: 'btn ghost', onclick: () => categoryForm() }, '+ Nauja kategorija')),
    h('div', { class: 'card' }, h('h3', {}, 'Įrašai'), entries.length ? entries.map(e => h('div', { class: 'row', onclick: () => entryForm(e, cats) },
      h('span', { class: 'dot', style: `background:${cat(e.category_id)?.color || '#999'}` }),
      h('div', { class: 'grow' }, h('div', { class: 't' }, e.note || cat(e.category_id)?.name || (e.kind === 'income' ? 'Pajamos' : 'Išlaidos')), h('div', { class: 's' }, [e.date, cat(e.category_id)?.name, member(e.member_id)?.display_name].filter(Boolean).join(' · '))),
      h('b', { class: e.kind === 'income' ? 'pos' : 'neg' }, (e.kind === 'income' ? '+' : '−') + money(e.amount)))) : h('div', { class: 'muted small' }, 'Šį mėnesį įrašų nėra'))
  ], { back: true, fab: () => entryForm(null, cats) });
}
function entryForm(e, cats) {
  let kind = e?.kind || 'expense';
  const seg = h('div', { class: 'seg' }, [['expense', 'Išlaidos'], ['income', 'Pajamos']].map(([k, t]) => { const b = h('button', { type: 'button', class: k === kind ? 'on' : '', onclick: () => { kind = k; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); } }, t); return b; }));
  const amount = inp({ type: 'text', inputmode: 'decimal', value: e?.amount || '', placeholder: '0,00' });
  const cat = h('select', {}, h('option', { value: '' }, '— be kategorijos —'), cats.map(c => h('option', { value: c.id, selected: c.id === e?.category_id }, c.name)));
  const date = inp({ type: 'date', value: e?.date || ymd(new Date()) });
  const note = inp({ value: e?.note || '', placeholder: 'pvz. Maxima' });
  const who = memberSelect(e?.member_id || S.user.id, '—');
  sheet(e ? 'Įrašas' : 'Naujas įrašas', [seg, field('Suma, €', amount), field('Kategorija', cat), field('Data', date), field('Aprašymas', note), field('Kas', who)], {
    onSave: async () => {
      const a = parseFloat(String(amount.value).replace(',', '.'));
      if (!(a > 0)) { toast('Įveskite sumą'); return false; }
      const row = { family_id: fid(), kind, amount: a, category_id: cat.value || null, date: date.value, note: note.value || null, member_id: who.value || null };
      if (e) await q(sb.from('budget_entries').update(row).eq('id', e.id)); else await q(sb.from('budget_entries').insert(row));
      budgetView();
    },
    onDelete: e && (async () => { await q(sb.from('budget_entries').delete().eq('id', e.id)); budgetView(); })
  });
  if (!e) setTimeout(() => amount.focus(), 250);
}
function categoryForm(c) {
  const name = inp({ value: c?.name || '' }); const lim = inp({ type: 'text', inputmode: 'decimal', value: c?.monthly_limit || '', placeholder: 'neprivaloma' });
  let color = c?.color || COLORS[0];
  const colors = h('div', { class: 'chips' }, COLORS.map(x => h('button', { type: 'button', class: 'chip', style: `background:${x};border-color:${x};width:30px;height:30px;padding:0;${x === color ? 'outline:3px solid var(--ink)' : ''}`, onclick: ev => { color = x; colors.querySelectorAll('.chip').forEach(b => b.style.outline = ''); ev.target.style.outline = '3px solid var(--ink)'; } })));
  sheet(c ? 'Kategorija' : 'Nauja kategorija', [field('Pavadinimas', name), field('Mėnesio limitas, €', lim), colors], {
    onSave: async () => {
      if (!name.value.trim()) return false;
      const row = { family_id: fid(), name: name.value.trim(), monthly_limit: parseFloat(String(lim.value).replace(',', '.')) || null, color };
      if (c) await q(sb.from('budget_categories').update(row).eq('id', c.id)); else await q(sb.from('budget_categories').insert(row));
      budgetView();
    },
    onDelete: c && (async () => { await q(sb.from('budget_categories').delete().eq('id', c.id)); budgetView(); })
  });
}

/* ---------- Daugiau ir nustatymai ---------- */
async function settingsView() {
  const [fam] = await q(sb.from('families').select('*').eq('id', fid()));
  const name = inp({ value: S.me?.display_name || '' });
  const famName = inp({ value: fam.name });
  const shareText = `Prisijunk prie mūsų šeimos programėlės „${fam.name}“: ${location.origin + location.pathname}\nPakvietimo kodas: ${fam.invite_code}`;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent); const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  layout('Nustatymai', [
    themeCard(),
    h('div', { class: 'card' }, h('h3', {}, 'Pakvieskite šeimos narius'), h('div', { class: 'code' }, fam.invite_code),
      h('p', { class: 'small muted' }, 'Šeimos narys atsidaro programėlę, užsiregistruoja ir įveda šį kodą.'),
      h('button', { class: 'btn block', onclick: async () => { try { if (navigator.share) await navigator.share({ text: shareText }); else { await navigator.clipboard.writeText(shareText); toast('Nukopijuota'); } } catch { } } }, 'Siųsti pakvietimą')),
    h('div', { class: 'card' }, h('h3', {}, 'Nariai'), S.members.map(m => h('div', { class: 'row' }, avatar(m), h('div', { class: 'grow' }, h('div', { class: 't' }, m.display_name), h('div', { class: 's' }, m.role === 'admin' ? 'administratorius' : 'narys')),
        S.me?.role === 'admin' && m.user_id !== S.user.id && h('button', { class: 'btn ghost', title: 'Keisti slaptažodį', onclick: () => memberPasswordForm(m) }, '🔑'))),
      S.me?.role === 'admin' && h('button', { class: 'btn sec block', style: 'margin-top:8px', onclick: addMemberForm }, '➕ Pridėti narį be el. pašto')),
    h('div', { class: 'card' }, h('h3', {}, 'Mano profilis'), field('Mano vardas', name),
      h('div', { class: 'chips' }, COLORS.map(c => h('button', { class: 'chip', style: `background:${c};border-color:${c};width:30px;height:30px;padding:0;${c === S.me?.color ? 'outline:3px solid var(--ink)' : ''}`, onclick: async () => { await q(sb.from('family_members').update({ color: c }).eq('family_id', fid()).eq('user_id', S.user.id)); await loadMembers(); settingsView(); } }))),
      field('Šeimos pavadinimas', famName),
      h('button', { class: 'btn sec block', onclick: async () => { try { await q(sb.from('family_members').update({ display_name: name.value.trim() || S.me.display_name }).eq('family_id', fid()).eq('user_id', S.user.id)); await q(sb.from('families').update({ name: famName.value.trim() || fam.name }).eq('id', fid())); await loadMembers(); toast('Išsaugota'); } catch (x) { err(x); } } }, 'Išsaugoti')),
    await pushCard(),
    await remindersCard(),
    !look().theme && await tileColorCard(),
    await backgroundCard(),
    await feedsCard(),
    await ticketsCard(),
    isIOS && !standalone && h('div', { class: 'card' }, h('h3', {}, 'Įsidiekite į iPhone'), h('p', { class: 'small' }, 'Safari apačioje paspauskite „Bendrinti“ (kvadratas su rodykle) → „Pridėti prie pradžios ekrano“ (Add to Home Screen).')),
    h('div', { class: 'card' }, h('div', { class: 'small muted' }, S.user.email),
      h('div', { class: 'two', style: 'margin-top:8px' }, h('button', { class: 'btn sec', onclick: () => { const f = newPasswordForm(); sheet('Keisti slaptažodį', f.fields, { onSave: f.save }); } }, 'Keisti slaptažodį'), h('button', { class: 'btn bad', onclick: () => sb.auth.signOut() }, 'Atsijungti')))
  ], { back: true });
}




/* ---------- Narys be el. pašto (prisijungimas vardu) ---------- */
async function callMember(body) {
  const { data, error } = await sb.functions.invoke('member', { body: { family_id: fid(), ...body } });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch { } throw new Error(m); }
  if (data?.error) throw new Error(data.error);
  return data;
}
function addMemberForm() {
  const name = inp({ placeholder: 'pvz. Andreja Šapovalaitė', autocapitalize: 'words' });
  const pass = inp({ type: 'password', autocomplete: 'new-password', placeholder: 'bent 6 simboliai' });
  sheet('➕ Narys be el. pašto', [
    h('p', { class: 'small muted' }, 'Tinka vaikams ar tiems, kas neturi el. pašto. Narys prisijungs įvesdamas vardą ir pavardę bei slaptažodį.'),
    field('Vardas ir pavardė', name), field('Slaptažodis', pass)
  ], {
    saveText: 'Sukurti',
    onSave: async () => {
      try {
        const r = await callMember({ mode: 'create', name: name.value, password: pass.value });
        await loadMembers();
        setTimeout(() => sheet('✓ Narys sukurtas', [h('p', {}, 'Prisijungimui programėlėje:'), h('div', { class: 'card' }, h('div', { class: 'small muted' }, 'El. paštas arba vardas ir pavardė'), h('b', {}, r.login), h('div', { class: 'small muted', style: 'margin-top:8px' }, 'Slaptažodis'), h('b', {}, 'tas, kurį ką tik įvedėte')),
          h('button', { class: 'btn block', onclick: async () => { const t = `Prisijunk prie šeimos programėlės: ${location.origin + location.pathname}\nVardas: ${r.login}\nSlaptažodį pasakysiu atskirai.`; try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Nukopijuota'); } } catch { } } }, 'Siųsti prisijungimo nuorodą')], { saveText: 'Gerai', onSave: () => settingsView() }), 50);
      } catch (x) { toast(x.message); return false; }
    }
  });
}
function memberPasswordForm(m) {
  const pass = inp({ type: 'password', autocomplete: 'new-password', placeholder: 'bent 6 simboliai' });
  sheet(`🔑 Naujas slaptažodis: ${m.display_name}`, [field('Naujas slaptažodis', pass)], {
    onSave: async () => { try { await callMember({ mode: 'password', user_id: m.user_id, password: pass.value }); toast('Slaptažodis pakeistas'); } catch (x) { toast(x.message); return false; } }
  });
}

/* ---------- Temos ---------- */
const THEMES = [
  ['oldmoney', 'Old Money', 'Buteliuko žalia, dramblio kaulas, auksas', '#f2eada'],
  ['club', 'Privatus klubas', 'Dygsniuota oda ir bordo emalė', '#0f231c'],
  ['deco', 'Juodasis auksas', 'Art deco vakaras', '#0c0b0a'],
  ['opera', 'Operos ložė', 'Vyšninis aksomas', '#2b0b14'],
  ['yacht', 'Jachtklubas', 'Gilus mėlis ir žalvaris', '#edf1f4'],
  ['tuscany', 'Toskanos vila', 'Terakota ir vakaro saulė', '#f7e6d2'],
  ['amber', 'Baltijos gintaras', 'Gintaras jūros rūke', '#e9edea'],
  ['aurora', 'Šiaurės pašvaistė', 'Naktinis dangus ir stiklas', '#0a1126'],
  ['', 'Klasikinė', 'Spalvotos ikonos, kaip buvo', '']
];
const METALS = [['gold', 'Auksas'], ['rose', 'Rožinis'], ['platinum', 'Platina'], ['bronze', 'Bronza']];
const themeMetal = id => id === 'aurora' ? 'platinum' : 'gold';
// look = { theme, metal, tile, photo } – saugoma prie žmogaus nustatymų, kad galiotų visuose jo įrenginiuose
function look() {
  let l = S.prefs?.look;
  if (!S.prefs) { try { l = JSON.parse(localStorage.getItem('look') || 'null'); } catch { } }
  l = l || {};
  return THEMES.some(t => t[0] === l.theme) ? l : { ...l, theme: '' };
}
function applyLook() {
  const l = look(), el = document.documentElement, t = THEMES.find(x => x[0] === l.theme);
  try { localStorage.setItem('look', JSON.stringify(l)); } catch { }
  if (l.theme) { el.dataset.theme = l.theme; el.dataset.metal = l.metal || themeMetal(l.theme); } else { delete el.dataset.theme; delete el.dataset.metal; }
  const c = l.theme && TILE_COLORS.find(x => x[1] === l.tile);
  if (c) { el.style.setProperty('--tt1', c[0]); el.style.setProperty('--tt2', c[1]); } else { el.style.removeProperty('--tt1'); el.style.removeProperty('--tt2'); }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t && t[3] || '#2f6bff');
}
async function saveLook(patch) {
  const next = { ...look(), ...patch };
  try { await savePrefs({ look: next }); } catch (x) { err(x); return; }
  applyLook(); await syncBackground();
  const y = scrollY; await settingsView(); scrollTo(0, y);
}
function themeCard() {
  const l = look();
  return h('div', { class: 'card' }, h('h3', {}, 'Išvaizda'),
    h('p', { class: 'small muted' }, 'Tema keičiasi tik jums – kiekvienas šeimos narys gali turėti savo.'),
    h('div', { class: 'themes' }, THEMES.map(([id, n, d]) => h('button', { type: 'button', class: 'tprev' + (id === l.theme ? ' on' : ''), 'aria-pressed': id === l.theme ? 'true' : 'false',
      'data-theme': id || 'classic', 'data-metal': themeMetal(id), onclick: () => saveLook({ theme: id, metal: null, tile: null, photo: false }) },
      h('span', { class: 'tp-box' }, h('span', { class: 'tp-h' }, 'Labas'), h('span', { class: 'tp-t' }, h('i'), h('i'), h('i')), h('span', { class: 'tp-l' })),
      h('span', { class: 'tp-n' }, n + (id === l.theme ? ' ✓' : ''), h('span', { class: 'tp-d' }, d))))),
    l.theme && [
      h('div', { class: 'sub-h' }, 'Akcentų metalas'),
      h('div', { class: 'metals' }, METALS.map(([id, n]) => h('button', { type: 'button', class: 'metal' + (id === (l.metal || themeMetal(l.theme)) ? ' on' : ''), 'data-metal': id, onclick: () => saveLook({ metal: id }) }, h('b'), n))),
      h('div', { class: 'sub-h' }, 'Plytelių spalva'),
      h('div', { class: 'swatches' }, [[null, null, 'Temos'], ...TILE_COLORS].map(([a, b, n]) => h('button', { type: 'button', class: 'swatch' + ((l.tile || null) === b ? ' on' : ''), title: n,
        style: b ? `background:linear-gradient(160deg,${a},${b})` : 'background:linear-gradient(160deg,var(--t1),var(--t2));color:var(--tile-ink);font-size:11px;box-shadow:inset 0 0 0 1px var(--m2)',
        onclick: () => saveLook({ tile: b }) }, (l.tile || null) === b ? '✓' : (b ? '' : 'Temos'))))
    ]);
}

/* ---------- Priminimų nustatymai ir ikonų spalva ---------- */
const TILE_COLORS = [['#ffa057', '#ff7a1f', 'Oranžinė'], ['#5ab0ff', '#1f7aff', 'Mėlyna'], ['#5fd38d', '#1fa85a', 'Žalia'], ['#b58cff', '#7a3fff', 'Violetinė'], ['#ff7aa8', '#e8336f', 'Rožinė'], ['#ff6b6b', '#d63a3a', 'Raudona'], ['#40d4c4', '#13a394', 'Turkio'], ['#8a97a8', '#556274', 'Pilka'], ['#ffd25a', '#f0a800', 'Geltona']];
function applyTileColor(c) {
  const t = TILE_COLORS.find(x => x[1] === c) || TILE_COLORS[0];
  const r = document.documentElement.style;
  r.setProperty('--tile1', t[0]); r.setProperty('--tile2', t[1]);
  r.setProperty('--tileShadow', t[1] + '47');
}
try { applyTileColor(localStorage.getItem('tileColor')); } catch { }
try { applyLook(); } catch { }
async function loadPrefs() {
  try {
    const [p] = await q(sb.from('reminder_prefs').select('*').eq('user_id', S.user.id));
    S.prefs = p || { event_days: [1, 0], hour_before: true, bday_days: [7, 1, 0], ticket_days: [7, 3], send_hour: 8, tile_color: null };
    applyLook();
    if (S.prefs.tile_color) { applyTileColor(S.prefs.tile_color); try { localStorage.setItem('tileColor', S.prefs.tile_color); } catch { } }
    syncBackground();
  } catch { S.prefs = null; }
  return S.prefs;
}
async function savePrefs(patch) {
  const row = { ...(S.prefs || {}), ...patch, user_id: S.user.id, updated_at: new Date().toISOString() };
  delete row.created_at;
  await q(sb.from('reminder_prefs').upsert(row));
  S.prefs = row;
}
async function tileColorCard() {
  const cur = S.prefs?.tile_color || (() => { try { return localStorage.getItem('tileColor'); } catch { return null; } })() || TILE_COLORS[0][1];
  return h('div', { class: 'card' }, h('h3', {}, '🎨 Ikonų spalva'), h('p', { class: 'small muted' }, 'Pagrindinio ekrano plytelių spalva (tik jūsų telefonuose).'),
    h('div', { class: 'swatches' }, TILE_COLORS.map(([a, b, n]) => h('button', {
      type: 'button', class: 'swatch' + (b === cur ? ' on' : ''), title: n, style: `background:linear-gradient(160deg,${a},${b})`,
      onclick: async () => { applyTileColor(b); try { localStorage.setItem('tileColor', b); } catch { } try { await savePrefs({ tile_color: b }); } catch (x) { err(x); } settingsView(); }
    }, b === cur ? '✓' : ''))));
}
function dayChecks(sel, opts) {
  const set = new Set(sel || []);
  const box = h('div', { class: 'chips' }, opts.map(([d, label]) => {
    const c = h('button', { type: 'button', class: 'chip' + (set.has(d) ? ' on' : ''), onclick: () => { set.has(d) ? set.delete(d) : set.add(d); c.classList.toggle('on'); } }, label);
    return c;
  }));
  box.value = () => [...set].sort((a, b) => b - a);
  return box;
}
async function remindersCard() {
  const p = S.prefs || await loadPrefs();
  if (!p) return null;
  const summary = [
    '📅 Įvykiai: ' + (p.event_days.length ? p.event_days.map(dLabel).join(', ') : '—') + (p.hour_before ? ', ~1 val. prieš' : ''),
    '🎂 Gimtadieniai: ' + (p.bday_days.length ? p.bday_days.map(dLabel).join(', ') : '—'),
    '🎟️ Bilietai: ' + (p.ticket_days.length ? p.ticket_days.map(dLabel).join(', ') : '—'),
    `⏰ Siunčiama apie ${pad(p.send_hour)}:00`
  ];
  return h('div', { class: 'card' }, h('h3', {}, '🔔 Priminimai'), summary.map(s => h('div', { class: 'small', style: 'padding:2px 0' }, s)),
    h('p', { class: 'small muted' }, 'Priminimai ateina tiems, kurie pažymėti įvykyje skiltyje „Kam priminti“.'),
    h('button', { class: 'btn sec block', onclick: remindersForm }, 'Redaguoti priminimus'));
}
const dLabel = d => d === 0 ? 'tą dieną' : d === 1 ? 'prieš 1 d.' : `prieš ${d} d.`;
function remindersForm() {
  const p = S.prefs;
  const ev = dayChecks(p.event_days, [[7, '7 d.'], [3, '3 d.'], [2, '2 d.'], [1, 'Rytoj'], [0, 'Tą dieną']]);
  const hb = inp({ type: 'checkbox', checked: p.hour_before });
  const bd = dayChecks(p.bday_days, [[14, '14 d.'], [7, '7 d.'], [3, '3 d.'], [1, 'Rytoj'], [0, 'Tą dieną']]);
  const tk = dayChecks(p.ticket_days, [[14, '14 d.'], [7, '7 d.'], [3, '3 d.'], [1, 'Rytoj'], [0, 'Tą dieną']]);
  const hour = h('select', {}, [...Array(17)].map((_, i) => i + 6).map(x => h('option', { value: x, selected: x === p.send_hour }, `${pad(x)}:00`)));
  sheet('🔔 Mano priminimai', [
    h('span', { class: 'small muted' }, '📅 Įvykiai – kada priminti'), ev,
    h('label', { class: 'row', style: 'gap:10px;margin:6px 0 14px' }, hb, h('span', {}, 'Dar ~1 val. prieš įvykį (jei nurodytas laikas)')),
    h('span', { class: 'small muted' }, '🎂 Gimtadieniai, vardadieniai, jubiliejai'), bd,
    h('span', { class: 'small muted', style: 'display:block;margin-top:12px' }, '🎟️ Renginiai su bilietais (iš pašto)'), tk,
    field('Dienos priminimų laikas', hour),
    h('p', { class: 'small muted' }, 'Gimtadieniu laikomas įvykis, kurio pavadinime yra „gimtadienis“, „vardadienis“ arba „jubiliejus“. Nustatymai galioja tik jums – kiekvienas šeimos narys nusistato savo.')
  ], {
    onSave: async () => {
      await savePrefs({ event_days: ev.value(), hour_before: hb.checked, bday_days: bd.value(), ticket_days: tk.value(), send_hour: +hour.value });
      toast('Priminimai išsaugoti'); settingsView();
    }
  });
}

/* ---------- Fonas: spalva arba nuotrauka ---------- */
const BG_COLORS = [['', '', 'Numatyta'], ['#fff4ea', '#2a1e14', 'Persikinė'], ['#eaf3ff', '#121c2e', 'Melsva'], ['#eafaf0', '#11231a', 'Mėtinė'], ['#f3edff', '#1c1630', 'Levandų'], ['#ffeef4', '#2b1520', 'Rožinė'], ['#fffbe6', '#26220f', 'Vanilinė'], ['#eef0f3', '#16181d', 'Pilka'], ['#e6f7f6', '#0f2423', 'Jūros']];
const isDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
function bgLayer() {
  let el = document.getElementById('bglayer');
  if (!el) { el = document.createElement('div'); el.id = 'bglayer'; document.body.prepend(el); }
  return el;
}
function applyBackground(color, imgUrl) {
  const r = document.documentElement.style;
  const l = look();
  if (l.theme) { color = ''; if (!l.photo) imgUrl = ''; } // temoje – jos fonas, nebent įjungta sava nuotrauka
  const c = BG_COLORS.find(x => x[0] === color);
  if (c && c[0]) r.setProperty('--bg', isDark() ? c[1] : c[0]); else r.removeProperty('--bg');
  const el = bgLayer();
  if (imgUrl) { el.style.backgroundImage = `url("${imgUrl}")`; document.body.classList.add('has-bgimg'); }
  else { el.style.backgroundImage = ''; document.body.classList.remove('has-bgimg'); }
}
try { applyBackground(localStorage.getItem('bgColor') || '', localStorage.getItem('bgUrl') || ''); } catch { }
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { try { applyBackground(localStorage.getItem('bgColor') || '', localStorage.getItem('bgUrl') || ''); } catch { } });
async function bgUrlFor(path) {
  if (!path) return '';
  try {
    if (localStorage.getItem('bgPath') === path && localStorage.getItem('bgUrl')) return localStorage.getItem('bgUrl');
    const { data } = await sb.storage.from('family').createSignedUrl(path, 60 * 60 * 24 * 365);
    const u = data?.signedUrl || '';
    localStorage.setItem('bgPath', path); localStorage.setItem('bgUrl', u);
    return u;
  } catch { return ''; }
}
async function syncBackground() {
  const p = S.prefs; if (!p) return;
  const url = await bgUrlFor(p.bg_path);
  try { localStorage.setItem('bgColor', p.bg_color || ''); if (!p.bg_path) { localStorage.removeItem('bgUrl'); localStorage.removeItem('bgPath'); } } catch { }
  applyBackground(p.bg_color || '', url);
}
async function backgroundCard() {
  const p = S.prefs || {};
  const cur = p.bg_color || '';
  const themed = !!look().theme;
  const thumb = p.bg_path ? await bgUrlFor(p.bg_path) : '';
  return h('div', { class: 'card' }, h('h3', {}, '🖼️ Fonas'),
    h('p', { class: 'small muted' }, themed ? 'Tema turi savo foną. Vietoj jo galite rodyti savo nuotrauką.' : 'Pasirinkite fono spalvą arba įkelkite savo nuotrauką.'),
    themed && p.bg_path && h('label', { class: 'row', style: 'gap:12px' }, h('input', { type: 'checkbox', checked: !!look().photo, onchange: e => saveLook({ photo: e.target.checked }) }), h('span', { class: 'grow' }, 'Rodyti mano nuotrauką')),
    !themed && h('div', { class: 'swatches' }, BG_COLORS.map(([l, d, n]) => h('button', {
      type: 'button', class: 'swatch bg' + (!p.bg_path && l === cur ? ' on' : ''), title: n,
      style: l ? `background:${isDark() ? d : l};color:var(--ink)` : 'background:var(--card);color:var(--ink);font-size:11px',
      onclick: async () => { try { await savePrefs({ bg_color: l || null, bg_path: null }); await syncBackground(); } catch (x) { err(x); } settingsView(); }
    }, !p.bg_path && l === cur ? '✓' : (l ? '' : 'Num.')))),
    thumb && h('div', { class: 'bg-thumb', style: `background-image:url("${thumb}")` }, h('span', {}, !themed || look().photo ? '✓ Dabartinė nuotrauka' : 'Išsaugota nuotrauka')),
    h('div', { class: 'two', style: 'margin-top:10px' },
      h('button', { class: 'btn sec', onclick: async () => {
        const [f] = await pickFiles(); if (!f) return;
        const done = busy('Įkeliama nuotrauka…');
        try { const path = await withTimeout(upload('backgrounds', f, true, 1600), 60000); await savePrefs(themed ? { bg_path: path, look: { ...look(), photo: true } } : { bg_path: path }); await syncBackground(); toast('Fonas pakeistas'); }
        catch (x) { err(x); } finally { done(); }
        settingsView();
      } }, '📷 Įkelti nuotrauką'),
      p.bg_path ? h('button', { class: 'btn ghost', onclick: async () => { try { await savePrefs({ bg_path: null }); await syncBackground(); } catch (x) { err(x); } settingsView(); } }, 'Pašalinti nuotrauką') : h('span')));
}

/* ---------- Prijungti kalendoriai (Google, iCloud ICS) ---------- */
async function loadFeedNames() {
  try { const fs = await q(sb.from('calendar_feeds').select('id,name').eq('family_id', fid())); S.feedNames = Object.fromEntries(fs.map(f => [f.id, f.name])); } catch { S.feedNames = {}; }
}
async function syncFeeds(feedId) {
  const done = busy('Sinchronizuojamas kalendorius…');
  try {
    const { data, error } = await sb.functions.invoke('cal-sync', { body: feedId ? { feed_id: feedId } : {} });
    if (error) throw error;
    const r = (data?.results || []); const bad = r.find(x => !x.ok);
    toast(bad ? 'Klaida: ' + bad.error : `✓ Įkelta įvykių: ${r.reduce((a, x) => a + (x.events || 0), 0)}`);
  } catch (x) { err(x); } finally { done(); }
}
async function feedsCard() {
  const feeds = await q(sb.from('calendar_feeds').select('*').eq('family_id', fid()).order('created_at'));
  return h('div', { class: 'card' }, h('h3', {}, '📅 Prijungti kalendoriai'),
    feeds.length ? feeds.map(f => h('div', { class: 'row' }, h('span', { class: 'dot', style: `background:${f.color || '#34a853'}` }),
      h('div', { class: 'grow' }, h('div', { class: 't' }, f.name), h('div', { class: 's' }, f.last_error ? '⚠️ ' + f.last_error : f.last_sync ? `${f.event_count ?? 0} įvykiai · atnaujinta prieš ${ago(f.last_sync)}` : 'laukia pirmos sinchronizacijos')),
      h('button', { class: 'btn ghost', onclick: () => feedForm(f) }, '⋯')))
      : h('p', { class: 'small muted' }, 'Prijunkite Google ar kitą kalendorių – jo įvykiai atsiras „Šapovalų“ kalendoriuje ir atsinaujins kas 15 min.'),
    h('div', { class: 'two', style: 'margin-top:8px' }, h('button', { class: 'btn', onclick: () => feedForm() }, '+ Prijungti'), feeds.length > 0 && h('button', { class: 'btn sec', onclick: async () => { await syncFeeds(); route(); } }, '↻ Atnaujinti dabar')));
}
function feedForm(f) {
  const name = inp({ value: f?.name || 'Google kalendorius' });
  const url = h('textarea', { placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics', style: 'min-height:80px;font-size:13px' }, f?.url || '');
  let color = f?.color || '#34a853';
  const colors = h('div', { class: 'chips' }, ['#34a853', '#4285f4', '#ea4335', '#fbbc04', '#9b5cff', '#00a3bf', '#ff5ca8', '#6b7389'].map(c => h('button', { type: 'button', class: 'chip', style: `background:${c};border-color:${c};width:30px;height:30px;padding:0;${c === color ? 'outline:3px solid var(--ink)' : ''}`, onclick: ev => { color = c; colors.querySelectorAll('.chip').forEach(b => b.style.outline = ''); ev.target.style.outline = '3px solid var(--ink)'; } })));
  const help = h('details', { class: 'help' }, h('summary', {}, 'Kaip gauti Google kalendoriaus nuorodą?'),
    h('ol', {},
      h('li', {}, 'Kompiuteryje atidarykite ', h('a', { href: 'https://calendar.google.com/calendar/r/settings', target: '_blank' }, 'calendar.google.com → Nustatymai'), '.'),
      h('li', {}, 'Kairėje, skiltyje „Mano kalendorių nustatymai“, paspauskite savo kalendorių.'),
      h('li', {}, 'Slinkite žemyn iki „Integruoti kalendorių“.'),
      h('li', {}, 'Nukopijuokite „Slaptas adresas iCal formatu“ (baigiasi .ics) ir įklijuokite čia.')),
    h('p', { class: 'small muted' }, 'iCloud kalendoriui: iPhone Kalendorius → Kalendoriai → (i) prie kalendoriaus → „Viešas kalendorius“ → Bendrinti nuorodą.'));
  sheet(f ? 'Kalendorius' : 'Prijungti kalendorių', [field('Pavadinimas', name), field('Kalendoriaus nuoroda (ICS)', url), help, h('span', { class: 'small muted' }, 'Spalva'), colors], {
    saveText: f ? 'Išsaugoti' : 'Prijungti',
    onSave: async () => {
      const u = url.value.trim();
      if (!/^(https?|webcal):\/\//i.test(u)) { toast('Įklijuokite nuorodą, prasidedančią https:// arba webcal://'); return false; }
      const row = { family_id: fid(), name: name.value.trim() || 'Kalendorius', url: u, color };
      let id = f?.id;
      if (f) await q(sb.from('calendar_feeds').update(row).eq('id', f.id));
      else { const [n] = await q(sb.from('calendar_feeds').insert(row).select()); id = n.id; }
      await syncFeeds(id); await loadFeedNames(); route();
    },
    onDelete: f && (async () => { await q(sb.from('calendar_feeds').delete().eq('id', f.id)); await loadFeedNames(); toast('Kalendorius atjungtas, jo įvykiai pašalinti'); route(); })
  });
}

/* ---------- Bilietų asistentas (Gmail) ---------- */
function gmailScript(token) {
  return `// Šapovalai – bilietų asistentas. Peržiūri Gmail ir siunčia bilietų laiškus į Šapovalų kalendorių.
const ENDPOINT = '${CFG.SUPABASE_URL}/functions/v1/ticket-ingest';
const TOKEN = '${token}';
const LABEL = 'Sapovalai';
const WORDS = '(bilietas OR bilietai OR bilietą OR bilietus OR ticket OR tickets OR e-ticket OR eticket OR "boarding pass" OR registracija OR rezervacija OR reservation OR booking OR renginys OR koncertas)';
// Nauji laiškai: tik nepažymėti; pirmas (6 mėn.) peržiūrėjimas: visi – serveris pats praleidžia jau apdorotus
const QUERY = (days, all) => 'newer_than:' + days + 'd -in:chats ' + (all ? '' : '-label:' + LABEL + ' ') + '(filename:pkpass OR ' + WORDS + ')';

function scanTickets(days) {
  const props = PropertiesService.getScriptProperties();
  const backfill = props.getProperty('backfill') !== 'done';
  if (typeof days !== 'number') days = backfill ? 200 : 7;
  const started = Date.now();
  const me = (Session.getActiveUser().getEmail() || '').toLowerCase();
  const label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  let start = days > 7 ? Number(props.getProperty('offset') || 0) : 0;
  const threads = GmailApp.search(QUERY(days, days > 7), start, days > 7 ? 30 : 15);
  for (const t of threads) {
    if (Date.now() - started > 270000) { if (days > 7) props.setProperty('offset', String(start)); return; } // Google riba – tęsime kitą kartą
    let ok = true;
    for (const m of t.getMessages()) {
      if (m.getDate() < new Date(Date.now() - days * 864e5)) continue;
      if (me && m.getFrom().toLowerCase().indexOf(me) >= 0) continue; // savo išsiųstų (persiųstų) laiškų neimame
      const atts = m.getAttachments({ includeInlineImages: false })
        .filter(a => /pdf|pkpass/i.test(a.getContentType() + a.getName()) && a.getSize() < 8e6).slice(0, 5)
        .map(a => ({ name: a.getName(), mime: a.getContentType(), data: Utilities.base64Encode(a.getBytes()) }));
      const payload = { token: TOKEN, message_id: m.getId(), subject: m.getSubject(), from: m.getFrom(),
        date: m.getDate().toISOString(), body: m.getPlainBody().slice(0, 20000), attachments: atts };
      const r = UrlFetchApp.fetch(ENDPOINT, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
      Logger.log(m.getSubject() + ' → ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
      if (r.getResponseCode() >= 500) ok = false; // DI perkrautas – bandys kitą kartą
    }
    if (ok) t.addLabel(label);
    if (ok) start++;
  }
  if (days > 7) {
    if (threads.length < 30) { props.setProperty('backfill', 'done'); props.deleteProperty('offset'); }
    else props.setProperty('offset', String(start));
  }
}

// Paleiskite VIENĄ kartą: įjungia tikrinimą kas 15 min. (pirmi paleidimai peržiūri 6 mėn. laiškus)
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('scanTickets').timeBased().everyMinutes(15).create();
  backfill();
}

// Iš naujo peržiūrėti paskutinių 6 mėn. laiškus
function backfill() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty('backfill'); props.deleteProperty('offset');
  scanTickets();
}
`;
}
async function ticketsCard() {
  const [toks, imps] = await Promise.all([
    q(sb.from('ingest_tokens').select('*').eq('user_id', S.user.id).eq('family_id', fid())),
    q(sb.from('ticket_imports').select('*, events(title,starts_at)').eq('family_id', fid()).eq('status', 'created').order('created_at', { ascending: false }).limit(5))
  ]);
  const tok = toks[0];
  return h('div', { class: 'card' }, h('h3', {}, '🎟️ Bilietų asistentas (Gmail)'),
    h('p', { class: 'small' }, 'Pats suranda bilietų laiškus jūsų Gmail pašte ir sukuria renginį kalendoriuje su prisegtais bilietais (PDF ar Apple Wallet).'),
    tok ? [
      h('p', { class: 'small muted' }, tok.last_used ? `✓ Veikia · paskutinis patikrinimas prieš ${ago(tok.last_used)}` : '⏳ Laukiama, kol Gmail scenarijus prisijungs (atlikite nustatymą).'),
      imps.length > 0 && h('div', {}, imps.map(i => h('div', { class: 'row small' }, '🎫', h('div', { class: 'grow' }, i.events?.title || i.subject, h('div', { class: 's' }, i.events ? new Date(i.events.starts_at).toLocaleDateString('lt-LT') : ''))))),
      h('div', { class: 'two', style: 'margin-top:8px' }, h('button', { class: 'btn sec', onclick: () => ticketSetup(tok.token) }, 'Nustatymo instrukcija'),
        h('button', { class: 'btn bad', onclick: async () => { if (!confirm('Išjungti bilietų asistentą? Gmail scenarijus nebegalės kurti įvykių.')) return; await q(sb.from('ingest_tokens').delete().eq('token', tok.token)); route(); } }, 'Išjungti'))
    ] : h('button', { class: 'btn block', onclick: async () => { try { const [t] = await q(sb.from('ingest_tokens').insert({ family_id: fid(), user_id: S.user.id }).select()); ticketSetup(t.token); } catch (x) { err(x); } } }, 'Įjungti bilietų asistentą'));
}
function ticketSetup(token) {
  const code = gmailScript(token);
  const pre = h('pre', { class: 'code-box' }, code);
  sheet('Gmail bilietų asistentas', [
    h('p', { class: 'small' }, 'Šį nustatymą reikia atlikti VIENĄ kartą, patogiausia kompiuteryje. Užtruks ~3 min.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Paspauskite „Kopijuoti kodą“ žemiau.'),
      h('li', {}, 'Atidarykite ', h('a', { href: 'https://script.google.com/home/projects/create', target: '_blank' }, 'script.google.com → Naujas projektas'), ' (prisijunkite su tuo Gmail, kuriame gaunate bilietus).'),
      h('li', {}, 'Ištrinkite ten esantį tekstą ir įklijuokite nukopijuotą kodą. Spauskite 💾 (Save).'),
      h('li', {}, 'Viršuje pasirinkite funkciją „setup“ ir spauskite ▶ Run.'),
      h('li', {}, 'Google paprašys leidimo: „Review permissions“ → pasirinkite savo paskyrą → „Advanced“ → „Go to … (unsafe)“ → „Allow“. Tai jūsų pačių scenarijus, todėl Google rodo įspėjimą.'),
      h('li', {}, 'Viskas! Gmail bus tikrinamas kas 15 min., o rasti bilietai atsiras kalendoriuje. Apdoroti laiškai pažymimi žyme „Sapovalai“.')),
    h('button', { class: 'btn block', onclick: async () => { try { await navigator.clipboard.writeText(code); toast('✓ Kodas nukopijuotas'); } catch { const r = document.createRange(); r.selectNodeContents(pre); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Pažymėta – nukopijuokite'); } } }, '📋 Kopijuoti kodą'),
    h('p', { class: 'small muted' }, 'iCloud paštui: iCloud.com → Mail → ⚙️ → Taisyklės → „Jei tema turi „bilietas“ arba „ticket“ → Persiųsti į“ jūsų Gmail adresą.'),
    h('details', { class: 'help' }, h('summary', {}, 'Rodyti kodą'), pre)
  ]);
}

/* ---------- Pranešimai (Web Push) ---------- */
function b64ToBytes(b) { const pad = '='.repeat((4 - b.length % 4) % 4); const s = atob((b + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); }
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isStandalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}
async function enablePush() {
  if (!pushSupported()) { toast(/iphone|ipad/i.test(navigator.userAgent) && !isStandalone() ? 'Pirma įsidiekite programėlę į pradžios ekraną, tada įjunkite pranešimus' : 'Šis įrenginys pranešimų nepalaiko'); return false; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Pranešimai neleisti. Įjunkite: Nustatymai → Pranešimai → Šapovalai'); return false; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CFG.VAPID_PUBLIC) });
  const j = sub.toJSON();
  await q(sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, family_id: fid(), user_id: S.user.id, p256dh: j.keys.p256dh, auth: j.keys.auth }));
  toast('🔔 Pranešimai įjungti'); return true;
}
async function disablePush() {
  const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
  if (sub) { await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  toast('Pranešimai išjungti');
}
async function pushCard() {
  const st = await pushState().catch(() => 'unsupported');
  const ios = /iphone|ipad/i.test(navigator.userAgent);
  const txt = { on: 'Įjungta – gausite pranešimą, kai kitas šeimos narys ką nors pakeis.', off: 'Gaukite pranešimą, kai kitas šeimos narys ką nors prideda ar pakeičia.', denied: 'Pranešimai užblokuoti. iPhone: Nustatymai → Pranešimai → Šapovalai → Leisti.', unsupported: ios && !isStandalone() ? 'Pirma įsidiekite programėlę į pradžios ekraną (Bendrinti → Pridėti prie pradžios ekrano), tada atsidarykite ją iš ten.' : 'Šis įrenginys ar naršyklė pranešimų nepalaiko.' }[st];
  return h('div', { class: 'card' }, h('h3', {}, '🔔 Pranešimai'), h('p', { class: 'small' }, txt),
    st === 'off' && h('button', { class: 'btn block', onclick: async e => { e.target.disabled = true; try { await enablePush(); route(); } catch (x) { err(x); } finally { e.target.disabled = false; } } }, 'Įjungti pranešimus'),
    st === 'on' && h('div', { class: 'two' }, h('button', { class: 'btn sec', onclick: async () => { try { await enablePush(); } catch (x) { err(x); } } }, 'Atnaujinti'), h('button', { class: 'btn bad', onclick: async () => { await disablePush(); route(); } }, 'Išjungti')));
}

/* ---------- Maršrutai ---------- */
const ROUTES = { home: homeView, calendar: calendarView, lists: listsView, list: listView, chat: chatView, photos: photosView, places: placesView, contacts: contactsView, docs: docsView, recipes: recipesView, recipe: recipeView, meals: mealsView, budget: budgetView, settings: settingsView };
async function route() {
  if (!S.family) return;
  const [name, arg] = (location.hash.slice(2) || 'home').split('/');
  if (S.listSess && !(name === 'list' && arg === S.listSess.id)) flushListSession();
  if (leafletMap) { leafletMap.remove(); leafletMap = null; }
  try { await (ROUTES[name] || homeView)(arg); } catch (x) { err(x); }
}
window.addEventListener('hashchange', route);

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  S.user = session?.user || null;
  if (!S.user) { S.family = null; return authView(); }
  // Visada liekame prisijungę – atsijungiama tik paspaudus „Atsijungti“
  if (S.recovery) return newPasswordView();
  const mem = await q(sb.from('family_members').select('family_id, families(*)').eq('user_id', S.user.id).limit(1));
  if (!mem.length) { S.family = null; return onboardingView(); }
  S.family = mem[0].families;
  await loadMembers();
  loadFeedNames();
  loadPrefs();
  subscribe();
  route();
}
let lastUid;
S.recovery = /type=recovery/.test(location.hash);
sb.auth.onAuthStateChange((ev, session) => {
  const uid = session?.user?.id || null;
  if (ev === 'PASSWORD_RECOVERY') { S.recovery = true; lastUid = uid; S.user = session?.user; return newPasswordView(); }
  if (uid !== lastUid) { lastUid = uid; boot().catch(err); }
});

// Slaptažodžio laukeliuose – akutė parodyti / paslėpti slaptažodį
const EYE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.5 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function addEye(input) {
  if (input.dataset.eye) return; input.dataset.eye = '1';
  const wrap = document.createElement('span'); wrap.className = 'pw-wrap';
  input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
  const b = document.createElement('button'); b.type = 'button'; b.className = 'pw-eye'; b.innerHTML = EYE; b.setAttribute('aria-label', 'Rodyti slaptažodį');
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); const show = input.type === 'password'; input.type = show ? 'text' : 'password'; b.innerHTML = show ? EYE_OFF : EYE; b.setAttribute('aria-label', show ? 'Slėpti slaptažodį' : 'Rodyti slaptažodį'); });
  wrap.appendChild(b);
}
new MutationObserver(() => document.querySelectorAll('input[type=password]:not([data-eye])').forEach(i => i.parentNode && addEye(i)))
  .observe(document.documentElement, { childList: true, subtree: true });
