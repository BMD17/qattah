// Pure logic: no DOM here, so tests can run it directly.
export const MAX_PEOPLE = 25;
export const MAX_NAME = 40;
export const CURRENCIES = {
  SAR: { label: 'ر.س', name: 'ريال سعودي', digits: 2 },
  AED: { label: 'د.إ', name: 'درهم إماراتي', digits: 2 },
  QAR: { label: 'ر.ق', name: 'ريال قطري', digits: 2 },
  KWD: { label: 'د.ك', name: 'دينار كويتي', digits: 3 },
  BHD: { label: 'د.ب', name: 'دينار بحريني', digits: 3 },
  OMR: { label: 'ر.ع', name: 'ريال عماني', digits: 3 },
};
// Weights are stored in half shares so everything stays an integer.
export const WEIGHTS = { 2: 'كاملة', 1: 'نص', 4: 'شخصين', 6: '3 أشخاص', 0: 'ضيف' };
const EXACT_LIMIT = 16;
const MAX_AMOUNT = 9999999;

export function toLatin(text) {
  return String(text)
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
}

// Returns { value } in minor units, or { error }.
export function parseAmount(raw, digits) {
  let s = toLatin(raw).replace(/[\s\u200e\u200f\u061c\u2066-\u2069٬]/g, '').replace(/٫/g, '.').replace(/،/g, ',');
  if (s === '') return { value: 0 };
  if (/^[-−]/.test(s)) return { error: 'negative' };
  if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(/^(\d*),(\d*)$/, '$1.$2');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return { error: 'number' };
  const frac = (m[2] || '').replace(/0+$/, '');
  if (frac.length > digits) return { error: 'decimals' };
  const whole = Number(m[1] || 0);
  if (whole > MAX_AMOUNT) return { error: 'large' };
  return { value: whole * 10 ** digits + Number(frac.padEnd(digits, '0')) };
}

export function formatAmount(minor, digits) {
  const base = 10 ** digits;
  const abs = Math.abs(minor);
  const whole = String(Math.floor(abs / base)).replace(/\B(?=(\d{3})+$)/g, ',');
  const rest = abs % base;
  return (minor < 0 ? '-' : '') + whole + (rest ? '.' + String(rest).padStart(digits, '0') : '');
}

// Largest remainder: shares always add up to the total exactly.
export function splitShares(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const shares = weights.map((w) => Math.floor((total * w) / sum));
  const left = total - shares.reduce((a, b) => a + b, 0);
  weights
    .map((w, i) => ({ i, r: (total * w) % sum }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .slice(0, left)
    .forEach(({ i }) => shares[i]++);
  return shares;
}

function greedy(entries) {
  const plus = entries.filter((e) => e.net > 0).map((e) => ({ ...e }));
  const minus = entries.filter((e) => e.net < 0).map((e) => ({ i: e.i, net: -e.net }));
  const out = [];
  const order = (a, b) => b.net - a.net || a.i - b.i;
  while (plus.length && minus.length) {
    plus.sort(order);
    minus.sort(order);
    // An exact pair always saves a transfer, so take it first.
    let p = plus[0], m = minus[0];
    for (const c of minus) {
      const hit = plus.find((x) => x.net === c.net);
      if (hit) { p = hit; m = c; break; }
    }
    const amount = Math.min(p.net, m.net);
    out.push({ from: m.i, to: p.i, amount });
    p.net -= amount;
    m.net -= amount;
    if (!p.net) plus.splice(plus.indexOf(p), 1);
    if (!m.net) minus.splice(minus.indexOf(m), 1);
  }
  return out;
}

// Fewest transfers = people with a balance minus the most groups that each sum to zero.
export function settle(nets) {
  const entries = nets.map((net, i) => ({ i, net })).filter((e) => e.net !== 0);
  const n = entries.length;
  if (!n) return { transfers: [], exact: true };
  if (n > EXACT_LIMIT) return { transfers: greedy(entries), exact: false };
  const size = 1 << n;
  const sum = new Float64Array(size);
  const best = new Int8Array(size);
  const prev = new Int8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sum[mask] = sum[mask & (mask - 1)] + entries[low].net;
    let top = -1;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i) && best[mask ^ (1 << i)] > top) {
        top = best[mask ^ (1 << i)];
        prev[mask] = i;
      }
    }
    best[mask] = top + (sum[mask] === 0 ? 1 : 0);
  }
  const transfers = [];
  let group = [];
  for (let mask = size - 1; mask; ) {
    const i = prev[mask];
    group.push(entries[i]);
    mask ^= 1 << i;
    if (sum[mask] === 0) {
      transfers.push(...greedy(group));
      group = [];
    }
  }
  return { transfers: transfers.sort((a, b) => a.from - b.from || b.amount - a.amount), exact: true };
}

