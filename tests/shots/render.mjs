#!/usr/bin/env node
// Renders a terminal capture (tmux capture-pane -e: text with ANSI colours) as the README's window
// screenshot: dark window, three dots, the folder as title, Menlo 14px, 100 columns.
//
//   node tests/shots/render.mjs <capture.ansi> <out.html> --title '~/webshop' [--from <re>] [--to <re>]
//        [--last-from] [--drop <re>]...
//
// --from: the first line kept is the first line matching (with --last-from: the last one).
// --skip: see below.
// --to:   the last line kept is the one before the first later line matching. Default: Claude Code's
//         input box (a rule of ─), so the reply ends where the screen did.
// Then agent-browser takes the picture: see record.mjs.
import fs from 'node:fs';

const args = process.argv.slice(2);
const [inFile, outFile] = args;   // first, then the options
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const all = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const title = opt('--title') || '';

const BASIC = ['#3a3f5c', '#ff6b80', '#7ee2a8', '#f6d58e', '#7aa2f7', '#c79bf2', '#7dd3fc', '#d8dbe8',
  '#6b7194', '#ff8a9a', '#a6f0c6', '#fbe3a9', '#9cbcff', '#dab6ff', '#a5e4ff', '#ffffff'];
const cube = (n) => {
  if (n < 16) return BASIC[n];
  if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})`; }
  const i = n - 16, f = (x) => (x ? 55 + x * 40 : 0);
  return `rgb(${f(Math.floor(i / 36))},${f(Math.floor(i / 6) % 6)},${f(i % 6)})`;
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plain = (s) => s.replace(/\x1b\[[0-9;:]*[A-Za-z]/g, '').replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '');

let lines = fs.readFileSync(inFile, 'utf8').replace(/\r/g, '').split('\n');
const find = (re, from = 0, last = false) => {
  const r = new RegExp(re);
  let hit = -1;
  for (let i = from; i < lines.length; i++) if (r.test(plain(lines[i]))) { hit = i; if (!last) break; }
  return hit;
};
const fromRe = opt('--from');
let a = 0;
if (fromRe) { a = find(fromRe, 0, args.includes('--last-from')); if (a < 0) { console.error(`render: no line matches --from ${fromRe}`); process.exit(2); } }
let b = find(opt('--to') || '^\\s*─{20,}', a + 1);
if (b < 0) b = lines.length;
lines = lines.slice(a, b);
// --skip FROM TO: the lines from FROM up to TO are folded into one "…" (a long diff, say).
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--skip') continue;
  const f = new RegExp(args[i + 1]), t = new RegExp(args[i + 2]);
  const x = lines.findIndex((l) => f.test(plain(l)));
  const y = x < 0 ? -1 : lines.findIndex((l, k) => k > x && t.test(plain(l)));
  if (x < 0 || y < 0) { console.error(`render: --skip ${args[i + 1]} … ${args[i + 2]} found nothing`); process.exit(2); }
  lines.splice(x, y - x, '\x1b[2m  …\x1b[0m', '');
}
// Claude Code's own status lines are not what the picture is about.
for (const d of ['^\\s*✻ \\S+ for \\d', 'tmux focus-events', ...all('--drop')]) lines = lines.filter((l) => !new RegExp(d).test(plain(l)));
while (lines.length && !plain(lines[lines.length - 1]).trim()) lines.pop();
// Two blank lines in a row are one.
lines = lines.filter((l, i) => plain(l).trim() || (i > 0 && plain(lines[i - 1]).trim()));

const text = lines.map(plain).join('\n');
if (/\/Users\/|\/home\/|\/private\/|\/var\/folders|\/tmp\/|sutarta-shots/.test(text)) {
  console.error('render: the capture shows a real path:\n' + text.split('\n').filter((l) => /\/Users\/|\/home\/|\/private\/|\/var\/folders|\/tmp\/|sutarta-shots/.test(l)).join('\n'));
  process.exit(3);
}

/** One line of SGR-coloured text as HTML spans. */
function html(line) {
  let left = [...plain(line).trimEnd()].length;   // trailing blanks (a prompt's grey band) are not drawn
  let st = { fg: null, bg: null, bold: false, dim: false, it: false, ul: false, inv: false };
  let out = '', buf = '';
  const flush = () => {
    if (!buf) return;
    let fg = st.fg, bg = st.bg;
    if (st.inv) { const t = fg || '#ffffff'; fg = bg || '#181d32'; bg = t; }
    const css = [fg && `color:${fg}`, bg && `background:${bg}`, st.bold && 'font-weight:700', st.dim && 'opacity:.6',
      st.it && 'font-style:italic', st.ul && 'text-decoration:underline'].filter(Boolean).join(';');
    out += css ? `<span style="${css}">${esc(buf)}</span>` : esc(buf);
    buf = '';
  };
  const re = /\x1b\[([0-9;:]*)m|\x1b\[[0-9;:]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|([^\x1b]+)/g;
  let m;
  while ((m = re.exec(line))) {
    if (m[2] !== undefined) { const t = [...m[2]].slice(0, Math.max(left, 0)).join(''); left -= [...m[2]].length; buf += t; continue; }
    if (m[1] === undefined) continue;
    flush();
    const p = (m[1] || '0').split(/[;:]/).map(Number);
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (c === 0) st = { fg: null, bg: null, bold: false, dim: false, it: false, ul: false, inv: false };
      else if (c === 1) st.bold = true; else if (c === 2) st.dim = true; else if (c === 3) st.it = true;
      else if (c === 4) st.ul = true; else if (c === 7) st.inv = true;
      else if (c === 22) { st.bold = false; st.dim = false; } else if (c === 23) st.it = false;
      else if (c === 24) st.ul = false; else if (c === 27) st.inv = false;
      else if (c >= 30 && c <= 37) st.fg = BASIC[c - 30]; else if (c >= 90 && c <= 97) st.fg = BASIC[c - 82];
      else if (c >= 40 && c <= 47) st.bg = BASIC[c - 40]; else if (c >= 100 && c <= 107) st.bg = BASIC[c - 92];
      else if (c === 39) st.fg = null; else if (c === 49) st.bg = null;
      else if (c === 38 || c === 48) {
        let col = null;
        if (p[i + 1] === 5) { col = cube(p[i + 2]); i += 2; }
        else if (p[i + 1] === 2) { col = `rgb(${p[i + 2]},${p[i + 3]},${p[i + 4]})`; i += 4; }
        if (c === 38) st.fg = col; else st.bg = col;
      }
    }
  }
  flush();
  return out;
}

const body = lines.map((l) => `<div class="l">${html(l) || ' '}</div>`).join('');
fs.writeFileSync(outFile, `<!doctype html><meta charset="utf-8">
<style>
  html, body { margin: 0; background: #fff; }
  #w { display: inline-block; margin: 0; background: #181d32; border: 1px solid #2d3557; border-radius: 12px; overflow: hidden; min-width: 886px; }
  .bar { height: 38px; background: #13172a; display: flex; align-items: center; padding-left: 17px; gap: 8px; }
  .dot { width: 12px; height: 12px; border-radius: 50%; background: #565d8a; }
  .t { margin-left: 15px; color: #8a90b8; font: 13px -apple-system, "Helvetica Neue", sans-serif; }
  pre { margin: 0; padding: 18px 22px 20px; color: #fff; font: 14px/20px Menlo, monospace; white-space: pre; }
  .l { min-height: 20px; }
</style>
<div id="w"><div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="t">${esc(title)}</span></div>
<pre>${body}</pre></div>
`);
