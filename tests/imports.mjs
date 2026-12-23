import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { parseGames, importLink, playerGames } from '../dist/imports.js'
import { Chess } from '../dist/chess.js'

const sample =
  '[White "Alice"]\n[Black "Bob"]\n[WhiteElo "1431"]\n[Date "2023.12.12"]\n[Result "1-0"]\n\n1. e4! { [%clk 0:19:02] } 1... e5 { [%clk 0:19:01] } 2.Nf3 $1 (2. d4 d5 (2...exd4)) 2... Nc6 ;hello\n3. Bb5 a6 4. Ba4 Nf6 5. 0-0 1-0'
const fool = '1. f3 e5 2. g4 Qh4# 0-1'
const start = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
const pgnFen = '[SetUp "1"]\n[FEN "' + start + '"]\n\n1...e5 2.Nf3 0-1'
const games = parseGames([sample, fool, pgnFen].join('\r\n\r\n'))
assert.equal(games.length, 3)
assert.equal(games[0].moves, 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O')
assert.equal(games[0].wr, 1431)
assert.equal(games[0].white, 'Alice')
assert.equal(games[0].date, '2023.12.12')
assert.equal(games[2].fen, start)
assert.equal(games[2].moves, 'e5 Nf3')
assert.equal(parseGames(fool.slice(0, -4))[0].result, '0-1')
assert.throws(() => parseGames('1. e4 e5 *'), /completed/)
assert.throws(() => parseGames('1. e4 e5'), /completed/)
assert.throws(() => parseGames('1. e4 e5 2. e4 1-0'), /invalid/)
assert.throws(() => parseGames('bad input'), /invalid/)
assert.equal(parseGames(start)[0].fen, start)
assert.equal(parseGames(start)[0].source, 'FEN')
assert.throws(() => parseGames('[Variant "Chess960"]\n\n1. e4 e5 1-0'), /standard/)
assert.equal(
  parseGames('[White "A"]\n[Result "1-0"]\n1. d4 d5\n[White "B"]\n[Result "1-0"]\n1. e4 e5').length,
  2,
)
assert.equal(parseGames(sample + '\n1.d4 *').length, 1)
assert.equal(parseGames('[Event "Rated Blitz"]\n[Result "0-1"]\n1. f3 e5 2. g4 Qh4#')[0].result, '0-1')
console.log('PGN parsing passed')
const real = JSON.parse(fs.readFileSync(new URL('./game.json', import.meta.url), 'utf8'))
const ccGame = {
  rules: 'chess',
  url: 'https://www.chess.com/game/live/12345678',
  white: { username: 'ALICE', rating: 1234 },
  black: { username: 'Bob', rating: 1244 },
  end_time: 1700235000,
  pgn: sample,
}
const archives = {
  archives: ['2026/01', '2026/02'].map((date) => 'https://api.chess.com/pub/player/alice/games/' + date),
}
let reqs = [],
  active = 0,
  peak = 0
const page1 = Array.from({ length: 100 }, (_, i) => ({
  ...real,
  createdAt: real.createdAt - i,
  id: 'id' + i,
}))
globalThis.fetch = async (url, opts) => {
  reqs.push(url)
  active++
  peak = Math.max(active, peak)
  await new Promise((resolve) => setTimeout(resolve, 5))
  active--
  if (opts.signal.aborted) throw new DOMException('aborted', 'AbortError')
  if (url.includes('/guest/')) return new Response('{}', { status: 404 })
  if (url.includes('/limited/')) return new Response('{}', { status: 429 })
  if (url.includes('game/export/')) {
    if (url.includes('/12345678')) return Response.json({ ...real, status: 'started' })
    return Response.json(real)
  }
  if (url.includes('/api/games/user/')) {
    assert.equal(opts.headers.Accept, 'application/x-ndjson')
    assert(url.includes('finished=true') && url.includes('ongoing=false'))
    return new Response(
      (url.includes('&until=')
        ? [{ ...real, status: 'started' }, { ...real, variant: 'atomic' }, real]
        : page1
      )
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n',
    )
  }
  if (url.endsWith('/archives')) return Response.json(archives)
  if (url.endsWith('/2026/02'))
    return Response.json({
      games: [
        { ...ccGame, url: 'https://www.chess.com/game/daily/12345678' },
        { ...ccGame, rules: 'crazyhouse', url: 'https://www.chess.com/game/live/23456789' },
        { ...ccGame, end_time: null, url: 'https://www.chess.com/game/live/34567890' },
      ],
    })
  if (url.endsWith('/2026/01')) return Response.json({ games: [ccGame] })
  throw new Error('Unexpected test URL ' + url)
}
const g = await importLink('https://lichess.org/787zsVupXYZ1/white#34')
assert.equal(g.white, 'nelubin')
assert.equal(g.wr, 1638)
assert.equal(g.result, '1-0')
assert(!reqs[0].includes('XYZ1'))
const board = new Chess()
for (const m of g.moves.split(' ')) board.move(m)
assert(board.isCheckmate())
const gs = await importLink('https://lichess.org/game/787zsVup/black')
assert.equal(gs.id, g.id)
await assert.rejects(importLink('lichess.org/12345678'), /completed/)
await assert.rejects(importLink('evil.example/game/12345678'), /Paste/)
await assert.rejects(importLink('chess.com/game/live/12345678'), /username/)
await assert.rejects(playerGames('chess.com', 'A B'), /username/)
const lich = await playerGames('lichess', 'nelubin')
assert.equal(lich.games.length, 100)
assert.equal(lich.cursor, real.createdAt - 100)
const older = await playerGames('lichess', 'nelubin', lich.cursor)
assert.equal(older.games.length, 1)
assert.equal(older.cursor, null)
const pages = await playerGames('chess.com', 'Alice')
assert.equal(pages.cursor.length, 1)
assert.equal(pages.games.length, 1)
assert.equal(pages.games[0].white, 'ALICE')
const olderCC = await playerGames('chess.com', 'Alice', pages.cursor)
assert.equal(olderCC.cursor, null)
const steps = []
const cc = await importLink(
  'https://www.chess.com/analysis/game/live/12345678/analysis?tab=review',
  'Alice',
  (p) => steps.push(p),
)
assert.equal(cc.id, ccGame.url)
assert.equal(steps.length, 3)
assert.equal(cc.moves, games[0].moves)
assert.equal((await importLink('www.chess.com/live/game/12345678', 'Bob')).id, ccGame.url)
await assert.rejects(playerGames('chess.com', 'guest'), /unavailable/)
await Promise.all([
  playerGames('lichess', 'alice'),
  playerGames('chess.com', 'bob'),
  importLink('lichess.org/787zsVup'),
])
assert.equal(peak, 1)
const ctrl = new AbortController()
const aborted = playerGames('lichess', 'test', null, ctrl.signal)
setTimeout(() => ctrl.abort(), 2)
await assert.rejects(aborted, { name: 'AbortError' })
await assert.rejects(playerGames('chess.com', 'limited'), /limited/)
const count = reqs.length
await assert.rejects(playerGames('chess.com', 'alice'), /rate limiting/)
assert.equal(reqs.length, count)
console.log(
  'Real Lichess game replay + mocked Lichess and Chess.com archive pagination, links, errors, serial fetch, abort and 429 cooldown passed',
)
