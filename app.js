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
const dayLabel = d => `${LT_WD_LONG[d.getDay()][0].toUpperCase() + LT_WD_LONG[d.getDay()].slice(1)}, ${LT_MONTHS[d.getMonth()]} ${d.getDate()} d.`;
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
const uuid = () => crypto.randomUUID();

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
async function shrink(file, max = 1600) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.85));
  } catch { return file; }
}
async function upload(folder, file, isImage = true) {
  const blob = isImage ? await shrink(file) : file;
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
  return new Promise(res => {
    const i = h('input', { type: 'file', accept, multiple });
    i.onchange = () => res([...i.files]); i.click();
  });
}

/* ---------- Ekrano karkasas ---------- */
const TABS = [['home', '🏠', 'Pradžia'], ['calendar', '📅', 'Kalendorius'], ['lists', '✅', 'Sąrašai'], ['chat', '💬', 'Pokalbiai'], ['more', '☰', 'Daugiau']];
const MORE = [['photos', '🖼️', 'Nuotraukos'], ['places', '📍', 'Vietos'], ['contacts', '📇', 'Kontaktai'], ['docs', '📁', 'Dokumentai'], ['recipes', '🍲', 'Receptai'], ['meals', '🍽️', 'Patiekalai'], ['budget', '💶', 'Biudžetas'], ['settings', '⚙️', 'Nustatymai']];
function layout(title, content, { back, fab, activeTab } = {}) {
  const tab = activeTab || (location.hash.slice(2).split('/')[0] || 'home');
  const tabOn = TABS.some(t => t[0] === tab) ? tab : 'more';
  $app.replaceChildren(...[
    h('header', { class: 'top' }, back && h('button', { class: 'back', onclick: () => history.back() }, '‹ Atgal'), h('h1', {}, title)),
    h('main', {}, content),
    fab && h('button', { class: 'fab', onclick: fab, 'aria-label': 'Pridėti' }, '+'),
    h('nav', { class: 'nav' }, TABS.map(([id, i, l]) => h('a', { href: '#/' + id, class: id === tabOn ? 'on' : '' }, h('span', { class: 'i' }, i), l)))
  ].filter(Boolean));
  window.scrollTo(0, 0);
}

