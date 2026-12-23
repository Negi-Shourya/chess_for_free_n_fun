import { $, b, esc, main, toast, modal, dlg, error } from './ui.js'
import { get, set, gradeIcon, pic, board, icon, bar, chart, depths, sideName, clamp } from './ui.js'
import { Engine, replay, grade, analyse, pv, score, labels } from './engine.js'
import { Chess } from './chess.js'
import * as cloud from './cloud.js'
import { openingFor, localBookMoves, localBookGames, explain, speak, stopVoice, voiceEnabled, setVoiceEnabled, voiceSupported, listen, listenSupported, speechText, playMoveSound, playIllegalSound, soundEnabled, setSoundEnabled, coachVoicePref, setCoachVoice } from './coach.js'

let g,
  record,
  stats,
  book = {},
  feature,
  pos = 0,
  flip = false,
  tab = 'Moves',
  play,
  analysis,
  single,
  variant = null,
  live = [],
  vHistory = [],
  sel = '',
  busy = false,
  depth = get('depth', 12),
  percent = 0,
  showArrow = true,
  arrows = [],
  highlights = [],
  arrowDraft = null,
  tool = 'move',
  hoverArrow = null,
  bookData = null,
  bookKey = '',
  bookLoading = false,
  localGames = null
const vals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const here = () => !!$('#review')
export function current() {
  return g
}
export async function initReview() {
  feature = await (await fetch('feature.json')).json()
  load(feature, 47, false)
  document.addEventListener('arrow-start', (e) => {
    if (!here()) return
    arrowDraft = { from: e.detail.square, to: e.detail.square, color: '#e8930c' }
    update()
  })
  document.addEventListener('arrow-hover', (e) => {
    if (!here() || !arrowDraft) return
    if (arrowDraft.to !== e.detail.square) {
      arrowDraft = { ...arrowDraft, to: e.detail.square }
      update()
    }
  })
  document.addEventListener('arrow-end', (e) => {
    if (!here()) return
    const from = arrowDraft?.from || e.detail.square,
      to = e.detail.square
    if (from && to) toggleArrow(from, to)
    arrowDraft = null
    update()
  })
  fetch('openings.json')
    .then((r) => r.json())
    .then((o) => {
      book = o
      if (here()) update()
    })
    .catch(() => {})
}
function toggleArrow(from, to) {
  const i = arrows.findIndex((a) => a.from === from && a.to === to)
  if (i >= 0) arrows.splice(i, 1)
  else arrows.push({ from, to, color: '#e8930c' })
}
// SAN sequence actually on screen: main line up to `pos`, plus any moves
// explored in a variation. (Previously the opening used the whole game.)
function currentSeq() {
  return record.moves.slice(0, pos).map((m) => m.san).concat(vHistory)
}
function opening() {
  const hit = openingFor(currentSeq(), book)
  if (hit) return [hit.eco, hit.name]
  return [g.eco || '', g.fen ? 'Custom position' : 'Standard game']
}
function narrate(text) {
  if (voiceEnabled() && text) speak(text)
}
function cleanup() {
  stopPlay()
  stopLine()
  variant = null
  vHistory = []
  sel = ''
  arrows = []
  highlights = []
  arrowDraft = null
  hoverArrow = null
}
export function leaveReview() {
  cleanup()
}
function load(game, n, go = true) {
  const rec = replay(game)
  cleanup()
  if (analysis) {
    analysis.close()
    analysis = null
  }
  g = game
  record = rec
  stats = grade(rec, g)
  pos = clamp(n, rec.moves.length)
  flip = false
  tab = g.moves ? 'Moves' : 'Engine'
  if (go) {
    if (location.hash !== '#analysis') location.hash = 'analysis'
    renderReview()
    if (!g.evals && g.moves) runGame()
  }
}
export function reviewGame(game) {
  if (
    !game.depth &&
    game.moves === feature.moves &&
    game.white === feature.white &&
    game.black === feature.black
  )
    return load(feature, 47)
  load(game, game.moves ? 1 : 0)
}
function rowColor(t) {
  return t === 'w' ? 'white' : 'black'
}
function player(side) {
  const key = rowColor(side),
    name = g[key],
    rating = g[side + 'r'],
    result = g.result === '1/2-1/2' ? '½' : g.result && g.result !== '*' ? g.result[side === 'w' ? 0 : 2] : ''
  const taken = record.moves
    .slice(0, pos)
    .filter((m) => m.captured)
    .sort((a, b) => vals[a.captured] - vals[b.captured])
  const advantage = taken.reduce((s, m) => s + (m.color === side ? 1 : -1) * vals[m.captured], 0)
  const caps = taken
    .filter((m) => m.color === side)
    .map((m) => pic((side === 'w' ? 'b' : 'w') + m.captured))
    .join('')
  return `<div class="player"><span class="avatar ${side}">${pic(side + 'k')}</span><div class="playertext"><div class="person">${g.id === 'immortal' ? '<span class="gm">GM</span>' : ''}<strong>${esc(name)}</strong>${rating ? '<span class="rating">' + esc(rating) + '</span>' : ''}</div><div class="caps">${caps}${advantage > 0 ? '<span>+' + advantage + '</span>' : ''}</div></div>
 <div class="outcome" title="Final score">${result === '1' ? icon('Trophy', 17) : ''}${esc(result)}</div></div>`
}
function boardSide() {
  let fen = variant?.fen() || record.positions[pos],
    cp = live[0]?.[0] ?? (variant ? null : g.evals?.[pos]?.[0]),
    last = variant?.history({ verbose: true }).at(-1) || record.moves[pos - 1]
  // Free move on every tab: pieces can be dragged/clicked for either side.
  // Playing the next main-line move advances the game; anything else opens
  // (or extends) an exploration variation you can undo / reset from.
  const bestUci =
    live[0]?.[1]?.split(' ')[0] || (!variant && g.evals?.[pos]?.[1]?.split(' ')[0])
  const marks = {
    active: true,
    arrows: [
      ...arrows,
      ...(showArrow && bestUci ? [{ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), color: '#81b64c' }] : []),
      ...(hoverArrow ? [hoverArrow] : []),
    ],
    arrowDraft,
    highlights,
    type: variant ? undefined : stats.grades[pos]?.type,
    sel,
    legal: sel ? (variant || new Chess(fen)).moves({ square: sel, verbose: true }).map((m) => m.to) : [],
  }
  const top = flip ? 'w' : 'b',
    bottom = flip ? 'b' : 'w'
  const tools = `<div class="boardtools" role="toolbar" aria-label="Board tools">
    ${b('tool:move', 'MoveRight', 'Move', tool === 'move' ? 'on' : '')}
    ${b('tool:arrow', 'Crosshair', 'Arrow', tool === 'arrow' ? 'on' : '')}
    ${b('clearmarks', 'Trash2', 'Clear', '')}
    ${b('voice', 'Volume2', voiceEnabled() ? 'Voice on' : 'Voice', voiceEnabled() ? 'on' : '')}
    ${b('sound', 'Volume2', soundEnabled() ? 'Sound on' : 'Sound', soundEnabled() ? 'on' : '')}
    ${b('speakbest', 'Sparkles', 'Best move', '')}
    ${b('flip', 'ArrowDownUp', 'Flip', '')}
  </div>`
  const exploring = variant
    ? `<div class="exploring"><span>Exploring: <b>${esc(vHistory.join(' '))}</b></span><span class="flex">${b('undo', 'Undo2', 'Undo', 'outline')}${b('reset', '', 'Back to game', 'outline')}</span></div>`
    : ''
  return `${player(top)}<div class="boardrow">${bar(cp)}${board(fen, flip, last, marks)}</div>${player(bottom)}${tools}${exploring}`
}
function recap() {
  const title = esc(g.event || g.source || 'Analysis'),
    date = esc(g.date?.slice(0, 4) || '')
  const [eco, name] = opening()
  return `<section class="recap"><div class="spread flex"><h1>Game review</h1><div class="flex righttools">
 ${analysis ? `<span class="engine-label" id="progress">Analyzing ${percent}%</span>${b('stop', 'CircleStop', '', '', 'Stop review')}` : `<button class="engine-label" data-do="tab:Engine" title="Open engine"><span class="dot"></span>${g.depth || !g.evals ? 'Stockfish 19' : 'Stockfish 17'} · D${g.depth || (g.evals ? 9 : depth)}</button>`}
 ${b('options', 'Ellipsis', '', '', 'Game options')}</div></div>
 <div class="gameinfo" title="${title} ${date} · ${esc(name)}">${title} ${date} <span>·</span> ${esc(eco)} ${esc(name.split(':')[0])}</div>
 <div class="accuracies">${['w', 'b'].map((side, i) => `<button class="accuracy" data-do="tab:Breakdown" title="${sideName(side)} accuracy"><span>${pic(side + 'k')}${sideName(side)}</span><strong>${stats.accuracy[i]}${stats.accuracy[i] !== '–' ? '<em>%</em>' : ''}</strong></button>`).join('')}</div>
 ${chart(g.evals, pos)}</section>
 <div class="tabs">${['Moves', 'Coach', 'Book', 'Engine', 'Breakdown'].map((t) => b('tab:' + t, '', t, t === tab ? 'on' : '')).join('')}</div>`
}
function moves() {
  let rows = '',
    first = record.moves[0]?.color === 'b' ? 1 : 0,
    count = record.moves.length
  for (let i = 1 - first; i <= count; i += 2) {
    const n = (record.moves[i - 1] || record.moves[i]).before.split(' ')[5]
    rows += `<div class="moverow"><span>${n}.</span>${[i, i + 1]
      .map((j) => {
        let m = record.moves[j - 1]
        if (!m) return '<div></div>'
        return `<button type="button" class="mv ${pos === j ? 'on' : ''}" data-do="go:${j}"><span>${m.piece !== 'p' ? pic(m.color + m.piece) : ''}${m.san}</span>${gradeIcon(stats.grades[j]?.type)}</button>`
      })
      .join('')}</div>`
  }
  return `<div class="moves scroll">${rows || '<p>Position only. Explore legal moves in Engine.</p>'}</div>${comment()}`
}
function comment() {
  const info = stats.grades[pos],
    m = record.moves[pos - 1]
  if (!info)
    return `<div class="comment neutral">${icon('BookOpen')}<div><strong>${esc(pos ? m.san : 'Starting position')}</strong><p>${analysis ? 'Stockfish is evaluating the game.' : !g.evals ? 'Use Engine to analyze this game.' : 'Choose a move or use the arrow keys.'}</p></div></div>`
  const t = info.type,
    best = pv(m.before, g.evals[pos - 1][1])[0],
    line = g.lines?.[pos - 1]?.[0]?.[1],
    reply = g.evals[pos]?.[1]
  let text
  if (g.id === 'immortal' && pos === 47)
    text = 'A rook sacrifice that draws the c-pawn away and clears the way for Re7+.'
  else if (m.san.endsWith('#')) text = 'Checkmate. The king has no way out.'
  else if (!info.best)
    text = `${best} was the top choice. ${info.loss < 1 ? 'The evaluation barely changed.' : `${sideName(m.color)} lost ${info.loss.toFixed(1)} points of estimated win probability.`}`
  else if (t === 0) text = 'A material sacrifice that keeps the engine’s top evaluation.'
  else if (t === 1)
    text =
      stats.grades[pos - 1]?.loss >= 12
        ? 'This is the strongest way to punish the previous error.'
        : 'The next best move gives up a substantial advantage.'
  else
    text = reply
      ? `Stockfish’s top choice. Best reply: ${pv(m.after, reply)[0]}.`
      : 'Stockfish’s top choice in this position.'
  return `<div class="comment" data-kind="${t}">${gradeIcon(t)}<div><strong>${m.san} is ${t < 5 ? labels[t].toLowerCase() : (t === 5 ? 'an ' : 'a ') + labels[t].toLowerCase()}</strong><p>${text}</p></div></div>`
}
function breakdown() {
  return `<div class="scroll breakdown"><div><b>White</b><b>Move quality</b><b>Black</b></div>${labels.map((s, i) => `<div>${[0, 1].map((k) => b('jump:' + i + ':' + k, '', String(stats.bins[k][i]), '', 'Find ' + s + ' move', !stats.bins[k][i])).join(`<span>${gradeIcon(i)}${s}</span>`)}</div>`).join('')}<p>Choose a count to jump to a move. Accuracy is a Chess_for_free_n_fun estimate based on changes in winning chances. Ratings depend on search depth.</p></div>`
}
function openingCard() {
  const [eco, name] = opening()
  const seq = currentSeq()
  return `<div class="openingcard">${icon('BookOpen', 20)}<div><strong>${esc(name)}</strong><span>${esc(eco)}${seq.length ? ' · after ' + seq.slice(-4).join(' ') : ''}</span></div></div>`
}
function coachCtx() {
  const fen = variant?.fen() || record.positions[pos]
  const info = !variant ? stats.grades[pos] : null
  const move = variant?.history({ verbose: true }).at(-1) || record.moves[pos - 1]
  const prevLine = !variant ? g.lines?.[pos - 1]?.[0]?.[1] || g.evals?.[pos - 1]?.[1] : null
  const hereLine = variant ? live[0]?.[1] : g.evals?.[pos]?.[1]
  const prevBestSan = move && prevLine ? pv(move.before, prevLine)[0] : null
  const hereSan = hereLine ? pv(fen, hereLine)[0] || null : null
  return {
    fen,
    move: move || null,
    gradeLabel: info ? labels[info.type] : null,
    loss: info?.loss ?? null,
    bestSan: prevBestSan || (!move ? hereSan : null),
    hereSan,
    hereUci: hereLine?.split(' ')[0],
    evalCp: variant ? (live[0]?.[0] ?? null) : (g.evals?.[pos]?.[0] ?? null),
    line: prevLine && move ? pv(move.before, prevLine) : hereLine ? pv(fen, hereLine) : [],
    opening: openingFor(currentSeq(), book),
  }
}
function coachTab() {
  const ctx = coachCtx()
  const text = explain(ctx) || 'Step through a move, or play one on the board, and the coach will explain it.'
  return `<div class="scroll variations coach">
  ${openingCard()}
  <div class="coachcard">${gradeIcon(!variant ? stats.grades[pos]?.type : null) || icon('Sparkles', 22)}<p>${esc(text)}</p></div>
  <div class="coachactions">
    ${b('voice', 'Volume2', voiceEnabled() ? 'Voice coach on' : 'Turn voice on', voiceEnabled() ? 'primary' : 'outline')}
    ${b('cgender:male', 'Volume2', 'Male coach', coachVoicePref() === 'male' ? 'on' : 'outline')}
    ${b('cgender:female', 'Volume2', 'Female coach', coachVoicePref() === 'female' ? 'on' : 'outline')}
    ${b('sound', 'Volume2', soundEnabled() ? 'Move sounds on' : 'Move sounds off', soundEnabled() ? 'on' : 'outline')}
    ${b('speakbest', 'Volume2', 'Say best move', 'outline')}
    ${listenSupported ? b('askvoice', 'BrainCircuit', 'Ask by voice', 'outline') : ''}
    ${voiceEnabled() ? b('stopvoice', 'CircleStop', 'Stop talking', 'outline') : ''}
  </div>
  <p class="hint">Voice uses your browser's speech. Ask by voice understands: “best move”, “next”, “back”, “flip”, “opening”, “play”.</p>
  <h3>Try the engine's idea</h3>
  <p>${ctx.hereSan ? `Best for ${sideName(ctx.fen.split(' ')[1])}: <b>${esc(ctx.hereSan)}</b>${ctx.line.length ? ' — ' + esc(ctx.line.slice(0, 6).join(' ')) : ''}` : 'Open Engine (or wait for analysis) to compute candidate moves.'}</p>
  ${ctx.hereUci ? b('try:' + ctx.hereUci, 'Play', 'Play best move on board', 'primary full') : ''}
  ${b('tab:Book', 'BookOpen', 'See book moves for this opening', 'outline full')}
  </div>`
}
async function loadLocalGames() {
  if (localGames) return localGames
  try {
    localGames = (await (await fetch('games.json')).json()).map((x) => ({ moves: x.moves, result: x.result, fen: x.fen, white: x.white, black: x.black, wr: x.wr, br: x.br, event: x.event, date: x.date, eco: x.eco }))
  } catch {
    localGames = []
  }
  return localGames
}
async function loadBook() {
  const seq = currentSeq()
  const key = seq.join(' ') + '|' + (variant?.fen() || record.positions[pos])
  if (bookKey === key || bookLoading) return
  bookKey = key
  bookLoading = true
  const fen = variant?.fen() || record.positions[pos]
  let online = null
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 4500)
    const r = await (await fetch('https://explorer.lichess.ovh/masters?fen=' + encodeURIComponent(fen) + '&topGames=0&recentGames=0', { signal: ctrl.signal })).json()
    clearTimeout(t)
    if (jobStill(key)) online = { moves: (r.moves || []).map((m) => ({ san: m.san, uci: m.uci, n: m.white + m.draws + m.black, w: m.white, d: m.draws, b: m.black })), opening: r.opening || null }
  } catch {}
  const games = await loadLocalGames()
  const local = g.fen ? { total: 0, moves: [] } : localBookMoves(seq, games)
  bookGamesList = g.fen ? [] : localBookGames(seq, games)
  bookData = { online, local, fen }
  bookLoading = false
  if (jobStill(key) && here() && tab === 'Book') update()
}
function jobStill(key) {
  return bookKey === key
}
let bookGamesList = []
function bookRows() {
  const src = bookData?.online?.moves?.length ? bookData.online : bookData?.local
  if (!src?.moves?.length)
    return `<p>${bookLoading ? 'Checking the book…' : 'No book moves recorded for this exact line yet — this is where theory runs out. Use Engine to analyse it.'}</p>`
  const pct = (x, n) => (n ? Math.round((x / n) * 1000) / 10 : 0)
  return src.moves
    .slice(0, 12)
    .map((m) => {
      const w = pct(m.w, m.n),
        d = pct(m.d, m.n),
        b = pct(m.b, m.n)
      return `<button class="bookrow" data-do="bookmove:${esc(m.uci || m.san)}" data-uci="${esc(m.uci || '')}" title="${esc(m.san)} — White wins ${w}%, draws ${d}%, Black wins ${b}% · ${m.n.toLocaleString()} games. Click to play it."><span class="bookmove">${esc(m.san)}</span><span class="bookbar" aria-hidden="true"><i class="bw" style="width:${w}%"></i><i class="bd" style="width:${d}%"></i><i class="bb" style="width:${b}%"></i></span><span class="bookgames">${m.n.toLocaleString()}</span></button>`
    })
    .join('')
}
function bookNotable() {
  if (!bookGamesList.length) return ''
  return `<h3>Notable games here</h3>${bookGamesList
    .map(
      (x, i) =>
        `<button class="bookgame" data-do="bookgame:${i}" title="Open this game"><span><b>${esc(x.white)}</b> vs <b>${esc(x.black)}</b></span><small>${esc(x.event || '')} ${esc((x.date || '').slice(0, 4))} · ${esc(x.result || '')}</small></button>`,
    )
    .join('')}`
}
function bookTab() {
  const online = bookData?.online
  const srcLabel = online?.moves?.length ? 'Lichess masters explorer (live)' : '2,200 bundled master games (offline book)'
  return `<div class="scroll variations"><h3>Opening book</h3>${openingCard()}
  <p>${bookLoading ? 'Loading book moves…' : esc(srcLabel)}. Moves are sorted by popularity — the bar shows how games continued after that move.</p>
  <div class="booklegend"><span><i class="bw"></i>White wins</span><span><i class="bd"></i>Draws</span><span><i class="bb"></i>Black wins</span><span class="booklegend-n">games</span></div>
  ${bookRows()}
  ${bookNotable()}
  <p class="hint">Book moves are what strong players actually played here, most-played first — not proof they are best. Cross-check in Engine.</p></div>`
}
function engineTab() {
  const fen = variant?.fen() || record.positions[pos],
    turn = sideName(fen.split(' ')[1])
  const source = live.length ? live : variant ? [] : g.lines?.[pos] || []
  let isEnd = variant ? variant.isGameOver() : record.terminal[pos] != null
  return `<div class="scroll variations"><div class="flex spread"><b>${isEnd ? 'Game over' : turn + ' to move'}</b>${b('arrow', showArrow ? 'Eye' : 'EyeOff', '', '', 'Toggle best move arrow')}${depths(depth, 'depth')}</div>
 <p>${busy ? 'Calculating with Stockfish 19 Lite…' : isEnd ? 'This position is terminal.' : 'Play a move on the board to explore a variation.'}</p>
 ${variant ? `<div class="flex spread"><span>${vHistory.join(' ')}</span>${b('undo', 'Undo2', '', 'outline', 'Undo exploration')}${b('reset', '', 'Reset', 'outline')}</div>` : ''}
 ${source.map(([val, line], i) => `<button data-do="try:${line.split(' ')[0]}" data-uci="${esc(line.split(' ')[0])}" class="line"><b>${score(val)}</b><span>${pv(fen, line).slice(0, 7).join(' ')}</span></button>`).join('')}
 ${!isEnd && !busy && !source.length ? b('line', 'RotateCw', 'Retry search', 'outline') : ''}
 ${g.moves ? b(analysis ? 'stop' : 'analyze', analysis ? 'CircleStop' : 'Cpu', analysis ? 'Stop analysis' : 'Analyze game at depth ' + depth, 'primary full') : ''}
 <p>Scores favor White when positive. Depths above 16 can take several minutes per position.</p></div>`
}
function controls() {
  return `<div class="controls">${b('flip', 'ArrowDownUp', '', '', 'Flip board (F)')}<div class="flex">${b('go:0', 'ChevronsLeft', '', '', 'First move', !pos)}${b('back', 'ChevronLeft', '', '', 'Previous move', !pos)}${b('play', play ? 'Pause' : 'Play', '', 'play', play ? 'Pause' : 'Play moves', !record.moves.length)}${b('next', 'ChevronRight', '', '', 'Next move', pos === record.moves.length)}${b('go:' + record.moves.length, 'ChevronsRight', '', '', 'Last move', pos === record.moves.length)}</div>${b('save', 'Bookmark', '', '', 'Save review')}</div>`
}
export function renderReview() {
  if (!g) return
  main.innerHTML =
    '<div id="review" class="desk"><div id="left" class="table"></div><aside class="panel review"></aside></div>'
  update()
  if (tab === 'Engine') line()
}
function update() {
  if (!here()) return
  $('#left').innerHTML = boardSide()
  $('aside').innerHTML =
    recap() +
    (tab === 'Moves' ? moves() : tab === 'Breakdown' ? breakdown() : tab === 'Coach' ? coachTab() : tab === 'Book' ? bookTab() : engineTab()) +
    controls()
  document.body.dataset.tool = tool
  document.querySelectorAll('.line[data-uci], .bookrow[data-uci]').forEach((el) => {
    el.onmouseenter = () => {
      const u = el.dataset.uci
      if (u && u.length >= 4) {
        hoverArrow = { from: u.slice(0, 2), to: u.slice(2, 4), color: '#81b64c' }
        const left = $('#left')
        if (left) left.innerHTML = boardSide()
      }
    }
    el.onmouseleave = () => {
      if (hoverArrow) {
        hoverArrow = null
        const left = $('#left')
        if (left) left.innerHTML = boardSide()
      }
    }
  })
  if (tab === 'Book') loadBook()
  const l = $('.moves'),
    active = $('.mv.on')
  if (l && active) l.scrollTop = active.offsetTop - l.clientHeight / 2 + active.offsetHeight / 2
}
function stopPlay() {
  clearInterval(play)
  play = null
}
function stopLine() {
  single?.close()
  single = null
  busy = false
  live = []
}
async function line() {
  stopLine()
  if (!here() || (tab !== 'Engine' && !variant) || (variant ? variant.isGameOver() : record.terminal[pos] != null)) return
  const job = (single = new Engine()),
    fen = variant?.fen() || record.positions[pos]
  busy = true
  update()
  try {
    const played = record.moves.slice(0, pos).concat(variant?.history({ verbose: true }) || [])
    const result = await job.search(
      fen,
      depth,
      3,
      record.positions[0] + (played.length ? ' moves ' + played.map((m) => m.lan).join(' ') : ''),
    )
    if (job === single) live = result.lines
    if (job === single && live[0]) {
      const san = pv(fen, live[0][1])[0]
      narrate(
        san
          ? `Best move is ${speechText(san)}, evaluation ${score(live[0][0])} for ${live[0][0] >= 0 ? 'White' : 'Black'}.`
          : '',
      )
    }
  } catch (e) {
    if (job === single) error(e)
  } finally {
    job.close()
    if (job === single) {
      single = null
      busy = false
      update()
    }
  }
}
function go(n, auto = false) {
  if (!auto) stopPlay()
  const prevPos = pos
  pos = clamp(n, record.moves.length)
  if (pos !== prevPos) playMoveSound(record.moves[Math.max(0, Math.min(pos, prevPos + 1) - 1)], { quiet: pos < prevPos })
  variant = null
  sel = ''
  vHistory = []
  arrows = []
  highlights = []
  arrowDraft = null
  hoverArrow = null
  stopLine()
  update()
  if (tab === 'Engine') line()
  if (voiceEnabled() && pos > 0) {
    const ctx = coachCtx()
    narrate(explain(ctx))
  }
}
function extend(uci) {
  if (!variant) variant = new Chess(record.positions[pos])
  const played = variant.move(uci)
  playMoveSound(played)
  vHistory.push(played.san)
  sel = ''
  stopPlay()
  update()
  line()
}
export function pickPromotion(from, to) {
  modal(
    'Choose a promotion',
    `<div class="flex">${['q', 'r', 'b', 'n'].map((p, i) => b('promote:' + from + to + p, '', ['Queen', 'Rook', 'Bishop', 'Knight'][i], 'outline')).join('')}</div>`,
  )
}
async function runGame() {
  if (analysis) return
  cleanup()
  tab = 'Moves'
  percent = 0
  const job = (analysis = new Engine())
  update()
  try {
    const result = await analyse(job, g, depth, (n, max) => {
      percent = Math.floor((n * 100) / max)
      if ($('#progress')) $('#progress').textContent = 'Analyzing ' + percent + '%'
    })
    if (job === analysis) {
      g = result
      stats = grade(record, g)
      toast('Game review complete')
    }
  } catch (e) {
    if (job === analysis) error(e)
  } finally {
    job.close()
    if (job === analysis) {
      analysis = null
      update()
    }
  }
}
function save() {
  if (cloud.userEmail()) {
    cloud
      .saveReview(crypto.randomUUID(), g)
      .then(() => toast('Saved to your account'))
      .catch(error)
    return
  }
  const saved = get('reviews', []).filter((a) => a.moves !== g.moves || a.fen !== g.fen)
  if (!set('reviews', [g, ...saved].slice(0, 40)))
    return toast('Local storage full. Export this game instead.')
  toast('Saved in Players · My reviews')
}
function options() {
  modal(
    'Game options',
    `<p>${esc(g.white)} vs ${esc(g.black)} · ${esc(g.result)}</p><p>${esc(g.event)} ${esc(g.date)}<br>${esc(opening().join(' '))}</p><div class="stack">${b('save', 'Bookmark', 'Save review', 'outline') + b('copy', 'Copy', 'Copy current FEN', 'outline') + b('export', 'Download', 'Download PGN', 'outline') + b('homegame', 'History', 'Open featured game', 'outline') + b('about', 'Info', 'About Chess_for_free_n_fun', 'outline')}</div>`,
  )
}
export function changeDepth(v) {
  depth = Number(v)
  set('depth', depth)
  line()
}
function onVoiceCommand(text) {
  const t = String(text || '').toLowerCase().trim()
  if (!t) return
  toast('Heard: ' + t)
  if (/best|hint|move.*should|what.*play/.test(t)) return reviewAction('speakbest')
  if (/opening|book/.test(t)) {
    const [eco, name] = opening()
    speak(`This is the ${name}${eco ? ', ECO ' + eco : ''}.`, { force: true })
    return
  }
  if (/where|evaluation|score|winning|losing/.test(t)) {
    const ctx = coachCtx()
    speak(explain(ctx), { force: true })
    return
  }
  if (/next|forward/.test(t)) return go(pos + 1)
  if (/back|previous/.test(t)) return go(pos - 1)
  if (/flip/.test(t)) return reviewAction('flip')
  if (/play|pause/.test(t)) return reviewAction('play')
  if (/stop|quiet/.test(t)) return stopVoice()
  speak('I did not understand that. Try asking for the best move.', { force: true })
}
export async function reviewAction(action, el, e) {
  const [cmd, v, side] = action.split(':')
  switch (cmd) {
    case 'go':
      go(+v)
      break
    case 'next':
      go(pos + 1)
      break
    case 'back':
      go(pos - 1)
      break
    case 'flip':
      flip = !flip
      update()
      break
    case 'play':
      if (play) {
        stopPlay()
        update()
        break
      }
      if (tab === 'Engine') tab = 'Moves'
      if (pos === record.moves.length) go(0)
      play = setInterval(() => {
        if (pos + 1 >= record.moves.length) stopPlay()
        go(pos + 1, true)
      }, 1050)
      update()
      break
    case 'tab':
      tab = v
      go(pos)
      break
    case 'jump': {
      let items = stats.grades.flatMap((a, i) =>
        a?.type === +v && record.moves[i - 1].color === (side === '0' ? 'w' : 'b') ? [i] : [],
      )
      tab = 'Moves'
      go(items.find((i) => i > pos) || items[0])
      break
    }
    case 'graph': {
      let r = el.getBoundingClientRect()
      go(Math.round(((e.clientX - r.left) / r.width) * record.moves.length))
      break
    }
    case 'arrow':
      showArrow = !showArrow
      update()
      break
    case 'tool':
      tool = v
      document.body.dataset.tool = tool
      sel = ''
      arrows = tool === 'arrow' ? arrows : arrows
      update()
      break
    case 'clearmarks':
      arrows = []
      highlights = []
      arrowDraft = null
      update()
      break
    case 'voice': {
      const on = setVoiceEnabled(!voiceEnabled())
      update()
      if (on) speak(`Voice coach on. ${explain(coachCtx())}`, { force: true })
      break
    }
    case 'stopvoice':
      stopVoice()
      break
    case 'sound': {
      const on = setSoundEnabled(!soundEnabled())
      update()
      if (on) playMoveSound(record.moves[pos - 1] || { san: 'e4', flags: '' })
      break
    }
    case 'cgender': {
      setCoachVoice(v)
      update()
      speak(
        v === 'female'
          ? 'Female voice coach selected. I will talk you through the game.'
          : 'Male voice coach selected. I will talk you through the game.',
        { force: true },
      )
      break
    }
    case 'speakbest': {
      const ctx = coachCtx()
      speak(
        ctx.hereSan
          ? `Best move for ${sideName(ctx.fen.split(' ')[1])} is ${speechText(ctx.hereSan)}.${ctx.line.length > 1 ? ' Line: ' + ctx.line.slice(0, 5).map(speechText).join(', ') : ''}`
          : 'No engine result yet. Open the Engine tab so Stockfish can analyse this position.',
        { force: true },
      )
      break
    }
    case 'askvoice':
      if (listen(onVoiceCommand, () => toast('Microphone was not used — type commands on the Coach tab buttons instead.')))
        toast('Listening… ask for the best move, next, back, flip, opening or play.')
      break
    case 'bookmove': {
      const c = variant || new Chess(record.positions[pos])
      const m = c.moves({ verbose: true }).find((x) => x.lan === v || x.san === v)
      if (!m) break
      if (!variant && record.moves[pos]?.lan === m.lan) {
        go(pos + 1)
        break
      }
      extend(m.lan)
      tab = 'Engine'
      update()
      break
    }
    case 'bookgame': {
      const gm = bookGamesList[+v]
      if (gm) load({ ...gm, depth: undefined, evals: undefined, lines: undefined }, 1)
      break
    }
    case 'sq': {
      if (tool === 'arrow') {
        if (!arrowDraft) arrowDraft = { from: v, to: v, color: '#e8930c' }
        else if (arrowDraft.from === v) arrowDraft = null
        else {
          toggleArrow(arrowDraft.from, v)
          arrowDraft = null
        }
        update()
        break
      }
      const c = variant || new Chess(record.positions[pos]),
        m = sel && c.moves({ square: sel, verbose: true }).find((m) => m.to === v)
      if (m?.promotion) return pickPromotion(sel, v)
      if (m) {
        if (!variant && record.moves[pos]?.lan === m.lan) {
          go(pos + 1)
          break
        }
        return extend(m.lan)
      }
      sel = sel !== v && c.get(v)?.color === c.turn() ? v : ''
      update()
      break
    }
    case 'promote':
      dlg.close()
      extend(v)
      break
    case 'try':
      extend(v)
      break
    case 'undo':
      variant.undo()
      vHistory.pop()
      if (!vHistory.length) variant = null
      sel = ''
      update()
      line()
      break
    case 'reset':
      go(pos)
      break
    case 'analyze':
      runGame()
      break
    case 'line':
      line()
      break
    case 'stop':
      analysis?.close()
      analysis = null
      update()
      break
    case 'options':
      stopPlay()
      update()
      options()
      break
    case 'save':
      dlg.close()
      save()
      break
    case 'homegame':
      dlg.close()
      load(feature, 47)
      break
    case 'copy':
      await navigator.clipboard.writeText(variant?.fen() || record.positions[pos])
      dlg.close()
      toast('Position copied')
      break
    case 'export': {
      const c = new Chess(record.positions[0])
      for (let key of ['White', 'Black', 'Event', 'Date', 'Result'])
        c.setHeader(key, String(g[key.toLowerCase()] || '?').replace(/["\r\n]/g, ''))
      for (let m of record.moves) c.move(m.san)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([c.pgn()], { type: 'application/x-chess-pgn' }))
      a.download = 'Chess_for_free_n_fun.pgn'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      dlg.close()
      break
    }
  }
}
