import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Chess } from '../dist/chess.js'
import { grade, replay, pv } from '../dist/engine.js'
const data = (name) => JSON.parse(readFileSync(new URL('../dist/' + name + '.json', import.meta.url), 'utf8'))
const example = data('feature'),
  positions = replay(example)
assert.equal(example.evals.length, 88)
assert.equal(grade(positions, example).grades[47].type, 0)
assert.equal(grade(positions, example).grades[43].type, 2)
assert.equal(grade(positions, example).grades[15].type, 2)
example.lines.forEach((lines, i) =>
  lines.forEach(([, line]) => assert.equal(pv(positions.positions[i], line).length, line.split(' ').length)),
)
const games = data('games')
assert.equal(games.length, 2200)
assert.equal(
  games.reduce((a, g) => a + g.evals.length, 0),
  194037,
)
assert(games.every((g) => g.evals.length === g.moves.split(' ').length + 1))
const puzzles = data('puzzles')
assert.equal(new Set(puzzles.map((t) => t[0])).size, 10000)
let count = 0
for (const [min, max, n, size] of [
  [0, 1000, 2500, 500],
  [1000, 1500, 2500, 250],
  [1500, 2000, 2000, 250],
  [2000, 2500, 2000, 250],
  [2500, 10000, 1000, 250],
]) {
  const band = puzzles.filter((t) => t[3] >= min && t[3] < max)
  assert.equal(band.length, n)
  for (let i = 0; i < n; i += size) {
    const group = band.slice(i, i + size)
    assert.equal(group.filter((t) => t[1].includes(' b ')).length, size / 2)
    for (const [id, fen, line] of group) {
      const c = new Chess(fen)
      for (const move of line.split(' ')) {
        assert.equal(c.move(move).lan, move, id)
        count++
      }
    }
  }
}
assert.equal(count, 54072)
console.log(
  'PASS: featured game, all featured lines, archive lengths, 10000 unique puzzles, 54072 legal half-moves',
)