/* ---------- Prisijungimas ---------- */
function authView(mode = 'login') {
  const email = inp({ type: 'email', autocomplete: 'email', placeholder: 'vardas@pastas.lt' });
  const pass = inp({ type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', placeholder: 'mažiausiai 6 simboliai' });
  const go = async e => {
    e.preventDefault();
    try {
      if (mode === 'login') {
        await q(sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }));
      } else {
        const data = await q(sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { emailRedirectTo: location.origin + location.pathname } }));
        if (!data.session) { toast('Patikrinkite el. paštą ir patvirtinkite paskyrą, tada prisijunkite.'); authView('login'); }
      }
    } catch (x) { err(x); }
  };
  $app.replaceChildren(h('div', { class: 'auth' },
    h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' }),
    h('h1', {}, CFG.APP_NAME), h('p', { class: 'muted' }, 'Šeimos kalendorius, sąrašai, pokalbiai ir daugiau'),
    h('form', { class: 'card', onsubmit: go },
      field('El. paštas', email), field('Slaptažodis', pass),
      h('button', { class: 'btn block', type: 'submit' }, mode === 'login' ? 'Prisijungti' : 'Susikurti paskyrą')),
    h('p', {}, h('button', { class: 'btn ghost', onclick: () => authView(mode === 'login' ? 'signup' : 'login') }, mode === 'login' ? 'Neturite paskyros? Registruokitės' : 'Jau turite paskyrą? Prisijunkite'))
  ));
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
async function homeView() {
  const today = new Date(); const start = new Date(today); start.setHours(0, 0, 0, 0);
  const [evs, items, meals, msgs, budget] = await Promise.all([
    q(sb.from('events').select('*').eq('family_id', fid()).gte('starts_at', start.toISOString()).lt('starts_at', addDays(start, 3).toISOString()).order('starts_at')),
    q(sb.from('list_items').select('*, lists(name)').eq('family_id', fid()).eq('done', false).eq('assignee', S.user.id).order('due_date', { nullsFirst: false }).limit(8)),
    q(sb.from('meals').select('*, recipes(title)').eq('family_id', fid()).eq('date', ymd(today))),
    q(sb.from('messages').select('*').eq('family_id', fid()).order('created_at', { ascending: false }).limit(3)),
    q(sb.from('budget_entries').select('amount,kind').eq('family_id', fid()).gte('date', ymd(new Date(today.getFullYear(), today.getMonth(), 1))))
  ]);
  const exp = budget.filter(b => b.kind === 'expense').reduce((a, b) => a + +b.amount, 0);
  const inc = budget.filter(b => b.kind === 'income').reduce((a, b) => a + +b.amount, 0);
  layout(`Labas, ${S.me?.display_name || ''}`, [
    h('p', { class: 'muted', style: 'margin:0 0 12px' }, dayLabel(today)),
    h('div', { class: 'card' }, h('h3', {}, 'Artimiausi įvykiai'),
      evs.length ? evs.map(eventRow) : h('div', { class: 'muted small' }, 'Per 3 dienas įvykių nėra'),
      h('a', { href: '#/calendar', class: 'btn ghost' }, 'Visas kalendorius →')),
    h('div', { class: 'card' }, h('h3', {}, 'Mano užduotys'),
      items.length ? items.map(i => h('div', { class: 'row' }, h('button', { class: 'check', onclick: async () => { await q(sb.from('list_items').update({ done: true }).eq('id', i.id)); homeView(); } }),
        h('div', { class: 'grow' }, h('div', { class: 't' }, i.text), h('div', { class: 's' }, i.lists?.name, i.due_date && ' · iki ' + i.due_date)))) : h('div', { class: 'muted small' }, 'Jums priskirtų užduočių nėra')),
    h('div', { class: 'card' }, h('h3', {}, 'Šiandien valgome'),
      meals.length ? meals.map(m => h('div', { class: 'slot' }, h('span', { class: 'lb' }, m.slot), m.recipes?.title || m.title)) : h('div', { class: 'muted small' }, 'Neplanuota'),
      h('a', { href: '#/meals', class: 'btn ghost' }, 'Patiekalų planas →')),
    h('div', { class: 'card' }, h('h3', {}, 'Naujausios žinutės'),
      msgs.length ? msgs.map(m => h('div', { class: 'row' }, avatar(member(m.user_id)), h('div', { class: 'grow' }, h('div', { class: 't' }, m.body || '📷 Nuotrauka'), h('div', { class: 's' }, member(m.user_id)?.display_name, ' · ', ago(m.created_at))))) : h('div', { class: 'muted small' }, 'Žinučių dar nėra'),
      h('a', { href: '#/chat', class: 'btn ghost' }, 'Į pokalbį →')),
    h('div', { class: 'card' }, h('h3', {}, 'Mėnesio biudžetas'),
      h('div', { class: 'sum', style: 'margin:0' }, h('div', {}, h('span', { class: 'small muted' }, 'Pajamos'), h('b', { class: 'pos' }, money(inc))), h('div', {}, h('span', { class: 'small muted' }, 'Išlaidos'), h('b', { class: 'neg' }, money(exp))), h('div', {}, h('span', { class: 'small muted' }, 'Likutis'), h('b', {}, money(inc - exp)))))
  ]);
}

