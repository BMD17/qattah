import * as core from './core.js';
import { drawCard } from './card.js';

const KEY = 'qattah.v1';
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

const ERRORS = {
  number: () => 'اكتب رقم بس، مثل 120 أو 45.50',
  negative: () => 'المبلغ ما يكون بالسالب',
  large: () => 'المبلغ أكبر من الحد، 9,999,999',
  decimals: () => `${core.CURRENCIES[state.cur].name}: أقصى شي ${core.CURRENCIES[state.cur].digits === 3 ? '3 خانات' : 'خانتين'} بعد الفاصلة`,
};
const MESSAGES = {
  empty: 'التحويلات تطلع هنا أول ما تكتب اسمين ومبلغ.',
  alone: 'أضف شخص ثاني عشان تنقسم الحسبة.',
  zero: 'اكتب كم دفع واحد منكم على الأقل.',
  guests: 'الكل ضيوف. خلّ حصة واحد منكم على الأقل كاملة أو نص.',
  error: 'صحّح المبلغ المعلّم بالأحمر وتكمل الحسبة.',
};

let state = core.blankState();
let result = null;
let shared = false;
let storageWarned = false;
let detailsOpen = false;
let toastTimer;
let liveTimer;

const clearHash = () => history.replaceState(null, '', location.pathname + location.search);
const link = () => `${location.origin}${location.pathname}#q=${core.encodeState(state)}`;
const nextId = () => Math.max(0, ...state.people.map((p) => p.id)) + 1;

