// Draws the pink voucher as a PNG, entirely in the browser.
import { formatAmount, CURRENCIES } from './core.js';

export async function drawCard(state, result) {
  const W = 1080, M = 72;
  await Promise.all(['80px Lalezar', '500 34px Readex', '600 40px Readex'].map((f) => document.fonts.load(f, 'قطة 12')));
  const receivers = result.rows.filter((r) => r.net > 0 && r.pay.trim());
  const rowH = 124;
  const H = 400 + Math.max(result.transfers.length, 1.6) * rowH + (receivers.length ? 50 + receivers.length * 62 : 0) + 60;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d');
  const cur = CURRENCIES[state.cur].label;
  const ink = '#1e2672';
  const fit = (text, max) => {
    if (x.measureText(text).width <= max) return text;
    const chars = [...text];
    while (chars.length && x.measureText(chars.join('') + '…').width > max) chars.pop();
    return chars.join('') + '…';
  };
  const iso = (t) => `\u2068${t}\u2069`;
  const put = (text, px, py, font, color, align = 'right', max = W) => {
    x.font = font;
    x.fillStyle = color;
    x.textAlign = align;
    x.fillText(fit(text, max), px, py);
  };
  const dots = (y) => {
    x.strokeStyle = '#b5617d';
    x.lineWidth = 4;
    x.lineCap = 'round';
    x.setLineDash([0, 12]);
    x.beginPath();
    x.moveTo(M, y);
    x.lineTo(W - M, y);
    x.stroke();
    x.setLineDash([]);
  };

  x.direction = 'rtl';
  x.fillStyle = '#2a3390';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#f8c6d4';
  x.fillRect(28, 28, W - 56, H - 56);
  x.fillStyle = '#2a3390';
  for (let i = 60; i < W - 40; i += 40) {
    x.beginPath();
    x.arc(i, 60, 8, 0, 7);
    x.fill();
  }
  put(state.title.trim() || 'قطّتنا', W - M, 186, '84px Lalezar', ink, 'right', W - 2 * M);
  x.fillRect(M, 226, W - 2 * M, 5);
  put(`المجموع ${iso(formatAmount(result.total, result.digits))} ${cur}`, W - M, 290, '500 36px Readex', ink);
  x.fillRect(M, 320, W - 2 * M, 5);

  let y = 325;
  if (!result.transfers.length) {
    put('الحساب خالص، ما لأحد شي عند أحد', W / 2, y + 120, '60px Lalezar', '#b91029', 'center', W - 2 * M);
    y += 1.6 * rowH;
  }
  for (const t of result.transfers) {
    const money = formatAmount(t.amount, result.digits);
    x.font = '500 34px Readex';
    const unit = x.measureText(cur).width + 14;
    put(cur, M, y + 82, '500 34px Readex', ink, 'left');
    x.font = '66px Lalezar';
    const room = W - 2 * M - x.measureText(money).width - unit - 36;
    put(money, M + unit, y + 84, '66px Lalezar', ink, 'left');
    put(result.rows[t.from].name, W - M, y + 54, '600 40px Readex', ink, 'right', room);
    put(`يحوّل إلى ${result.rows[t.to].name}`, W - M, y + 102, '500 34px Readex', ink, 'right', room);
    y += rowH;
    dots(y);
  }
  if (receivers.length) {
    y += 22;
    for (const r of receivers) {
      y += 62;
      x.font = '500 32px Readex';
      put(`حساب ${iso(fit(r.name, 220))}: ${iso(r.pay.trim())}`, W - M, y, '500 32px Readex', ink, 'right', W - 2 * M);
    }
  }
  put('قطّة', W - M, H - 62, '48px Lalezar', '#b91029');
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
}
