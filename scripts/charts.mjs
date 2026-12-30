// Draws the charts in assets/ from public GitHub data. Run: node scripts/charts.mjs
import fs from 'node:fs';
const USER = 'TanvirCou';
const headers = { 'User-Agent': 'profile-charts', ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }) };
const get = async (url, h = headers) => {
  const r = await fetch(url, { headers: h });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return r;
};

// Contributions: the same calendar visitors see on the profile, private counts included.
const page = await (await get(`https://github.com/users/${USER}/contributions`, { 'User-Agent': 'profile-charts' })).text();
const count = {};
for (const [, id, t] of page.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)</g)) count[id] = parseInt(t) || 0;
const days = [...page.matchAll(/<td[^>]*>/g)].map(([td]) => ({ date: td.match(/data-date="([^"]+)"/)?.[1], id: td.match(/\sid="([^"]+)"/)?.[1] }))
  .filter(d => d.date).map(d => ({ date: d.date, n: count[d.id] ?? 0 })).sort((a, b) => a.date.localeCompare(b.date));
if (days.length < 300) throw new Error('Could not read the contribution calendar');
const total = days.reduce((s, d) => s + d.n, 0), active = days.filter(d => d.n).length;
let longest = 0, run = 0;
for (const d of days) longest = Math.max(longest, (run = d.n ? run + 1 : 0));
let current = 0;
for (let i = days.length - 1 - (days.at(-1).n ? 0 : 1); i >= 0 && days[i].n; i--) current++; // today may still be empty
const byMonth = {};
for (const d of days) byMonth[d.date.slice(0, 7)] = (byMonth[d.date.slice(0, 7)] ?? 0) + d.n;
const months = Object.entries(byMonth).slice(-12).map(([k, n]) => ({ label: new Date(k + '-15').toLocaleString('en', { month: 'short' }), full: new Date(k + '-15').toLocaleString('en', { month: 'long' }), n }));
const recent = days.slice(-30);

// Languages: code size in own public repositories pushed to in the last year.
const repos = await (await get(`https://api.github.com/users/${USER}/repos?per_page=100&sort=pushed`)).json();
const since = Date.now() - 365 * 864e5, bytes = {};
for (const r of repos.filter(r => !r.fork && new Date(r.pushed_at) > since))
  for (const [l, b] of Object.entries(await (await get(r.languages_url)).json())) bytes[l] = (bytes[l] ?? 0) + b;
const all = Object.values(bytes).reduce((a, b) => a + b, 0);
const top = Object.entries(bytes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, b]) => ({ name, p: b / all * 100 }));
const rest = 100 - top.reduce((s, l) => s + l.p, 0);
if (rest >= 0.1) top.push({ name: 'Other', p: rest });

