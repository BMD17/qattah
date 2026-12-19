import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../site/core.js';

const mk = (rows, cur = 'SAR') => ({ title: '', cur, people: rows.map(([name, paid, w = 2, pay = ''], i) => ({ id: i + 1, name, paid: String(paid), w, pay })) });
const run = (rows, cur) => { const r = c.compute(mk(rows, cur)); return { ...r, t: r.transfers.map((t) => [r.rows[t.from].name, r.rows[t.to].name, t.amount]) }; };

test('plan example 1: one payer', () => {
  assert.deepEqual(run([['سعد', 300], ['فهد', ''], ['نواف', 0]]).t, [['فهد', 'سعد', 10000], ['نواف', 'سعد', 10000]]);
});
test('plan example 2: several payers', () => {
  const r = run([['خالد', 500], ['ماجد', 220], ['تركي', 80], ['بندر', 0]]);
  assert.equal(r.t.length, 3);
  assert.deepEqual(r.rows.map((x) => x.net), [30000, 2000, -12000, -20000]);
});
test('plan example 3: odd halala', () => {
  const r = run([['أمل', 100], ['سارة', 0], ['نورة', 0]]);
  assert.deepEqual(r.rows.map((x) => x.share), [3334, 3333, 3333]);
  assert.deepEqual(r.t.map((x) => x[2]), [3333, 3333]);
});
test('plan example 4: weights', () => {
  const r = run([['عبدالله', 450, 4], ['راشد', 0, 2], ['عمر', 0, 1]]);
  assert.deepEqual(r.rows.map((x) => x.share), [25714, 12857, 6429]);
});
test('amount parsing', () => {
  const v = (s, d = 2) => c.parseAmount(s, d);
  assert.equal(v('١٢٠٫٥').value, 12050);
  assert.equal(v('١٬٢٥٠').value, 125000);
  assert.equal(v('1,250.75').value, 125075);
  assert.equal(v('12,5').value, 1250);
  assert.equal(v('۳۵').value, 3500);
  assert.equal(v('.5').value, 50);
  assert.equal(v('1.234', 3).value, 1234);
  assert.equal(v('19.99').value, 1999);
  assert.equal(v('').value, 0);
  assert.equal(v('1.234').error, 'decimals');
  assert.equal(v('-5').error, 'negative');
  assert.equal(v('99999999').error, 'large');
  for (const s of ['abc', '.', '1.2.3', '1e5', '12,34,5']) assert.equal(v(s).error, 'number', s);
});
test('formatting', () => {
  assert.equal(c.formatAmount(125075, 2), '1,250.75');
  assert.equal(c.formatAmount(120000000, 2), '1,200,000');
  assert.equal(c.formatAmount(1005, 3), '1.005');
  assert.equal(c.formatAmount(5, 2), '0.05');
});
test('statuses', () => {
  assert.equal(c.compute(c.blankState()).status, 'empty');
  assert.equal(run([['أ', 5]]).status, 'alone');
  assert.equal(run([['أ', 0], ['ب', 0]]).status, 'zero');
  assert.equal(run([['أ', 5, 0], ['ب', 0, 0]]).status, 'guests');
  assert.equal(run([['أ', 50], ['ب', 50]]).status, 'even');
  assert.equal(run([['أ', 'x'], ['ب', 50]]).status, 'error');
});
test('a guest who paid gets everything back', () => {
  assert.deepEqual(run([['ضيف', 90, 0], ['أ', 0], ['ب', 0]]).t, [['أ', 'ضيف', 4500], ['ب', 'ضيف', 4500]]);
});
test('blank rows ignored, missing and repeated names labelled', () => {
  assert.deepEqual(run([['محمد', 10], ['', ''], ['', 5], ['محمد', 0]]).rows.map((r) => r.name), ['محمد', 'شخص 3', 'محمد (2)']);
});
test('beats the greedy method', () => {
  // {-6,+3,+3... } style case: two groups that each cancel out.
  const { transfers } = c.settle([6, 5, -4, -4, -3]);
  assert.equal(transfers.length, 4);
  assert.equal(c.settle([7, 5, 4, -6, -6, -4]).transfers.length, 4);
  assert.equal(c.settle([5, 5, 9, -10, -6, -3]).transfers.length, 4);
});

function bruteMin(nets) {
  const a = nets.filter(Boolean);
  const go = (i) => {
    while (i < a.length && !a[i]) i++;
    if (i >= a.length) return 0;
    let best = Infinity;
    for (let j = i + 1; j < a.length; j++) if (a[i] * a[j] < 0) {
      a[j] += a[i]; best = Math.min(best, 1 + go(i + 1)); a[j] -= a[i];
    }
    return best;
  };
  return go(0);
}
let seed = 7;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;

test('random: money conserved, everyone settled, count is minimal', () => {
  for (let k = 0; k < 1500; k++) {
    const n = 2 + rnd(6);
    const nets = Array.from({ length: n - 1 }, () => rnd(13) - 6);
    nets.push(-nets.reduce((a, b) => a + b, 0));
    const { transfers } = c.settle(nets);
    const left = [...nets];
    for (const t of transfers) { assert.ok(t.amount > 0); left[t.from] += t.amount; left[t.to] -= t.amount; }
    assert.ok(left.every((x) => x === 0));
    assert.equal(transfers.length, bruteMin(nets), JSON.stringify(nets));
  }
});
test('random: shares add up for any size up to 25', () => {
  for (let k = 0; k < 300; k++) {
    const rows = Array.from({ length: 2 + rnd(24) }, (_, i) => [`ش${i}`, (rnd(999999) / 100).toFixed(2), [0, 1, 2, 4, 6][rnd(5)]]);
    rows[0][2] = 2;
    const r = run(rows);
    assert.equal(r.rows.reduce((a, x) => a + x.share, 0), r.total);
    const left = r.rows.map((x) => x.net);
    for (const t of r.transfers) { left[t.from] += t.amount; left[t.to] -= t.amount; }
    assert.ok(left.every((x) => x === 0));
  }
});
test('16 people stays fast', () => {
  const nets = Array.from({ length: 15 }, (_, i) => (i % 2 ? -1 : 1) * (1000 + i * 37));
  nets.push(-nets.reduce((a, b) => a + b, 0));
  const t0 = performance.now(); c.settle(nets);
  assert.ok(performance.now() - t0 < 400);
});
test('link round trip and junk', () => {
  const s = mk([['نورة 🏕️', '١٢٠٫٥', 4, 'SA00'], ['فهد', '', 0]], 'KWD'); s.title = 'كشتة';
  const back = c.decodeState(c.encodeState(s));
  assert.equal(back.title, 'كشتة'); assert.equal(back.cur, 'KWD');
  assert.deepEqual(back.people.map((p) => [p.name, p.w, p.pay]), [['نورة 🏕️', 4, 'SA00'], ['فهد', 0, '']]);
  assert.equal(c.compute(back).total, 120500);
  for (const bad of ['', '1.', '1.%%%', '2.abc', '1.' + btoa('[1,2,3]'), '1.' + btoa('["","__proto__",[]]')]) assert.equal(c.decodeState(bad), null);
});
test('message', () => {
  const s = mk([['سعد', 300, 2, '0500000000'], ['فهد', 0]]); s.title = 'طلعة';
  const m = c.buildMessage(s, c.compute(s), 'L');
  assert.ok(m.includes('فهد يحوّل 150 ر.س إلى سعد') && m.includes('حساب سعد: 0500000000') && m.endsWith('التفاصيل: L'));
});
