import icons from './icons.js'
import { score, colors, labels } from './engine.js'
import { Chess } from './chess.js'
export const $ = (s) => document.querySelector(s),
  main = $('main'),
  dlg = $('dialog')
export const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const icon = (name, size = 19) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`
export function b(action, ic, txt = '', cl = '', title = txt, disabled = false) {
  return `<button type="button" class="${cl} ${txt ? '' : 'square'}" data-do="${esc(action)}" title="${esc(title)}" aria-label="${esc(title)}" ${disabled ? 'disabled' : ''}>${ic ? icon(ic) : ''}${txt ? `<span>${txt}</span>` : ''}</button>`
}
export const get = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem('lens.' + k)) ?? d
  } catch {
    return d
  }
}
export function set(k, v) {
  try {
    localStorage.setItem('lens.' + k, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
let timer
export function toast(text) {
  const box = $('#toast')
  box.textContent = text
  box.className = 'on'
  clearTimeout(timer)
  timer = setTimeout(() => (box.className = ''), 4500)
}
export function modal(title, html) {
  dlg.innerHTML = `<div class="flex spread"><h2>${esc(title)}</h2>${b('close', 'X', '', '', 'Close')}</div>${html}<div role="alert" id="msg"></div>`
  if (!dlg.open) dlg.showModal()
}
export function error(e) {
  const message = e.message || String(e)
  if (dlg.open) $('#msg').textContent = message
  else toast(message)
}
export const gradeIcon = (t, cl = '') =>
  t == null
    ? ''
    : `<i class="mark ${cl}" style="--tone:${colors[t]}" title="${labels[t]}" aria-label="${labels[t]}">${['!!', '!', icon('Star', 13), icon('CheckCheck', 15), icon('Check', 14), '?!', '?', '??'][t]}</i>`
export const pic = (piece, cl = '') =>
  `<img class="${cl}" draggable="false" src="pieces/${piece}.svg" alt="">`
export const depths = (v, id, min = 8) =>
  `<select id="${id}" aria-label="Analysis depth">${[6, 8, 10, 12, 14, 16, 18, 20, 22, 25]
    .filter((n) => n >= min)
    .map((n) => `<option value="${n}" ${v == n ? 'selected' : ''}>Depth ${n}</option>`)
    .join('')}</select>`
export const sideName = (v) => (v === 'w' ? 'White' : 'Black')
export const clamp = (n, max) => Math.max(0, Math.min(max, n))
const names = { n: 'knight', p: 'pawn', k: 'king', q: 'queen', b: 'bishop', r: 'rook' }
export function board(fen, flip, last, opts = {}) {
  const c = new Chess(fen),
    files = 'abcdefgh',
    index = (s) => {
      let n = files.indexOf(s[0]) + 8 * (8 - Number(s[1]))
      return flip ? 63 - n : n
    }
  const tag = opts.active ? 'button' : 'div'
  let out = ''
  for (let i = 0; i < 64; i++) {
    const k = flip ? 63 - i : i,
      file = files[k % 8],
      rank = 8 - Math.floor(k / 8),
      s = file + rank,
      p = c.get(s),
      light = ((i % 8) + Math.floor(i / 8)) % 2 === 0
    const attr = opts.active
      ? `type="button" data-do="sq:${s}" aria-label="${s} ${p ? sideName(p.color) + ' ' + names[p.type] : 'empty'}"`
      : ''
    out += `<${tag} ${attr} data-square="${s}" class="tile ${light ? 'lt' : 'dk'} ${last?.from === s || last?.to === s ? 'last' : ''} ${opts.sel === s ? 'selected' : ''} ${opts.legal?.includes(s) ? (p ? 'take' : 'legal') : ''} ${(opts.highlights || []).includes(s) ? 'hl' : ''} ${p?.type === 'k' && p.color === c.turn() && c.inCheck() ? 'check' : ''}">${i % 8 === 0 ? '<small>' + rank + '</small>' : ''}${i >= 56 ? '<small class="file">' + file + '</small>' : ''}${p ? pic(p.color + p.type) : ''}${last?.to === s ? gradeIcon(opts.type, 'badge') : ''}</${tag}>`
  }
  const arrowList = [
    ...(opts.arrow ? [{ from: opts.arrow.slice(0, 2), to: opts.arrow.slice(2, 4), color: '#335ce6' }] : []),
    ...(opts.arrows || []),
    ...(opts.arrowDraft?.from && opts.arrowDraft?.to ? [opts.arrowDraft] : []),
  ].filter((a) => a?.from && a?.to)
  if (arrowList.length) {
    const xy = (n) => [(n % 8) * 100 + 50, Math.floor(n / 8) * 100 + 50]
    const one = (ar) => {
      let [x, y] = xy(index(ar.from)),
        [a, h] = xy(index(ar.to)),
        angle = Math.atan2(h - y, a - x),
        len = Math.hypot(h - y, a - x),
        col = ar.color || '#e8930c'
      if (ar.from === ar.to)
        return `<circle cx="${x}" cy="${y}" r="38" fill="none" stroke="${col}" stroke-width="7" opacity=".85"/>`
      return `<g transform="translate(${x} ${y}) rotate(${(angle * 180) / Math.PI})" fill="${col}" opacity=".8"><path d="M0 -8 H${Math.max(0, len - 52)} v-17 L${len - 9} 0 l-36 24 v-16 H0 Z"/></g>`
    }
    out += `<svg class="arrow" viewBox="0 0 800 800">${arrowList.map(one).join('')}</svg>`
  }
  return `<div class="board" aria-label="Chessboard">${out}</div>`
}
export function bar(cp) {
  let share = cp == null ? 50 : 50 + 44 * Math.tanh(cp / 420)
  return `<div class="evalbar ${cp < 0 ? 'negative' : ''}" title="White evaluation ${score(cp)}"><div style="height:${share}%"></div><span>${Math.abs(cp) === 100000 ? '#' : score(cp, 1).replace(/^[-−+]/, '')}</span></div>`
}
export function chart(evals, pos) {
  if (!evals?.length || evals.length < 2)
    return '<div class="muted chartEmpty">Run analysis to see the evaluation graph.</div>'
  const x = (i) => (i * 500) / (evals.length - 1),
    y = (i) => 48 - 44 * Math.tanh(evals[i][0] / 260)
  const pts = evals.map((_, i) => x(i) + ',' + y(i)).join(' ')
  return `<div class="graph" title="Select a position" data-do="graph"><svg viewBox="0 0 500 96" preserveAspectRatio="none"><defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#4777ee" stop-opacity=".32"/><stop offset="1" stop-color="#4777ee" stop-opacity=".06"/></linearGradient></defs><path d="M0 48H500" stroke="var(--line)" stroke-dasharray="5 4"/><polygon points="0,96 ${pts} 500,96" fill="url(#area)"/><polyline points="${pts}" stroke="var(--blue)" stroke-width="2.1" vector-effect="non-scaling-stroke" fill="none" stroke-linejoin="round"/><path d="M${x(pos)} 0v96" stroke="var(--blue)" stroke-width="1.8"/></svg><i style="left:${x(pos) / 5}%;top:${y(pos) / 0.96}%"></i></div>`
}