const LANG = { TypeScript: '#3178c6', JavaScript: '#e3c72f', Go: '#00add8', Python: '#3572a5', CSS: '#663399', HTML: '#e34c26', PLpgSQL: '#336790', Shell: '#89e051', PowerShell: '#012456', SCSS: '#c6538c', Dockerfile: '#384d54' };
const THEMES = {
  light: { ink: '#1f2328', dim: '#59636e', line: '#d1d9e0', bar: '#40c463', peak: '#216e39', other: '#afb8c1' },
  dark: { ink: '#f0f6fc', dim: '#9198a1', line: '#3d444d', bar: '#26a641', peak: '#39d353', other: '#656c76' },
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = (w, h, title, c, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"><title>${esc(title)}</title><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="6" fill="none" stroke="${c.line}"/>${body}</svg>\n`;
const text = (x, y, s, size, fill, o = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${o}>${esc(s)}</text>`;
const mid = 'text-anchor="middle"', end = 'text-anchor="end"', bold = 'font-weight="600"', f1 = n => n.toFixed(1);
const heading = (s, c) => text(24, 38, s, 18, c.ink, bold);
const curve = p => p.map(([x, y], i) => { if (!i) return `M${f1(x)} ${f1(y)}`; const [a, b] = p[i - 1], m = f1((a + x) / 2); return `C${m} ${f1(b)} ${m} ${f1(y)} ${f1(x)} ${f1(y)}`; }).join('');
// Smooth area chart with light grid lines and a readable scale.
const area = (values, labels, box, c, dots) => {
  const { x, y, w, h } = box, step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(s => Math.max(...values, 1) / s <= 4) ?? 1000;
  const max = Math.ceil(Math.max(...values, 1) / step) * step, p = values.map((v, i) => [x + i * w / (values.length - 1), y + h - v / max * h]);
  let o = '';
  for (let v = 0; v <= max; v += step) { const gy = f1(y + h - v / max * h); o += `<path d="M${x} ${gy}H${x + w}" stroke="${c.line}"${v ? ' stroke-dasharray="2 4"' : ''}/>` + text(x - 10, +gy + 5, v, 14, c.dim, end); }
  o += `<path d="${curve(p)}L${x + w} ${y + h}L${x} ${y + h}Z" fill="${c.bar}" fill-opacity=".22"/><path d="${curve(p)}" fill="none" stroke="${c.bar}" stroke-width="2.5"/>`;
  if (dots) o += p.map(([px, py]) => `<circle cx="${f1(px)}" cy="${f1(py)}" r="3.5" fill="${c.peak}"/>`).join('');
  return o + labels.map((l, i) => l ? text(f1(p[i][0]), y + h + 24, l, 14, c.dim, mid) : '').join('');
};
const fmt = d => new Date(d.date + 'T12:00Z').toLocaleString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const best = months.reduce((a, b) => (b.n > a.n ? b : a));

for (const [theme, c] of Object.entries(THEMES)) {
  const save = (name, ...a) => fs.writeFileSync(`assets/${name}-${theme}.svg`, svg(...a));

  save('contributions', 846, 240, `${total} contributions in the last year`, c, heading('Contributions', c)
    + text(24, 100, total, 44, c.ink, bold) + text(24, 126, 'in the last year', 16, c.dim)
    + text(24, 172, `${Math.round(total / 12)} a month on average`, 16, c.ink) + text(24, 200, `Busiest month: ${best.full}`, 16, c.ink)
    + area(months.map(m => m.n), months.map(m => m.label), { x: 310, y: 34, w: 498, h: 158 }, c));

  // Donut of languages
  const R = 52, C = 2 * Math.PI * R, col = l => LANG[l] ?? c.other; let off = 0;
  save('languages', 418, 226, 'Languages in public repositories', c, heading('Languages', c) + text(24, 60, 'Public code from the last year', 14, c.dim)
    + top.map(l => { const d = l.p / 100 * C, o = `<circle cx="322" cy="126" r="${R}" fill="none" stroke="${col(l.name)}" stroke-width="24" stroke-dasharray="${d.toFixed(2)} ${(C - d).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 322 126)"/>`; off += d; return o; }).join('')
    + top.map((l, i) => `<circle cx="30" cy="${88 + i * 23}" r="6" fill="${col(l.name)}"/>` + text(46, 93 + i * 23, l.name, 15, c.ink) + text(212, 93 + i * 23, `${l.p.toFixed(1)}%`, 15, c.dim, end)).join(''));

  save('streak', 418, 226, `Longest streak ${longest} days`, c, heading('Consistency', c) + text(24, 60, 'Days with contributions, last year', 14, c.dim)
    + `<circle cx="209" cy="128" r="42" fill="none" stroke="${c.bar}" stroke-width="6"/>` + text(209, 139, current, 30, c.ink, `${mid} ${bold}`) + text(209, 200, 'Current streak', 15, c.ink, mid)
    + text(76, 139, active, 30, c.ink, `${mid} ${bold}`) + text(76, 200, 'Active days', 15, c.ink, mid)
    + text(342, 139, longest, 30, c.ink, `${mid} ${bold}`) + text(342, 200, 'Longest streak', 15, c.ink, mid));

  save('recent', 846, 236, 'Contributions in the last 30 days', c, heading('Last 30 days', c) + text(822, 38, `${recent.reduce((s, d) => s + d.n, 0)} contributions`, 16, c.dim, end)
    + area(recent.map(d => d.n), recent.map((d, i) => ((29 - i) % 7 === 1 || i === 0) ? fmt(d) : ''), { x: 60, y: 64, w: 736, h: 126 }, c, true));
}
console.log({ total, active, current, longest, best, top });