/* ---------- Kalendorius ---------- */
function eventRow(e) {
  const d = new Date(e.starts_at);
  const who = (e.member_ids || []).map(member).filter(Boolean);
  const color = e.color || who[0]?.color || 'var(--pri)';
  return h('div', { class: 'ev', onclick: () => eventForm(e) },
    h('div', { class: 'bar', style: `background:${color}` }),
    h('div', { class: 'tm' }, e.all_day ? 'Visą d.' : hm(d), h('div', { class: 'small' }, `${d.getMonth() + 1}-${pad(d.getDate())}`)),
    h('div', { class: 'grow' }, h('div', { class: 't' }, e.title), h('div', { class: 's' }, [who.map(w => w.display_name).join(', '), e.location].filter(Boolean).join(' · '))));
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
    cells.push(h('button', { class: 'd' + (d.getMonth() !== m0.getMonth() ? ' out' : '') + (k === ymd(now) ? ' today' : '') + (k === S.cal.sel ? ' sel' : ''), onclick: () => { S.cal.sel = k; calendarView(); } }, d.getDate(), h('span', { class: 'dots' }, dots)));
  }
  const selEvs = byDay[S.cal.sel] || [];
  const shift = n => { S.cal.month = new Date(m0.getFullYear(), m0.getMonth() + n, 1); calendarView(); };
  layout('Kalendorius', [
    h('div', { class: 'cal-head' }, h('button', { class: 'btn ghost', onclick: () => shift(-1) }, '‹'), h('b', {}, `${m0.getFullYear()} ${LT_MONTHS[m0.getMonth()]}`), h('button', { class: 'btn ghost', onclick: () => shift(1) }, '›')),
    h('div', { class: 'cal' }, LT_WD.map(w => h('div', { class: 'wd' }, w)), cells),
    h('div', { class: 'card' }, h('h3', {}, dayLabel(parseYmd(S.cal.sel))), selEvs.length ? selEvs.map(eventRow) : h('div', { class: 'muted small' }, 'Įvykių nėra'))
  ], { fab: () => eventForm(null, S.cal.sel) });
}
function eventForm(e, dateStr) {
  const st = e ? new Date(e.starts_at) : null; const en = e?.ends_at ? new Date(e.ends_at) : null;
  const title = inp({ value: e?.title || '', placeholder: 'Pavadinimas' });
  const date = inp({ type: 'date', value: st ? ymd(st) : (dateStr || ymd(new Date())) });
  const allDay = inp({ type: 'checkbox', checked: e?.all_day });
  const t1 = inp({ type: 'time', value: st ? hm(st) : '09:00' });
  const t2 = inp({ type: 'time', value: en ? hm(en) : (st ? hm(new Date(st.getTime() + 3600e3)) : '10:00') });
  const who = memberChips(e?.member_ids || [S.user.id]);
  const loc = inp({ value: e?.location || '', placeholder: 'Vieta' });
  const notes = h('textarea', { placeholder: 'Pastabos' }, e?.notes || '');
  sheet(e ? 'Įvykis' : 'Naujas įvykis', [
    field('Pavadinimas', title), field('Data', date),
    h('label', { class: 'field', style: 'display:flex;gap:8px;align-items:center' }, allDay, 'Visą dieną'),
    h('div', { class: 'two' }, field('Nuo', t1), field('Iki', t2)),
    h('span', { class: 'small muted' }, 'Kas dalyvauja'), who, field('Vieta', loc), field('Pastabos', notes)
  ], {
    onSave: async () => {
      if (!title.value.trim()) { toast('Įrašykite pavadinimą'); return false; }
      const d = date.value;
      const s = allDay.checked ? new Date(d + 'T00:00') : new Date(`${d}T${t1.value || '09:00'}`);
      const f = allDay.checked ? null : new Date(`${d}T${t2.value || t1.value}`);
      const row = { family_id: fid(), title: title.value.trim(), starts_at: s.toISOString(), ends_at: f?.toISOString() || null, all_day: allDay.checked, member_ids: who.value(), location: loc.value || null, notes: notes.value || null };
      if (e) await q(sb.from('events').update(row).eq('id', e.id)); else await q(sb.from('events').insert(row));
      S.cal.sel = d; route();
    },
    onDelete: e && (async () => { await q(sb.from('events').delete().eq('id', e.id)); route(); })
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
    h('span', { style: 'font-size:22px' }, l.kind === 'shopping' ? '🛒' : '📝'), h('div', { class: 'grow' }, h('div', { class: 't' }, l.name), h('div', { class: 's' }, cnt(l.id))), h('span', { class: 'muted' }, '›'))))
    : h('div', { class: 'empty' }, 'Sukurkite pirmą sąrašą, pvz. „Pirkiniai“ arba „Namų darbai“'),
  { fab: () => listForm() });
}
function listForm(l) {
  const name = inp({ value: l?.name || '', placeholder: 'pvz. Pirkiniai' });
  let kind = l?.kind || 'todo';
  const seg = h('div', { class: 'seg' }, [['todo', 'Užduotys'], ['shopping', 'Pirkiniai']].map(([k, t]) => { const b = h('button', { type: 'button', class: k === kind ? 'on' : '', onclick: () => { kind = k; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); } }, t); return b; }));
  sheet(l ? 'Sąrašas' : 'Naujas sąrašas', [field('Pavadinimas', name), seg], {
    onSave: async () => {
      if (!name.value.trim()) return false;
      if (l) await q(sb.from('lists').update({ name: name.value.trim(), kind }).eq('id', l.id));
      else { const [n] = await q(sb.from('lists').insert({ family_id: fid(), name: name.value.trim(), kind }).select()); location.hash = '#/list/' + n.id; return; }
      route();
    },
    onDelete: l && (async () => { await q(sb.from('lists').delete().eq('id', l.id)); location.hash = '#/lists'; })
  });
}
async function listView(id) {
  const [[l], items] = await Promise.all([
    q(sb.from('lists').select('*').eq('id', id)),
    q(sb.from('list_items').select('*').eq('list_id', id).order('done').order('created_at'))
  ]);
  if (!l) { location.hash = '#/lists'; return; }
  const add = inp({ class: 'inp', placeholder: l.kind === 'shopping' ? 'Ką nupirkti?' : 'Nauja užduotis' });
  const doAdd = async () => { const t = add.value.trim(); if (!t) return; add.value = ''; await q(sb.from('list_items').insert({ family_id: fid(), list_id: id, text: t })); listView(id).then(() => document.querySelector('.add-row .inp')?.focus()); };
  add.addEventListener('keydown', e => { if (e.key === 'Enter') doAdd(); });
  const open = items.filter(i => !i.done), done = items.filter(i => i.done);
  const row = i => h('div', { class: 'row' + (i.done ? ' done' : '') },
    h('button', { class: 'check' + (i.done ? ' on' : ''), onclick: async () => { await q(sb.from('list_items').update({ done: !i.done }).eq('id', i.id)); listView(id); } }, i.done ? '✓' : ''),
    h('div', { class: 'grow', onclick: () => itemForm(i) }, h('div', { class: 't' }, i.text), (i.assignee || i.due_date) && h('div', { class: 's' }, [member(i.assignee)?.display_name, i.due_date && 'iki ' + i.due_date].filter(Boolean).join(' · '))),
    i.assignee && h('span', { class: 'dot', style: `background:${member(i.assignee)?.color}` }));
  layout(l.name, [
    h('div', { class: 'add-row' }, add, h('button', { class: 'btn', onclick: doAdd }, 'Pridėti')),
    h('div', { class: 'card' }, open.length ? open.map(row) : h('div', { class: 'muted small' }, 'Viskas atlikta 🎉')),
    done.length > 0 && h('div', { class: 'card' }, h('h3', {}, `Atlikta (${done.length})`), done.map(row),
      h('button', { class: 'btn ghost', onclick: async () => { await q(sb.from('list_items').delete().eq('list_id', id).eq('done', true)); listView(id); } }, 'Išvalyti atliktus')),
    h('button', { class: 'btn ghost', onclick: () => listForm(l) }, 'Sąrašo nustatymai')
  ], { back: true, activeTab: 'lists' });
}
function itemForm(i) {
  const text = inp({ value: i.text }); const who = memberSelect(i.assignee); const due = inp({ type: 'date', value: i.due_date || '' });
  sheet('Užduotis', [field('Tekstas', text), field('Atsakingas', who), field('Terminas', due)], {
    onSave: async () => { await q(sb.from('list_items').update({ text: text.value.trim() || i.text, assignee: who.value || null, due_date: due.value || null }).eq('id', i.id)); route(); },
    onDelete: async () => { await q(sb.from('list_items').delete().eq('id', i.id)); route(); }
  });
}

