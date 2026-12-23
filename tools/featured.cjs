const cp = require('child_process'),
  fs = require('fs')
async function analyze() {
  const { Chess } = await import('../dist/chess.js')
  const c = new Chess()
  c.loadPgn(
    '1.e4 d6 2.d4 Nf6 3.Nc3 g6 4.Be3 Bg7 5.Qd2 c6 6.f3 b5 7.Nge2 Nbd7 8.Bh6 Bxh6 9.Qxh6 Bb7 10.a3 e5 11.O-O-O Qe7 12.Kb1 a6 13.Nc1 O-O-O 14.Nb3 exd4 15.Rxd4 c5 16.Rd1 Nb6 17.g3 Kb8 18.Na5 Ba8 19.Bh3 d5 20.Qf4+ Ka7 21.Rhe1 d4 22.Nd5 Nbxd5 23.exd5 Qd6 24.Rxd4 cxd4 25.Re7+ Kb6 26.Qxd4+ Kxa5 27.b4+ Ka4 28.Qc3 Qxd5 29.Ra7 Bb7 30.Rxb7 Qc4 31.Qxf6 Kxa3 32.Qxa6+ Kxb4 33.c3+ Kxc3 34.Qa1+ Kd2 35.Qb2+ Kd1 36.Bf1 Rd2 37.Rd7 Rxd7 38.Bxc4 bxc4 39.Qxh8 Rd3 40.Qa8 c3 41.Qa4+ Ke1 42.f4 f5 43.Kc1 Rd2 44.Qa7 1-0',
  )
  let ms = c.history({ verbose: true }),
    fens = [ms[0].before, ...ms.map((m) => m.after)]
  let obj = {
    white: 'Garry Kasparov',
    black: 'Veselin Topalov',
    wr: 2812,
    br: 2700,
    date: '1999.01.20',
    event: 'Wijk aan Zee',
    result: '1-0',
    eco: 'B07',
    moves: ms.map((m) => m.san).join(' '),
    depth: 16,
    evals: [],
    lines: [],
    id: 'immortal',
    source: 'Featured',
  }
  const p = cp.spawn(process.execPath, ['dist/stockfish-19-lite-single.js'])
  const post = (a) => p.stdin.write(a + '\n')
  let i = 0,
    lines = []
  function go() {
    lines = []
    post('position fen ' + fens[i])
    post('go depth ' + obj.depth)
  }
  require('readline')
    .createInterface({ input: p.stdout })
    .on('line', (s) => {
      if (s === 'uciok') {
        post('setoption name MultiPV value 3')
        post('isready')
      }
      if (s === 'readyok') go()
      let m = s.match(/multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)/)
      if (m)
        lines[m[1] - 1] = [
          (i % 2 ? -1 : 1) * (m[2] === 'cp' ? +m[3] : Math.sign(+m[3]) * (100000 - Math.abs(+m[3]))),
          m[4].trim().split(' ').slice(0, 9).join(' '),
        ]
      if (s.startsWith('bestmove ')) {
        obj.evals.push([lines[0][0], s.split(' ')[1]])
        obj.lines.push(lines)
        console.log(i, obj.evals.at(-1))
        fs.writeFileSync('dist/feature.json', JSON.stringify(obj))
        if (++i < fens.length) go()
        else post('quit')
      }
    })
  p.stderr.pipe(process.stderr)
  post('uci')
}
analyze()
