// Node test for dist/coach.js pure helpers. Run: node tests/coach.mjs
globalThis.document = { querySelector: () => ({}) }
globalThis.localStorage = { getItem: () => null, setItem: () => {} }
const { openingFor, localBookMoves, localBookGames, explain, speechText, playMoveSound, setSoundEnabled } = await import('../dist/coach.js')
const assert = (name, cond) => {
  if (!cond) throw new Error('FAIL: ' + name)
  console.log('ok -', name)
}
const book = {
  e4: ['B00', "King's Pawn Opening"],
  'e4 e5 Nf3 Nc6 Bb5 a6': ['C70', 'Ruy Lopez: Morphy Defense'],
  'e4 c5': ['B20', 'Sicilian Defense'],
}
assert('opening longest prefix', openingFor(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'], book).name === 'Ruy Lopez: Morphy Defense')
assert('opening sicilian', openingFor(['e4', 'c5', 'Nf3'], book).eco === 'B20')
assert('opening unknown', openingFor(['d4'], book) === null)

const games = [
  { moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4', result: '1-0' },
  { moves: 'e4 c5 Nf3 Nc6 Bb5 a6', result: '0-1' },
  { moves: 'e4 e5 Nf3 Nc6', result: '1/2-1/2' },
  { moves: 'd4 d5 c4', result: '1-0' },
]
const afterE4 = localBookMoves(['e4'], games)
assert('local book total', afterE4.total === 3)
assert('local book order', afterE4.moves[0].san === 'c5' && afterE4.moves[0].n === 2)
assert('local book outcomes', afterE4.moves[0].w === 1 && afterE4.moves[0].b === 1)
assert('local book after Nf3', localBookMoves(['e4', 'c5', 'Nf3'], games).moves.map((m) => m.san).join() === 'd6,Nc6')
assert('local book fen games skipped', localBookMoves([], [{ moves: 'e4 e5', result: '1-0', fen: 'x' }]).total === 0)

assert('speech knight capture check', speechText('Nxe5+') === 'Knight takes e 5 check')
assert('speech castle', speechText('O-O') === 'castle kingside')
assert('speech mate', speechText('Qh7#').includes('checkmate'))

const text = explain({
  move: { san: 'Nxe5+', color: 'w', piece: 'n', captured: 'p', from: 'f3', to: 'e5' },
  gradeLabel: 'Blunder', loss: 42, bestSan: 'd4', evalCp: -250, opening: { eco: 'C70', name: 'Ruy Lopez: Morphy Defense' },
})
assert('explain opening', text.includes('Ruy Lopez'))
assert('explain capture+check', text.includes('captures the pawn on e5') && text.includes('giving check'))
assert('explain best move', text.includes('prefers d 4'))
const notable = localBookGames(['e4', 'c5'], [{ ...games[0], white: 'A' }, { ...games[2], white: 'B' }, { ...games[1], white: 'C' }], 2)
assert('notable games capped', notable.length === 2 && notable[0].white === 'A')
playMoveSound({ san: 'Nxe5+', captured: 'p', flags: 'n' }) // must be a harmless no-op without window.AudioContext
setSoundEnabled(false)
playMoveSound({ san: 'e4', flags: '' })
console.log('\nAll coach tests passed.')