/* ---------- Pokalbiai ---------- */
async function chatView() {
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
function msgBubble(m, url) {
  const mine = m.user_id === S.user.id; const who = member(m.user_id);
  return h('div', { class: 'msg' + (mine ? ' me' : '') },
    !mine && h('div', { class: 'who', style: `color:${who?.color}` }, who?.display_name || '?'),
    m.body && h('div', {}, m.body),
    m.photo_path && h('img', { src: url(m.photo_path), loading: 'lazy', onclick: () => viewer(url(m.photo_path)) }),
    h('div', { class: 'when' }, hm(new Date(m.created_at))));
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

/* ---------- Dokumentai ---------- */
let docFolder = 'Visi';
async function docsView() {
  const docs = await q(sb.from('documents').select('*').eq('family_id', fid()).order('created_at', { ascending: false }));
  const folders = ['Visi', ...new Set(docs.map(d => d.folder || 'Bendri'))];
  const shown = docFolder === 'Visi' ? docs : docs.filter(d => (d.folder || 'Bendri') === docFolder);
  const icon = m => m?.includes('pdf') ? '📕' : m?.startsWith('image') ? '🖼️' : m?.includes('sheet') || m?.includes('excel') ? '📊' : m?.includes('word') ? '📘' : '📄';
  const open = async d => { const w = window.open('', '_blank'); try { const { data } = await sb.storage.from('family').createSignedUrl(d.path, 600); if (w) w.location = data.signedUrl; else location.href = data.signedUrl; } catch (x) { w?.close(); err(x); } };
  layout('Dokumentai', [
    h('div', { class: 'chips' }, folders.map(f => h('button', { class: 'chip' + (f === docFolder ? ' on' : ''), onclick: () => { docFolder = f; docsView(); } }, f))),
    shown.length ? h('div', { class: 'card' }, shown.map(d => h('div', { class: 'row' }, h('span', { style: 'font-size:24px' }, icon(d.mime)),
      h('div', { class: 'grow', onclick: () => open(d) }, h('div', { class: 't' }, d.title), h('div', { class: 's' }, `${d.folder || 'Bendri'} · ${new Date(d.created_at).toLocaleDateString('lt-LT')}${d.size ? ' · ' + Math.round(d.size / 1024) + ' KB' : ''}`)),
      h('button', { class: 'btn bad', onclick: async () => { if (!confirm('Ištrinti dokumentą?')) return; try { await q(sb.from('documents').delete().eq('id', d.id)); await sb.storage.from('family').remove([d.path]); docsView(); } catch (x) { err(x); } } }, '✕'))))
      : h('div', { class: 'empty' }, 'Čia laikykite pasus, draudimus, garantijas, sutartis ir kt.')
  ], { back: true, fab: () => docForm() });
}
function docForm() {
  const title = inp({ placeholder: 'pvz. Automobilio draudimas' });
  const folder = inp({ value: docFolder === 'Visi' ? 'Bendri' : docFolder, list: 'doc-folders' });
  let file = null; const lbl = h('span', { class: 'muted small' }, 'Failas nepasirinktas');
  sheet('Naujas dokumentas', [field('Pavadinimas', title), field('Aplankas', folder),
    h('button', { class: 'btn sec block', type: 'button', onclick: async () => { const [f] = await pickFiles({ accept: '*/*' }); if (f) { file = f; lbl.textContent = f.name; if (!title.value) title.value = f.name.replace(/\.[^.]+$/, ''); } } }, 'Pasirinkti failą / nufotografuoti'), h('p', {}, lbl)], {
    saveText: 'Įkelti',
    onSave: async () => {
      if (!file) { toast('Pasirinkite failą'); return false; }
      const p = await upload('docs', file, false);
      await q(sb.from('documents').insert({ family_id: fid(), title: title.value.trim() || file.name, folder: folder.value.trim() || 'Bendri', path: p, mime: file.type, size: file.size }));
      route();
    }
  });
}

/* ---------- Receptai ---------- */
async function recipesView() {
  const rs = await q(sb.from('recipes').select('*').eq('family_id', fid()).order('title'));
  const url = await signed(rs.map(r => r.photo_path).filter(Boolean));
  const search = inp({ class: 'inp', placeholder: '🔍 Ieškoti recepto ar ingrediento', style: 'margin-bottom:12px' });
  const box = h('div');
  const draw = () => {
    const s = search.value.toLowerCase();
    const f = rs.filter(r => !s || [r.title, r.tags, r.ingredients].join(' ').toLowerCase().includes(s));
    box.replaceChildren(f.length ? h('div', { class: 'card' }, f.map(r => h('a', { class: 'row', href: '#/recipe/' + r.id, style: 'text-decoration:none;color:inherit' },
      r.photo_path ? h('img', { src: url(r.photo_path), style: 'width:52px;height:52px;border-radius:10px;object-fit:cover' }) : h('span', { style: 'font-size:30px;width:52px;text-align:center' }, '🍲'),
      h('div', { class: 'grow' }, h('div', { class: 't' }, r.title), h('div', { class: 's' }, [r.minutes && r.minutes + ' min.', r.servings && r.servings + ' porc.', r.tags].filter(Boolean).join(' · ')))))) : h('div', { class: 'empty' }, 'Receptų dar nėra'));
  };
  search.addEventListener('input', draw); draw();
  layout('Receptai', [search, box], { back: true, fab: () => recipeForm() });
}
async function recipeView(id) {
  const [r] = await q(sb.from('recipes').select('*').eq('id', id));
  if (!r) { location.hash = '#/recipes'; return; }
  const url = await signed([r.photo_path].filter(Boolean));
  const ingr = (r.ingredients || '').split('\n').map(s => s.trim()).filter(Boolean);
  layout(r.title, [
    r.photo_path && h('img', { src: url(r.photo_path), style: 'width:100%;border-radius:16px;margin-bottom:12px;max-height:280px;object-fit:cover' }),
    h('p', { class: 'muted' }, [r.minutes && '⏱ ' + r.minutes + ' min.', r.servings && '🍽 ' + r.servings + ' porc.', r.tags].filter(Boolean).join('   ')),
    h('div', { class: 'card' }, h('h3', {}, 'Ingredientai'), ingr.length ? ingr.map(i => h('div', { class: 'row' }, '• ', i)) : h('div', { class: 'muted small' }, '—'),
      ingr.length > 0 && h('button', { class: 'btn ghost', onclick: () => toShopping(ingr) }, '🛒 Į pirkinių sąrašą')),
    h('div', { class: 'card' }, h('h3', {}, 'Gaminimas'), h('pre', { class: 'txt' }, r.steps || '—')),
    h('div', { class: 'two' }, h('button', { class: 'btn', onclick: () => mealForm(null, ymd(new Date()), r.id) }, '📅 Į planą'), h('button', { class: 'btn sec', onclick: () => recipeForm(r) }, 'Redaguoti'))
  ], { back: true, activeTab: 'more' });
}
async function shoppingList() {
  let [l] = await q(sb.from('lists').select('*').eq('family_id', fid()).eq('kind', 'shopping').order('created_at').limit(1));
  if (!l) [l] = await q(sb.from('lists').insert({ family_id: fid(), name: 'Pirkiniai', kind: 'shopping' }).select());
  return l;
}
async function toShopping(lines) {
  try {
    const l = await shoppingList();
    await q(sb.from('list_items').insert(lines.map(t => ({ family_id: fid(), list_id: l.id, text: t }))));
    toast(`Pridėta į „${l.name}“: ${lines.length}`);
  } catch (x) { err(x); }
}
function recipeForm(r) {
  const title = inp({ value: r?.title || '' }), minutes = inp({ type: 'number', inputmode: 'numeric', value: r?.minutes || '' }), servings = inp({ type: 'number', inputmode: 'numeric', value: r?.servings || '' });
  const tags = inp({ value: r?.tags || '', placeholder: 'pvz. sriuba, greita' });
  const ingr = h('textarea', { placeholder: 'Kiekvienas ingredientas naujoje eilutėje' }, r?.ingredients || '');
  const steps = h('textarea', { placeholder: 'Gaminimo eiga', style: 'min-height:140px' }, r?.steps || '');
  let photo = null; const lbl = h('span', { class: 'small muted' }, r?.photo_path ? 'Nuotrauka yra' : '');
  sheet(r ? 'Redaguoti receptą' : 'Naujas receptas', [field('Pavadinimas', title), h('div', { class: 'two' }, field('Laikas, min.', minutes), field('Porcijos', servings)), field('Žymos', tags), field('Ingredientai', ingr), field('Gaminimas', steps),
    h('button', { class: 'btn sec', type: 'button', onclick: async () => { const [f] = await pickFiles(); if (f) { photo = f; lbl.textContent = '✓ ' + f.name; } } }, '📷 Nuotrauka'), ' ', lbl], {
    onSave: async () => {
      if (!title.value.trim()) return false;
      const row = { family_id: fid(), title: title.value.trim(), minutes: +minutes.value || null, servings: +servings.value || null, tags: tags.value || null, ingredients: ingr.value, steps: steps.value };
      if (photo) row.photo_path = await upload('recipes', photo);
      if (r) { await q(sb.from('recipes').update(row).eq('id', r.id)); route(); }
      else { const [n] = await q(sb.from('recipes').insert(row).select()); location.hash = '#/recipe/' + n.id; }
    },
    onDelete: r && (async () => { await q(sb.from('recipes').delete().eq('id', r.id)); location.hash = '#/recipes'; })
  });
}

/* ---------- Patiekalų planas ---------- */
const SLOTS = ['pusryčiai', 'pietūs', 'vakarienė', 'užkandis'];
async function mealsView() {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  S.mealWeek ||= addDays(t, -((t.getDay() + 6) % 7));
  const w0 = S.mealWeek, w1 = addDays(w0, 6);
  const meals = await q(sb.from('meals').select('*, recipes(id,title,ingredients)').eq('family_id', fid()).gte('date', ymd(w0)).lte('date', ymd(w1)));
  const shift = n => { S.mealWeek = addDays(w0, 7 * n); mealsView(); };
  const days = [...Array(7)].map((_, i) => addDays(w0, i));
  const weekShopping = () => {
    const lines = meals.flatMap(m => (m.recipes?.ingredients || '').split('\n').map(s => s.trim()).filter(Boolean));
    if (!lines.length) return toast('Šią savaitę suplanuoti receptai neturi ingredientų');
    toShopping(lines);
  };
  layout('Patiekalai', [
    h('div', { class: 'cal-head' }, h('button', { class: 'btn ghost', onclick: () => shift(-1) }, '‹'), h('b', { style: 'font-size:16px' }, `${w0.getMonth() + 1}-${pad(w0.getDate())} – ${w1.getMonth() + 1}-${pad(w1.getDate())}`), h('button', { class: 'btn ghost', onclick: () => shift(1) }, '›')),
    days.map(d => {
      const k = ymd(d); const dm = meals.filter(m => m.date === k);
      return h('div', { class: 'card day' + (k === ymd(t) ? ' today' : ''), style: k === ymd(t) ? 'border:2px solid var(--pri)' : '' }, h('h4', {}, dayLabel(d)),
        dm.sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)).map(m => h('div', { class: 'slot', onclick: () => m.recipes ? (location.hash = '#/recipe/' + m.recipes.id) : mealForm(m) }, h('span', { class: 'lb' }, m.slot), h('span', { class: 'grow' }, m.recipes?.title || m.title),
          h('button', { class: 'btn bad', style: 'padding:2px 6px', onclick: async e => { e.stopPropagation(); await q(sb.from('meals').delete().eq('id', m.id)); mealsView(); } }, '✕'))),
        h('button', { class: 'btn ghost', style: 'padding:4px 0', onclick: () => mealForm(null, k) }, '+ Pridėti'));
    }),
    h('button', { class: 'btn sec block', onclick: weekShopping }, '🛒 Savaitės ingredientai → pirkiniai')
  ], { back: true });
}
async function mealForm(m, dateStr, recipeId) {
  const rs = await q(sb.from('recipes').select('id,title').eq('family_id', fid()).order('title'));
  const date = inp({ type: 'date', value: m?.date || dateStr });
  const slot = h('select', {}, SLOTS.map(s => h('option', { selected: s === (m?.slot || 'vakarienė') }, s)));
  const rec = h('select', {}, h('option', { value: '' }, '— be recepto —'), rs.map(r => h('option', { value: r.id, selected: r.id === (m?.recipe_id || recipeId) }, r.title)));
  const title = inp({ value: m?.title || '', placeholder: 'arba tiesiog įrašykite, pvz. „Picos vakaras“' });
  sheet('Patiekalas', [field('Data', date), field('Valgis', slot), field('Receptas', rec), field('Pavadinimas', title)], {
    onSave: async () => {
      if (!rec.value && !title.value.trim()) { toast('Pasirinkite receptą arba įrašykite pavadinimą'); return false; }
      const row = { family_id: fid(), date: date.value, slot: slot.value, recipe_id: rec.value || null, title: title.value.trim() || null };
      if (m) await q(sb.from('meals').update(row).eq('id', m.id)); else await q(sb.from('meals').insert(row));
      toast('Įtraukta į planą');
      if (location.hash.startsWith('#/meals')) mealsView();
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
function moreView() {
  layout('Daugiau', h('div', { class: 'tiles' }, MORE.map(([id, i, l]) => h('a', { class: 'tile', href: '#/' + id }, h('span', { class: 'i' }, i), l))));
}
async function settingsView() {
  const [fam] = await q(sb.from('families').select('*').eq('id', fid()));
  const name = inp({ value: S.me?.display_name || '' });
  const famName = inp({ value: fam.name });
  const shareText = `Prisijunk prie mūsų šeimos programėlės „${fam.name}“: ${location.origin + location.pathname}\nPakvietimo kodas: ${fam.invite_code}`;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent); const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  layout('Nustatymai', [
    h('div', { class: 'card' }, h('h3', {}, 'Pakvieskite šeimos narius'), h('div', { class: 'code' }, fam.invite_code),
      h('p', { class: 'small muted' }, 'Šeimos narys atsidaro programėlę, užsiregistruoja ir įveda šį kodą.'),
      h('button', { class: 'btn block', onclick: async () => { try { if (navigator.share) await navigator.share({ text: shareText }); else { await navigator.clipboard.writeText(shareText); toast('Nukopijuota'); } } catch { } } }, 'Siųsti pakvietimą')),
    h('div', { class: 'card' }, h('h3', {}, 'Nariai'), S.members.map(m => h('div', { class: 'row' }, avatar(m), h('div', { class: 'grow' }, h('div', { class: 't' }, m.display_name), h('div', { class: 's' }, m.role === 'admin' ? 'administratorius' : 'narys'))))),
    h('div', { class: 'card' }, h('h3', {}, 'Mano profilis'), field('Mano vardas', name),
      h('div', { class: 'chips' }, COLORS.map(c => h('button', { class: 'chip', style: `background:${c};border-color:${c};width:30px;height:30px;padding:0;${c === S.me?.color ? 'outline:3px solid var(--ink)' : ''}`, onclick: async () => { await q(sb.from('family_members').update({ color: c }).eq('family_id', fid()).eq('user_id', S.user.id)); await loadMembers(); settingsView(); } }))),
      field('Šeimos pavadinimas', famName),
      h('button', { class: 'btn sec block', onclick: async () => { try { await q(sb.from('family_members').update({ display_name: name.value.trim() || S.me.display_name }).eq('family_id', fid()).eq('user_id', S.user.id)); await q(sb.from('families').update({ name: famName.value.trim() || fam.name }).eq('id', fid())); await loadMembers(); toast('Išsaugota'); } catch (x) { err(x); } } }, 'Išsaugoti')),
    isIOS && !standalone && h('div', { class: 'card' }, h('h3', {}, 'Įsidiekite į iPhone'), h('p', { class: 'small' }, 'Safari apačioje paspauskite „Bendrinti“ (kvadratas su rodykle) → „Pridėti prie pradžios ekrano“ (Add to Home Screen).')),
    h('div', { class: 'card' }, h('div', { class: 'small muted' }, S.user.email), h('button', { class: 'btn bad', onclick: () => sb.auth.signOut() }, 'Atsijungti'))
  ], { back: true });
}

/* ---------- Maršrutai ---------- */
const ROUTES = { home: homeView, calendar: calendarView, lists: listsView, list: listView, chat: chatView, more: moreView, photos: photosView, places: placesView, contacts: contactsView, docs: docsView, recipes: recipesView, recipe: recipeView, meals: mealsView, budget: budgetView, settings: settingsView };
async function route() {
  if (!S.family) return;
  const [name, arg] = (location.hash.slice(2) || 'home').split('/');
  if (leafletMap) { leafletMap.remove(); leafletMap = null; }
  try { await (ROUTES[name] || homeView)(arg); } catch (x) { err(x); }
}
window.addEventListener('hashchange', route);

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  S.user = session?.user || null;
  if (!S.user) { S.family = null; return authView(); }
  const mem = await q(sb.from('family_members').select('family_id, families(*)').eq('user_id', S.user.id).limit(1));
  if (!mem.length) { S.family = null; return onboardingView(); }
  S.family = mem[0].families;
  await loadMembers();
  subscribe();
  route();
}
let lastUid;
sb.auth.onAuthStateChange((ev, session) => {
  const uid = session?.user?.id || null;
  if (uid !== lastUid) { lastUid = uid; boot().catch(err); }
});
