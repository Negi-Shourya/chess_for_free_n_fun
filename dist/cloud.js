// Browser-only Supabase adapter. No privileged keys or server credentials.
import { SUPABASE_URL as url, SUPABASE_PUBLISHABLE_KEY as key } from './config.js'

export const configured =
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)

const files = new Map()
function bundled(name) {
  if (!files.has(name))
    files.set(
      name,
      fetch(new URL('./' + name + '.json', import.meta.url))
        .then(async (response) => {
          if (!response.ok) throw Error('Could not load ' + name)
          return response.json()
        })
        .catch((error) => {
          files.delete(name)
          throw error
        }),
    )
  return files.get(name)
}

let session = null,
  refreshing = null
export const userEmail = () => session?.user?.email || null

async function request(route, { body, token, prefer } = {}) {
  if (!configured) throw Error('Cloud sync has not been enabled.')
  const headers = { apikey: key, Accept: 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (body) headers['Content-Type'] = 'application/json'
  if (prefer) headers.Prefer = prefer
  const res = await fetch(url + route, {
    headers,
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
  })
  const text = await res.text()
  let result
  if (text) {
    try {
      result = JSON.parse(text)
    } catch {
      throw Error('Unexpected cloud response (' + res.status + ').')
    }
  }
  if (!res.ok) {
    const msg = route.startsWith('/auth/') && (result?.msg || result?.error_description || result?.message)
    const error = Error(msg || 'Cloud request failed (' + res.status + ').')
    error.status = res.status
    throw error
  }
  return result
}

// Keep credentials in memory. A reload ends the local session.
function establish(data) {
  if (!data?.access_token || !data?.user?.id) throw Error('Could not start a session.')
  session = {
    user: data.user,
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires: Date.now() + (data.expires_in || 3600) * 1000,
  }
  return userEmail()
}
export async function signIn(email, password) {
  return establish(await request('/auth/v1/token?grant_type=password', { body: { email, password } }))
}
export async function signUp(email, password) {
  const data = await request('/auth/v1/signup', { body: { email, password } })
  return data?.access_token ? establish(data) : null
}
export async function signOut() {
  const prior = session
  session = null
  refreshing = null
  if (prior) await request('/auth/v1/logout?scope=local', { token: prior.access_token, body: {} })
}
async function account() {
  const prior = session
  if (!prior) throw Error('Please sign in first.')
  if (Date.now() < prior.expires - 60000) return prior
  if (!refreshing) {
    const job = request('/auth/v1/token?grant_type=refresh_token', {
      body: { refresh_token: prior.refresh_token },
    })
      .then((data) => {
        if (prior !== session || data?.user?.id !== prior.user.id) throw Error('Session changed.')
        establish(data)
        return session
      })
      .catch((error) => {
        if (prior === session && [400, 401, 403].includes(error.status)) session = null
        throw error
      })
      .finally(() => {
        if (refreshing === job) refreshing = null
      })
    refreshing = job
  }
  return refreshing
}

const route = (table, params) => '/rest/v1/cl_' + table + '?' + new URLSearchParams(params)
function page(offset, limit) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1)
    throw Error('Invalid page.')
  return { offset, limit }
}
// Keep individual responses small even when the caller asks for a whole stage.
async function readPage(table, params, offset, limit, token) {
  const rows = []
  while (rows.length < limit) {
    const size = Math.min(limit - rows.length, 500)
    const chunk = await request(route(table, { ...params, ...page(offset + rows.length, size) }), { token })
    if (!chunk.length) break
    rows.push(...chunk)
    if (chunk.length < size) break
  }
  return rows
}
export async function searchMasters(query = '', offset = 0, limit = 50) {
  page(offset, limit)
  const q = String(query)
    .trim()
    .slice(0, 150)
    .replace(/[\\%_*]/g, '')
  if (!configured)
    return (await bundled('games'))
      .filter((g) => (g.white + ' ' + g.black).toLowerCase().includes(q.toLowerCase()))
      .slice(offset, offset + limit)
  const params = { select: 'game', order: 'ordinal.asc,id.asc' }
  if (q) params.players = 'ilike.*' + q + '*'
  return (await readPage('games', params, offset, limit)).map((r) => r.game)
}
export async function getPuzzles(minRating = 0, maxRating = 10000, offset = 0, limit = 500) {
  page(offset, limit)
  if (maxRating === Infinity) maxRating = 10000
  if (![minRating, maxRating].every(Number.isInteger)) throw Error('Invalid rating range.')
  if (!configured)
    return (await bundled('puzzles'))
      .filter((p) => p[3] >= minRating && p[3] < maxRating)
      .slice(offset, offset + limit)
  return (
    await readPage(
      'puzzles',
      {
        select: 'id,fen,moves,rating,themes',
        order: 'ordinal.asc,id.asc',
        and: '(rating.gte.' + minRating + ',rating.lt.' + maxRating + ')',
      },
      offset,
      limit,
    )
  ).map((p) => [p.id, p.fen, p.moves, p.rating, p.themes])
}

async function save(table, conflict, payload, mode) {
  const { user, access_token } = await account()
  await request(route(table, { on_conflict: 'user_id,' + conflict }), {
    token: access_token,
    body: { ...payload, user_id: user.id },
    prefer: 'resolution=' + mode + '-duplicates,return=minimal',
  })
}
export async function saveReview(id, game) {
  await save('reviews', 'id', { id: String(id), game }, 'merge')
}
export async function markSolved(puzzleId) {
  await save('progress', 'puzzle_id', { puzzle_id: puzzleId }, 'ignore')
}
async function mine(table, params, offset, limit) {
  page(offset, limit)
  const { user, access_token } = await account()
  const rows = await readPage(table, { ...params, user_id: 'eq.' + user.id }, offset, limit, access_token)
  if (user.id !== session?.user?.id) throw Error('Session changed.')
  return rows
}
export async function loadReview(id) {
  return (await mine('reviews', { select: 'game', id: 'eq.' + String(id) }, 0, 1))[0]?.game ?? null
}
export async function listReviews(offset = 0, limit = 50) {
  return mine(
    'reviews',
    { select: 'id,white,black,updated_at', order: 'updated_at.desc,id.asc' },
    offset,
    limit,
  )
}
export async function solvedIds() {
  return (
    await mine('progress', { select: 'puzzle_id', order: 'puzzle_id.asc' }, 0, Number.MAX_SAFE_INTEGER)
  ).map((p) => p.puzzle_id)
}
