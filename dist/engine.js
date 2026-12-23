import { Chess, DEFAULT_POSITION } from './chess.js'
export function replay(game) {
  const c = new Chess(game.fen || DEFAULT_POSITION),
    positions = [c.fen()],
    moves = [],
    terminal = []
  function record() {
    terminal.push(c.isCheckmate() ? (c.turn() === 'w' ? -100000 : 100000) : c.isDraw() ? 0 : null)
  }
  record()
  for (const san of game.moves.trim().split(/\s+/).filter(Boolean)) {
    const m = c.move(san)
    positions.push(m.after)
    moves.push(m)
    record()
  }
  return { moves, positions, terminal }
}
export function pv(fen, uci) {
  const c = new Chess(fen),
    list = []
  for (const token of (uci || '').split(' ').filter(Boolean)) {
    try {
      list.push(c.move(token).san)
    } catch {
      break
    }
  }
  return list
}
export function score(x, digits = 2) {
  if (x == null) return '–'
  if (Math.abs(x) >= 99000) return (x < 0 ? '−' : '') + 'M' + (100000 - Math.abs(x))
  return (x > 0 ? '+' : '') + (x / 100).toFixed(digits)
}
export const labels = ['Brilliant', 'Great', 'Best', 'Excellent', 'Good', 'Inaccuracy', 'Mistake', 'Blunder']
export const colors = ['#0eaaa2', '#4486df', '#4ba26b', '#77ab56', '#899ba7', '#e8ac2b', '#e67d31', '#dc5356']
export const chance = (x) => 100 / (1 + Math.exp(-x * 0.0037))
const value = { p: 1, b: 3, n: 3, r: 5, q: 9, k: 0 }
export function grade(record, g) {
  const { moves } = record
  const bins = [Array(8).fill(0), Array(8).fill(0)],
    points = [[], []],
    grades = [null]
  moves.forEach((m, k) => {
    let prev = g.evals?.[k],
      after = g.evals?.[k + 1]
    if (!prev || !after) {
      grades.push(null)
      return
    }
    const side = m.color === 'w' ? 0 : 1,
      best = prev[1] === m.lan
    const loss = best ? 0 : Math.max(0, (chance(prev[0]) - chance(after[0])) * (side ? -1 : 1))
    const alt = g.lines?.[k]?.[1]
    const reply = moves[k + 1],
      recapture = moves[k + 2]
    const accepted = reply?.to === m.to && reply.captured === m.piece
    const recovered = recapture?.to === m.to ? value[recapture.captured] || 0 : 0
    const sac =
      best &&
      accepted &&
      Math.abs(prev[0]) < 300 &&
      value[m.piece] - (value[m.captured] || 0) - recovered >= 2
    const clear =
      alt &&
      Math.abs(chance(prev[0]) - chance(alt[0])) >= 18 &&
      !moves[k - 1]?.san.endsWith('+') &&
      moves[k - 1]?.to !== m.to &&
      Math.abs(prev[0]) < 250
    const punishes = grades[k]?.loss >= 12 && Math.abs(prev[0]) < 450
    let type = best
      ? sac
        ? 0
        : clear || punishes
          ? 1
          : 2
      : loss <= 1.5
        ? 3
        : loss <= 4
          ? 4
          : loss <= 9
            ? 5
            : loss <= 19
              ? 6
              : 7
    bins[side][type]++
    points[side].push(100 * Math.exp(-loss * 0.055))
    grades.push({ type, loss, best })
  })
  return {
    grades,
    bins,
    accuracy: points.map((a) => (a.length ? (a.reduce((s, n) => s + n, 0) / a.length).toFixed(1) : '–')),
  }
}
// One independent single-thread engine per worker. All scores use White's perspective.
export class Engine {
  constructor() {
    this.worker = new Worker('./stockfish-19-lite-single.js')
    this.worker.onerror = () => this.close('Could not start Stockfish. Reload the page and try again.')
    this.worker.onmessage = (e) => this.receive(String(e.data))
    this.ready = new Promise((ok, no) => {
      this.ok = ok
      this.no = no
      this.timer = setTimeout(() => this.close('Stockfish took too long to load.'), 30000)
    })
    this.send('uci')
  }
  send(s) {
    this.worker.postMessage(s)
  }
  receive(s) {
    if (s === 'uciok') {
      this.send('setoption name Hash value 24')
      this.send('isready')
    }
    if (s === 'readyok') {
      clearTimeout(this.timer)
      this.ok()
    }
    if (!this.current) return
    const a = s.match(/depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)/)
    if (a) {
      const n = Number(a[4])
      this.lines[a[2] - 1] = [
        this.sign * (a[3] === 'cp' ? n : Math.sign(n) * (100000 - Math.abs(n))),
        a[5].trim().split(' ').slice(0, 12).join(' '),
        Number(a[1]),
      ]
    }
    if (s.startsWith('bestmove')) {
      clearTimeout(this.timer)
      let { resolve, reject } = this.current
      this.current = null
      if (!this.lines[0]) return reject(Error('No evaluation returned.'))
      resolve({ eval: [this.lines[0][0], s.split(' ')[1]], lines: this.lines })
    }
  }
  async search(fen, depth, num = 1, history = '') {
    await this.ready
    if (this.closed) throw Error('Stopped')
    if (this.current) throw Error('Engine busy')
    this.sign = fen.split(' ')[1] === 'w' ? 1 : -1
    this.lines = []
    return new Promise((resolve, reject) => {
      this.current = { resolve, reject }
      this.timer = setTimeout(() => this.close('Search timed out. Try a lower depth.'), 240000)
      this.send('setoption name MultiPV value ' + num)
      this.send('position fen ' + (history || fen))
      this.send('go depth ' + Number(depth))
    })
  }
  close(msg = 'Stopped') {
    clearTimeout(this.timer)
    this.closed = true
    this.worker.terminate()
    this.no(Error(msg))
    this.current?.reject(Error(msg))
    this.current = null
  }
}
export async function analyse(engine, game, depth, tick = () => {}) {
  const { positions, moves, terminal } = replay(game),
    evals = [],
    lines = [],
    past = []
  await engine.ready
  engine.send('ucinewgame')
  for (let i = 0; i < positions.length; i++) {
    if (engine.closed) throw Error('Stopped')
    if (i) past.push(moves[i - 1].lan)
    if (terminal[i] != null) {
      evals.push([terminal[i], ''])
      lines.push([])
    } else {
      const r = await engine.search(
        positions[i],
        depth,
        1,
        positions[0] + (i ? ' moves ' + past.join(' ') : ''),
      )
      evals.push(r.eval)
      lines.push(r.lines)
    }
    tick(i + 1, positions.length)
  }
  return { ...game, depth, evals, lines, engine: 'Stockfish 19 Lite' }
}
