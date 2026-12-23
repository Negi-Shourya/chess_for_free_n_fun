import { Chess } from './chess.js'
import { $, main, b, board, get, set, icon, esc, toast, pic, sideName, error, dlg } from './ui.js'
import { getPuzzles, markSolved, userEmail, solvedIds } from './cloud.js'
import { pickPromotion } from './review.js'
import { playMoveSound, playIllegalSound } from './coach.js'
const stages = [
  [0, 1000, 500, 5],
  [1000, 1500, 250, 10],
  [1500, 2000, 250, 8],
  [2000, 2500, 250, 8],
  [2500, 10000, 250, 4],
]
const tier = (i) => (i === 4 ? '2500+' : stages[i][0] + '–' + stages[i][1])
let stage = get('stage', 0),
  pack = get('pack', 0),
  mix = get('mix', false),
  all = [],
  list = [],
  index = 0,
  c,
  last,
  ply,
  side,
  sel = '',
  arrow = '',
  mode = '',
  notice = '',
  line = [],
  san = [],
  solved,
  token = 0,
  lock = false,
  soln = [],
  again = null,
  flipped = false
const key = () => (userEmail() ? 'cloudSolved.' + userEmail() : 'solved')
function here() {
  return location.hash === '#puzzles'
}
export async function renderPuzzles() {
  const id = ++token,
    [min, max, size, num] = stages[stage]
  main.innerHTML = '<div class="loading">Setting up the board…</div>'
  solved = new Set(get(key(), []))
  if (userEmail())
    try {
      for (const x of await solvedIds()) solved.add(x)
    } catch (e) {
      error(e)
    }
  const data = await getPuzzles(min, max, 0, size * num)
  if (!here() || id !== token) return
  if (!data.length) throw Error('No puzzles found for this rating.')
  all = data
  if (pack >= num) pack = 0
  list = mix ? data.slice() : data.slice(pack * size, (pack + 1) * size)
  if (mix)
    for (let i = list.length - 1; i > 0; i--) {
      let j = Math.floor(Math.random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
  let n = list.findIndex((a) => !solved.has(a[0]))
  start(Math.max(n, 0))
}
function start(n) {
  clearTimeout(again)
  index = n
  const [, fen, moves] = list[n]
  c = new Chess(fen)
  line = moves.split(' ')
  last = c.move(line[0])
  side = c.turn()
  let preview = new Chess(c.fen())
  soln = line.slice(1).map((m) => preview.move(m).san)
  ply = 1
  sel = arrow = notice = mode = ''
  san = []
  lock = false
  flipped = side === 'b'
  paint()
}
function paint() {
  if (!here()) return
  const [id, fen, moves, rating, themes] = list[index],
    done = list.filter((p) => solved.has(p[0])).length,
    finished = mode === 'done' || mode === 'show'
  const player = sideName(side),
    topic = themes
      .split(' ')
      .filter((s) => !['short', 'long', 'advantage', 'crushing', 'master', 'oneMove', 'veryLong'].includes(s))
      .map((s) => s.replace(/[A-Z]/g, (x) => ' ' + x.toLowerCase()))
      .slice(0, 4)
  main.innerHTML = `<div class="desk training"><section class="table"><div class="flex spread trainhead"><h2>Puzzle ${index + 1} <span class="muted">/ ${list.length.toLocaleString()}</span></h2>${b('flip', 'ArrowDownUp', '', '', 'Flip board')}</div>
 ${board(c.fen(), flipped, last, { active: !lock && !finished, sel, arrow, legal: sel ? c.moves({ square: sel, verbose: true }).map((m) => m.to) : [] })}
 <div class="trainfoot flex spread"><span class="flex">${pic(side + 'k')}${finished ? player + ' played' : player + ' to move'}</span><span class="muted">Puzzle rating ${rating}</span></div></section>
 <aside class="panel practice"><div class="flex spread"><h1>Puzzle practice</h1>${icon('Puzzle', 24)}</div>
 <p>10,000 rated tactics from Lichess games</p>
 <div class="flex"><label>Rating range<select id="stage">${stages.map((s, i) => `<option value="${i}" ${stage === i ? 'selected' : ''}>${tier(i)}</option>`).join('')}</select></label>
 <label>Practice set<select id="pack">${Array.from({ length: stages[stage][3] }, (_, i) => `<option value="${i}" ${!mix && pack === i ? 'selected' : ''}>Set ${i + 1} · ${stages[stage][2]}</option>`).join('')}<option value="mix" ${mix ? 'selected' : ''}>Endless shuffle</option></select></label></div>
 <div class="spread flex progressline"><b>${done} solved</b><span>${Math.floor((done / list.length) * 100)}%</span></div><progress value="${done}" max="${list.length}"></progress>
 <div class="challenge ${mode}"><h2>${mode === 'done' ? 'Puzzle solved' : mode === 'show' ? 'Solution' : mode === 'wrong' ? 'Try again' : mode === 'hint' ? 'Hint' : ply > 1 ? 'Keep going' : 'Find the best move'}</h2>
 <p>${esc(notice || 'Select a piece, then its destination. Find the full continuation.')}</p>
 ${finished ? `<b>${esc(soln.join('  '))}</b><p class="topics">${esc(topic.join(' · '))}</p>` : `<b>${esc(san.join('  '))}</b>`}</div>
 <div class="flex puzactions">${finished ? b('retry', 'RotateCcw', 'Replay', 'outline') : b('hint', 'Lightbulb', 'Hint', 'outline', 'Hint', lock) + b('solve', 'Eye', 'Solution', 'outline', 'Show solution', lock)}</div>
 ${b('next', '', 'Next puzzle', 'primary full')}
 <div class="flex spread quiet"><a target="_blank" rel="noreferrer" href="https://lichess.org/training/${esc(id)}">Lichess #${esc(id)} ${icon('ExternalLink', 14)}</a>${b('shuffle', 'Shuffle', 'Shuffle', '')}</div>
 </aside></div>`
}
function square(s) {
  if (lock || mode === 'done' || mode === 'show') return
  const legal = sel && c.moves({ square: sel, verbose: true }).find((m) => m.to === s)
  if (legal?.promotion) return pickPromotion(sel, s)
  if (legal) return attempt(legal.lan)
  sel = sel !== s && c.get(s)?.color === side ? s : ''
  paint()
}
function attempt(uci) {
  const m = c.move(uci)
  sel = arrow = ''
  if (uci !== line[ply] && !c.isCheckmate()) {
    playIllegalSound()
    c.undo()
    mode = 'wrong'
    notice = m.san + ' isn’t the solution. Look for a stronger continuation.'
    paint()
    return
  }
  playMoveSound(m)
  last = m
  san.push(m.san)
  ply++
  if (ply >= line.length || c.isCheckmate()) {
    mode = 'done'
    notice = 'You found the full continuation.'
    soln = san.slice()
    let id = list[index][0]
    solved.add(id)
    set(key(), Array.from(solved))
    if (userEmail()) markSolved(id).catch(error)
    if (list.every((x) => solved.has(x[0])))
      notice = 'Set complete! Choose another set or try endless shuffle.'
    paint()
    return
  }
  lock = true
  mode = ''
  notice = 'Correct. Opponent to move.'
  paint()
  again = setTimeout(() => {
    last = c.move(line[ply++])
    playMoveSound(last)
    san.push(last.san)
    notice = 'Correct. Find the next move.'
    lock = false
    paint()
  }, 450)
}
export async function puzzleAction(action) {
  let [cmd, val] = action.split(':')
  if (cmd === 'sq') return square(val)
  if (cmd === 'promote') {
    dlg.close()
    attempt(val)
    return
  }
  if (cmd === 'hint') {
    sel = line[ply].slice(0, 2)
    if (mode === 'hint') arrow = line[ply]
    mode = 'hint'
    notice = arrow ? 'Follow the arrow.' : 'Try the piece on ' + sel + '. Choose Hint again for the move.'
  }
  if (cmd === 'flip') flipped = !flipped
  if (cmd === 'solve') {
    mode = 'show'
    notice = 'The arrow shows the next move. Replay to practice the full line.'
    sel = ''
    arrow = line[ply]
  }
  if (cmd === 'retry') return start(index)
  if (cmd === 'next') {
    if (mix && index === list.length - 1) return renderPuzzles()
    return start((index + 1) % list.length)
  }
  if (cmd === 'shuffle') return changePuzzle('pack', 'mix')
  paint()
}
export function changePuzzle(id, v) {
  clearTimeout(again)
  if (id === 'stage') {
    stage = Number(v)
    pack = 0
    mix = false
  } else {
    mix = v === 'mix'
    pack = mix ? 0 : Number(v)
  }
  set('stage', stage)
  set('pack', pack)
  set('mix', mix)
  return renderPuzzles()
}