function load() {
  try {
    return core.cleanState(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return null;
  }
}

function save() {
  if (shared) {
    // A received link keeps its edits in the address, so the saved one is never touched.
    history.replaceState(null, '', '#q=' + core.encodeState(state));
    return;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    if (!storageWarned) toast('متصفحك ما يسمح بالحفظ. انسخ الرابط قبل ما تطلع.');
    storageWarned = true;
  }
}

function toast(text, undo) {
  const t = $('toast');
  const b = t.querySelector('button');
  t.querySelector('span').textContent = text;
  b.hidden = !undo;
  b.onclick = () => { t.hidden = true; undo(); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 8000 : 3500);
}

function personRow(p, index) {
  const who = `شخص ${index + 1}`;
  const shown = () => p.name.trim() || who;
  const name = el('input', { value: p.name, maxLength: core.MAX_NAME, placeholder: who, autocomplete: 'off', enterKeyHint: 'next' });
  const paid = el('input', { value: p.paid, maxLength: 20, inputMode: 'decimal', placeholder: '0', autocomplete: 'off', enterKeyHint: 'next' });
  name.dataset.f = 'name';
  paid.dataset.f = 'paid';
  const weight = el('select', {}, ...['2', '1', '4', '6', '0'].map((w) => el('option', { value: w, textContent: core.WEIGHTS[w] })));
  weight.value = String(p.w);
  const del = el('button', { type: 'button', className: 'del', textContent: '×' });
  const label = () => {
    paid.setAttribute('aria-label', `كم دفع ${shown()}`);
    weight.setAttribute('aria-label', `حصة ${shown()}`);
    del.setAttribute('aria-label', `احذف ${shown()}`);
  };
  name.setAttribute('aria-label', `اسم ${who}`);
  paid.setAttribute('aria-describedby', `err-${p.id}`);
  label();
  name.oninput = () => { p.name = name.value; label(); update(); };
  paid.oninput = () => { p.paid = paid.value; update(); };
  weight.onchange = () => { p.w = Number(weight.value); update(); };
  del.onclick = () => {
    const before = structuredClone(state);
    state.people = state.people.filter((q) => q !== p);
    while (state.people.length < 2) state.people.push(core.blankPerson(nextId()));
    render();
    $('add').focus();
    if (p.name.trim() || p.paid.trim()) toast(`حذفنا ${shown()}`, () => { state = before; render(); });
  };
  const li = el('li', { className: 'person' },
    el('div', { className: 'row' }, name, paid, weight, del),
    el('p', { className: 'err', id: `err-${p.id}`, hidden: true }));
  li.dataset.id = p.id;
  return li;
}

function moneyNode(value) {
  return el('span', { className: 'amt' },
    el('bdi', { textContent: core.formatAmount(value, result.digits) }), ' ',
    el('small', { textContent: core.CURRENCIES[state.cur].label }));
}

function renderResult() {
  const box = $('result');
  const good = result.status === 'ok' || result.status === 'even';
  $('share').hidden = !good;
  if (!good) {
    const warn = ['error', 'guests'].includes(result.status) ? ' warn' : '';
    box.replaceChildren(el('p', { className: 'empty' + warn, textContent: MESSAGES[result.status] }));
    return;
  }
  const total = `\u2068${core.formatAmount(result.total, result.digits)}\u2069 ${core.CURRENCIES[state.cur].label}`;
  const parts = [el('div', { className: 'total' },
    el('span', { textContent: `المجموع ${total}` }),
    el('span', { textContent: core.countLabel(result.rows.length, 'شخص', 'شخصين', 'أشخاص') }))];
  if (result.status === 'even') {
    parts.push(
      el('p', { className: 'done', textContent: 'الحساب خالص' }),
      el('p', { textContent: 'كل واحد دفع حصته بالضبط، ما لأحد شي عند أحد.' }));
  } else {
    parts.push(el('ul', { className: 'transfers' }, ...result.transfers.map((t) => el('li', {},
      el('span', { className: 'who' },
        el('b', {}, el('bdi', { textContent: result.rows[t.from].name })), ' يحوّل إلى ',
        el('b', {}, el('bdi', { textContent: result.rows[t.to].name }))),
      moneyNode(t.amount)))));
    const n = core.countLabel(result.transfers.length, 'تحويل', 'تحويلين', 'تحويلات');
    parts.push(el('p', { className: 'note', textContent: result.exact ? `${n}، وهذا أقل عدد ممكن يصفّي الحساب.` : `${n} تصفّي الحساب.` }));
    const pay = el('div', { className: 'pay' });
    result.rows.filter((r) => r.net > 0).forEach((r) => {
      const p = state.people.find((q) => q.id === r.id);
      const input = el('input', { value: p.pay, maxLength: 40, dir: 'auto', placeholder: 'آيبان أو رقم جوال (اختياري)', autocomplete: 'off' });
      input.oninput = () => { p.pay = input.value; r.pay = input.value; save(); };
      pay.append(el('label', {}, 'وين يحوّلون لـ ', el('bdi', { textContent: r.name }), '؟', input));
    });
    parts.push(pay);
  }
  const head = el('thead', {}, el('tr', {}, ...['الاسم', 'دفع', 'حصته'].map((t) => el('th', { scope: 'col', textContent: t }))));
  const body = el('tbody', {}, ...result.rows.map((r) => el('tr', {},
    el('td', { textContent: r.name }),
    el('td', { textContent: core.formatAmount(r.paid, result.digits) }),
    el('td', { textContent: core.formatAmount(r.share, result.digits) }))));
  const details = el('details', { open: detailsOpen }, el('summary', { textContent: 'كيف انحسبت؟' }), el('table', {}, head, body));
  details.ontoggle = () => { detailsOpen = details.open; };
  box.replaceChildren(...parts, details);
}

function update() {
  result = core.compute(state);
  document.querySelectorAll('.person').forEach((li) => {
    const code = result.errors[li.dataset.id];
    const err = li.querySelector('.err');
    li.classList.toggle('bad', Boolean(code));
    li.querySelector('[data-f=paid]').setAttribute('aria-invalid', String(Boolean(code)));
    err.hidden = !code;
    err.textContent = code ? ERRORS[code]() : '';
  });
  renderResult();
  $('example').hidden = core.hasWork(state);
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    $('live').textContent = result.status === 'ok'
      ? core.countLabel(result.transfers.length, 'تحويل', 'تحويلين', 'تحويلات')
      : result.status === 'even' ? 'الحساب خالص' : '';
  }, 900);
  save();
}

