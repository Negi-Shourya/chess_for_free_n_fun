// Exercise both adapter modes. The fetch mock never makes any external requests.
import assert from 'node:assert/strict'
import { readFile, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const temp = await mkdtemp(join(tmpdir(), 'chesslens-test-'))
const originalFetch = globalThis.fetch
const sample = { white: 'Garry Kasparov', black: 'Veselin Topalov' }
const tuple = ['01234', 'fen', 'moves', 1234, 'themes']
try {
  await writeFile(join(temp, 'package.json'), '{"type":"module"}')
  for (const enabled of [false, true]) {
    const folder = join(temp, String(enabled))
    await mkdir(folder)
    await writeFile(join(folder, 'cloud.js'), await readFile(new URL('../dist/cloud.js', import.meta.url)))
    const key = enabled ? 'sb_publishable_mock' : ''
    await writeFile(
      join(folder, 'config.js'),
      "export const SUPABASE_URL = 'https://test.supabase.co', SUPABASE_PUBLISHABLE_KEY = '" + key + "'",
    )
    // Different directory per config to isolate ESM module state.
    const cloud = await import(pathToFileURL(join(folder, 'cloud.js')).href)
    assert.equal(cloud.configured, enabled)
    let written = null
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      const path = url.pathname
      if (!enabled) {
        assert.equal(url.protocol, 'file:')
        return Response.json(path.endsWith('/games.json') ? [sample] : [tuple])
      }
      assert.equal(url.origin, 'https://test.supabase.co')
      assert.equal(init.headers.apikey, key)
      if (path.endsWith('/cl_games') || path.endsWith('/cl_puzzles')) {
        assert(!init.headers.Authorization)
        if (path.endsWith('/cl_games')) {
          assert.equal(url.searchParams.get('players'), 'ilike.*Kasparov*')
          return Response.json([{ game: sample }])
        }
        assert.equal(url.searchParams.get('and'), '(rating.gte.1000,rating.lt.1500)')
        return Response.json([{ id: tuple[0], fen: 'fen', moves: 'moves', rating: 1234, themes: 'themes' }])
      }
      if (path.endsWith('/token'))
        return Response.json({ access_token: 'test-user-token', user: { email: 'a@test.invalid', id: 'a' } })
      if (path.endsWith('/signup')) return Response.json({ id: 'a' })
      assert.equal(init.headers.Authorization, 'Bearer test-user-token')
      if (init.method === 'POST') {
        written = JSON.parse(init.body)
        return new Response(null, { status: 204 })
      }
      assert.equal(url.searchParams.get('user_id'), 'eq.a')
      if (path.endsWith('/cl_reviews')) return Response.json([{ game: sample }])
      if (path.endsWith('/cl_progress')) {
        const start = Number(url.searchParams.get('offset'))
        return Response.json(
          Array.from({ length: start === 0 ? 500 : 1 }, (_, i) => ({ puzzle_id: String(start + i) })),
        )
      }
      throw Error('Unexpected route')
    }
    assert.deepEqual(await cloud.searchMasters('Kasparov'), [sample])
    assert.deepEqual(await cloud.getPuzzles(1000, 1500), [tuple])
    await assert.rejects(cloud.loadReview('test'))
    if (!enabled) {
      await assert.rejects(cloud.signIn('a@test.invalid', 'test'))
      continue
    }
    assert.equal(await cloud.signUp('a@test.invalid', 'test'), null)
    assert.equal(await cloud.signIn('a@test.invalid', 'test'), 'a@test.invalid')
    await cloud.saveReview('one', sample)
    assert.deepEqual(written, { id: 'one', game: sample, user_id: 'a' })
    assert.deepEqual(await cloud.loadReview('one'), sample)
    await cloud.markSolved('01234')
    assert.deepEqual(written, { puzzle_id: '01234', user_id: 'a' })
    assert.equal((await cloud.solvedIds()).length, 501)
    await cloud.signOut()
    assert.equal(cloud.userEmail(), null)
  }
  console.log('PASS: local fallback, mocked REST reads, auth, saved games and paginated progress')
} finally {
  globalThis.fetch = originalFetch
  await rm(temp, { recursive: true, force: true })
}
