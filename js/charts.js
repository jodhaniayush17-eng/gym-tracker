/* Tiny dependency-free SVG charts. */

const CHARTS = (() => {
  const W = 640, H = 240, P = { l: 44, r: 14, t: 14, b: 30 };

  function fmtDate(s) {
    const [, m, d] = s.split('-');
    return `${+d}/${+m}`;
  }

  function niceRange(min, max) {
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.1;
    return [Math.max(0, min - pad), max + pad];
  }

  /* series: [{name, cls, points:[{x:'YYYY-MM-DD', y:number}]}] */
  function line(series, { unit = '' } = {}) {
    const all = series.flatMap((s) => s.points);
    if (!all.length) return '<div class="empty">No data yet.</div>';
    const xs = [...new Set(all.map((p) => p.x))].sort();
    const t0 = Date.parse(xs[0]), t1 = Date.parse(xs[xs.length - 1]);
    const [y0, y1] = niceRange(Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)));
    const sx = (x) => (t1 === t0 ? (P.l + W - P.r) / 2 : P.l + ((Date.parse(x) - t0) / (t1 - t0)) * (W - P.l - P.r));
    const sy = (y) => H - P.b - ((y - y0) / (y1 - y0)) * (H - P.t - P.b);

    let grid = '';
    for (let i = 0; i <= 4; i++) {
      const v = y0 + ((y1 - y0) * i) / 4;
      const y = sy(v);
      grid += `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}"/>
        <text class="axis" x="${P.l - 6}" y="${y + 4}" text-anchor="end">${Math.round(v * 10) / 10}</text>`;
    }
    const ticks = xs.length <= 6 ? xs : [0, 1, 2, 3, 4].map((i) => xs[Math.round((i * (xs.length - 1)) / 4)]);
    const xt = [...new Set(ticks)]
      .map((x) => `<text class="axis" x="${sx(x)}" y="${H - 8}" text-anchor="middle">${fmtDate(x)}</text>`)
      .join('');

    const lines = series.map((s) => {
      const pts = [...s.points].sort((a, b) => (a.x < b.x ? -1 : 1));
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
      const dots = pts
        .map((p) => `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="3.5"><title>${fmtDate(p.x)}: ${p.y}${unit}</title></circle>`)
        .join('');
      return `<g class="series ${s.cls || ''}"><path d="${d}"/>${dots}</g>`;
    }).join('');

    const legend = series.length > 1
      ? `<div class="legend">${series.map((s) => `<span class="key ${s.cls || ''}"><i></i>${s.name}</span>`).join('')}</div>`
      : '';
    return `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${grid}${xt}${lines}</svg>`;
  }

  /* bars: [{x:'YYYY-MM-DD', y:number}] for consecutive days */
  function bars(points, { unit = '' } = {}) {
    if (!points.length || points.every((p) => !p.y)) return '<div class="empty">No data in this period.</div>';
    const max = Math.max(...points.map((p) => p.y)) || 1;
    const bw = (W - P.l - P.r) / points.length;
    const sy = (y) => H - P.b - (y / max) * (H - P.t - P.b);
    let out = '';
    points.forEach((p, i) => {
      const x = P.l + i * bw;
      const y = sy(p.y);
      out += `<rect class="bar" x="${x + bw * 0.15}" y="${y}" width="${bw * 0.7}" height="${H - P.b - y}" rx="3"><title>${fmtDate(p.x)}: ${p.y}${unit}</title></rect>`;
      if (points.length <= 14 || i % Math.ceil(points.length / 7) === 0) {
        out += `<text class="axis" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${fmtDate(p.x)}</text>`;
      }
    });
    const grid = [0, 0.5, 1].map((f) => {
      const v = max * f, y = sy(v);
      return `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}"/><text class="axis" x="${P.l - 6}" y="${y + 4}" text-anchor="end">${Math.round(v)}</text>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}">${grid}${out}</svg>`;
  }

  return { line, bars };
})();