function render() {
  const full = state.people.length >= core.MAX_PEOPLE;
  $('title').value = state.title;
  $('cur').value = state.cur;
  $('people').replaceChildren(...state.people.map(personRow));
  $('add').disabled = full;
  $('add').textContent = full ? `الحد ${core.MAX_PEOPLE} شخص` : 'أضف شخص';
  $('shared').hidden = !shared;
  update();
}

function addPerson() {
  if (state.people.length >= core.MAX_PEOPLE) return;
  state.people.push(core.blankPerson(nextId()));
  render();
  $('people').lastElementChild.querySelector('input').focus();
}

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = el('textarea', { value: text, readOnly: true, className: 'sr' });
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    if (!ok) return toast('المتصفح منع النسخ. جرّب زر الواتساب.');
  }
  toast(done);
}

function openFromHash() {
  const m = /^#q=(.+)$/.exec(location.hash);
  const mine = load();
  shared = false;
  if (!m) {
    state = mine || core.blankState();
    return render();
  }
  const got = core.decodeState(m[1]);
  if (!got) {
    clearHash();
    state = mine || core.blankState();
    render();
    return toast('الرابط ناقص أو خربان. اطلب من صاحبه يرسله مرة ثانية.');
  }
  shared = Boolean(mine && core.hasWork(mine) && core.encodeState(mine) !== core.encodeState(got));
  state = got;
  if (!shared) clearHash();
  render();
}

$('cur').append(...Object.entries(core.CURRENCIES).map(([k, c]) => el('option', { value: k, textContent: c.label, title: c.name })));
$('title').oninput = () => { state.title = $('title').value; $('example').hidden = core.hasWork(state); save(); };
$('cur').onchange = () => { state.cur = $('cur').value; update(); };
$('add').onclick = addPerson;
$('people').onkeydown = (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const all = [...$('people').querySelectorAll('input')];
  const next = all[all.indexOf(e.target) + 1];
  if (next) next.focus();
  else addPerson();
};
$('example').onclick = () => {
  const before = structuredClone(state);
  const demo = [['خالد', '500'], ['ماجد', '220'], ['تركي', '80'], ['بندر', '']];
  state = { title: 'كشتة الثمامة', cur: state.cur, people: demo.map(([name, paid], i) => ({ ...core.blankPerson(i + 1), name, paid })) };
  render();
  toast('هذا مثال، عدّل عليه أو تراجع.', () => { state = before; render(); });
};
$('reset').onclick = () => {
  const before = structuredClone(state);
  const had = core.hasWork(state);
  state = { ...core.blankState(), cur: state.cur };
  render();
  $('title').focus();
  if (had) toast('بدأنا قطّة جديدة.', () => { state = before; render(); });
};
$('adopt').onclick = () => {
  const old = load();
  const now = state;
  shared = false;
  clearHash();
  render();
  toast('حفظناها مكان قطّتك.', () => {
    state = old;
    save();
    shared = true;
    state = now;
    render();
  });
};
$('back').onclick = () => { clearHash(); openFromHash(); };
$('wa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(core.buildMessage(state, result, link())), '_blank', 'noopener');
$('link').onclick = () => copy(link(), 'نسخنا الرابط.');
$('img').onclick = async () => {
  try {
    const blob = await drawCard(state, result);
    const file = new File([blob], 'qattah.png', { type: 'image/png' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const a = el('a', { href: URL.createObjectURL(blob), download: 'qattah.png' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    toast('نزّلنا الصورة في جهازك.');
  } catch {
    toast('ما قدرنا نجهز الصورة. انسخ الرابط بدالها.');
  }
};
addEventListener('hashchange', openFromHash);
openFromHash();