export function compute(state) {
  const { digits } = CURRENCIES[state.cur];
  const errors = {};
  const rows = [];
  const seen = new Map();
  state.people.forEach((p, index) => {
    const amount = parseAmount(p.paid, digits);
    if (amount.error) errors[p.id] = amount.error;
    const typed = p.name.trim().replace(/\s+/g, ' ');
    if (!typed && !String(p.paid).trim()) return;
    const base = typed || `شخص ${index + 1}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    rows.push({ id: p.id, name: count > 1 ? `${base} (${count})` : base, paid: amount.value || 0, w: p.w, pay: p.pay || '' });
  });
  const total = rows.reduce((a, r) => a + r.paid, 0);
  const result = { rows, errors, total, transfers: [], exact: true, digits, status: 'ok' };
  if (Object.keys(errors).length) result.status = 'error';
  else if (!rows.length || (!total && rows.length < 2)) result.status = 'empty';
  else if (rows.length < 2) result.status = 'alone';
  else if (!total) result.status = 'zero';
  else if (!rows.some((r) => r.w > 0)) result.status = 'guests';
  if (result.status !== 'ok') return result;
  const shares = splitShares(total, rows.map((r) => r.w));
  rows.forEach((r, i) => { r.share = shares[i]; r.net = r.paid - shares[i]; });
  Object.assign(result, settle(rows.map((r) => r.net)));
  if (!result.transfers.length) result.status = 'even';
  return result;
}

export const blankPerson = (id) => ({ id, name: '', paid: '', w: 2, pay: '' });
export const blankState = () => ({ title: '', cur: 'SAR', people: [1, 2, 3].map(blankPerson) });
export const hasWork = (s) => Boolean(s.title.trim() || s.people.some((p) => p.name.trim() || String(p.paid).trim()));

// Accepts anything (a link or storage can hold junk) and returns a safe state or null.
export function cleanState(x) {
  if (!x || typeof x !== 'object' || !Array.isArray(x.people) || !Object.hasOwn(CURRENCIES, x.cur)) return null;
  const text = (v, max) => [...(typeof v === 'string' ? v : '')].slice(0, max).join('');
  const people = x.people.slice(0, MAX_PEOPLE).map((p, i) => ({
    id: i + 1,
    name: text(p?.name, MAX_NAME),
    paid: text(p?.paid, 20),
    w: Object.hasOwn(WEIGHTS, p?.w) ? Number(p.w) : 2,
    pay: text(p?.pay, 40),
  }));
  while (people.length < 2) people.push(blankPerson(people.length + 1));
  return { title: text(x.title, 50), cur: x.cur, people };
}

export function encodeState(s) {
  const people = s.people.filter((p) => p.name.trim() || String(p.paid).trim())
    .map((p) => [p.name.trim(), toLatin(p.paid).trim(), p.w, p.pay.trim()]);
  const bytes = new TextEncoder().encode(JSON.stringify([s.title.trim(), s.cur, people]));
  return '1.' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeState(code) {
  try {
    if (!code.startsWith('1.')) return null;
    const bin = atob(code.slice(2).replace(/-/g, '+').replace(/_/g, '/'));
    const [title, cur, people] = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return cleanState({ title, cur, people: people.map(([name, paid, w, pay]) => ({ name, paid, w, pay })) });
  } catch {
    return null;
  }
}

export function countLabel(n, one, two, few) {
  if (n === 1) return `${one} واحد`;
  if (n === 2) return two;
  return `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : one}`;
}

export function buildMessage(state, result, link) {
  const money = (v) => `${formatAmount(v, result.digits)} ${CURRENCIES[state.cur].label}`;
  const name = (i) => result.rows[i].name;
  const lines = [`*${state.title.trim() || 'قطّتنا'}*`, `المجموع: ${money(result.total)}`, ''];
  if (result.status === 'even') lines.push('الحساب خالص، ما لأحد شي عند أحد.');
  result.transfers.forEach((t) => lines.push(`• ${name(t.from)} يحوّل ${money(t.amount)} إلى ${name(t.to)}`));
  const receivers = result.rows.filter((r) => r.net > 0 && r.pay.trim());
  if (receivers.length) lines.push('', ...receivers.map((r) => `حساب ${r.name}: ${r.pay.trim()}`));
  if (link) lines.push('', `التفاصيل: ${link}`);
  return lines.join('\n');
}
