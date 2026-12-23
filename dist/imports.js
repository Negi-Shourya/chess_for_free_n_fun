import { Chess } from './chess.js'

const finished = new Set(['1-0', '0-1', '1/2-1/2'])
const ongoing = 'Only completed games can be reviewed. Use a finished game or a PGN with its final result.'
const variants = 'Choose a standard chess game. Chess960 and other variants are unsupported.'
const rating = (n) => (Number.isFinite(+n) && +n > 0 ? +n : null)
const nameOr = (s, fallback) => (s && s !== '?' ? s : fallback)
const day = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10).replaceAll('-', '.') : '')
const san = /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/
const normalizeFen = (fen) => new Chess(fen.trim()).fen({ forceEnpassantSquare: true })

// Separate main lines without interpreting clock tags, analysis comments or nested variations as moves.
function* records(text) {
  let fields = Object.create(null),
    moves = [],
    depth = 0
  const tokens =
    /\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{[^}]*\}|;[^\n]*|^%[^\n]*|[()]|[^\s\[\]{}();]+|\S/gm
  for (const [token, key, value] of text.matchAll(tokens)) {
    if (token[0] === '{' || token[0] === ';' || token[0] === '%') continue
    if (token === '(') {
      depth++
      continue
    }
    if (token === ')') {
      if (--depth < 0) throw new Error('Unmatched PGN variation.')
      continue
    }
    if (depth) continue
    if (key) {
      if (moves.length) {
        yield { fields, moves }
        fields = Object.create(null)
        moves = []
      }
      fields[key.toLowerCase()] = value.replace(/\\(["\\])/g, '$1').trim()
      continue
    }
    const move = token
      .replace(/^\d+\.+|^\.\.\./, '')
      .replace(/\$\d+/g, '')
      .replace(/[!?]+$/, '')
      .replace(/^0-0(-0)?(?=[+#]?$)/, (t) => t.replaceAll('0', 'O'))
      .replace('½-½', '1/2-1/2')
    if (!move || /^e\.?p\.?$/i.test(move)) continue
    if (finished.has(move) || move === '*') {
      yield { fields, moves, result: move }
      fields = Object.create(null)
      moves = []
    } else moves.push(move)
  }
  if (depth) throw new Error('Unclosed PGN variation.')
  if (moves.length || Object.keys(fields).length) yield { fields, moves }
}

function fromPgn({ fields: h, moves, result }, checkMoves = true) {
  if (h.variant && !/^(standard|normal|chess|from ?position)$/i.test(h.variant)) throw new Error(variants)
  if (h.setup === '1' && !h.fen) throw new Error('Missing starting FEN in PGN.')
  if (result === '*' || h.result === '*') throw new Error(ongoing)
  if (result && finished.has(h.result) && h.result !== result)
    throw new Error('The PGN header and final score disagree.')
  result ||= h.result
  if (!moves.length) throw new Error('No moves were found. Paste the full PGN or a FEN position.')
  const fen = h.fen ? normalizeFen(h.fen) : undefined
  if (checkMoves || moves.some((m) => !san.test(m))) {
    try {
      const c = new Chess()
      c.loadPgn((fen ? '[SetUp "1"]\n[FEN "' + fen + '"]\n\n' : '') + moves.join(' '))
      moves = c.history()
      if (!moves.length || moves.includes('--')) throw new Error('Missing or invalid moves.')
      if (!result && c.isCheckmate()) result = c.turn() === 'w' ? '0-1' : '1-0'
      if (!result && c.isDraw()) result = '1/2-1/2'
    } catch {
      throw new Error('The PGN contains an invalid move. Check the move list and starting position.')
    }
  }
  if (!finished.has(result)) throw new Error(ongoing)
  return {
    white: nameOr(h.white, 'White'),
    black: nameOr(h.black, 'Black'),
    wr: rating(h.whiteelo),
    br: rating(h.blackelo),
    date: nameOr(h.utcdate, h.date || '').replace(/^\?+\.\?+\.\?+$/, ''),
    result,
    event: nameOr(h.event, 'Imported game'),
    moves: moves.join(' '),
    ...(fen ? { fen } : {}),
    source: 'PGN',
    id: localId(),
    ...(h.eco && /^[A-E]\d\d$/.test(h.eco) ? { eco: h.eco } : {}),
  }
}
let serial = 0
function localId() {
  return 'local-' + Date.now().toString(36) + '-' + ++serial
}

export function parseGames(text) {
  const raw = String(text || '')
    .trim()
    .replace(/\r\n?/g, '\n')
  if (!raw) throw new Error('Paste a PGN game or FEN position first.')
  if (/^(?:[1-8prnbqk]+\/){7}[1-8prnbqk]+\s/i.test(raw)) {
    return [
      {
        white: 'White',
        black: 'Black',
        wr: null,
        br: null,
        date: '',
        result: '*',
        event: 'Custom position',
        moves: '',
        fen: normalizeFen(raw),
        source: 'FEN',
        id: localId(),
      },
    ]
  }
  const games = []
  let issue
  for (const record of records(raw)) {
    try {
      games.push(fromPgn(record))
    } catch (e) {
      issue ||= e
    }
  }
  if (!games.length) throw issue || new Error('No completed games found. Check your PGN.')
  return games
}

// Serialize public archive requests, including simultaneous imports. Honor per-provider cooldowns.
let queue = Promise.resolve()
const cooldown = new Map()
function request(url, signal, notFound, ndjson = false) {
  const host = url.startsWith('https://lichess.org/') ? 'Lichess' : 'Chess.com'
  const job = queue.then(async () => {
    signal?.throwIfAborted()
    if (cooldown.get(host) > Date.now())
      throw new Error(host + ' is rate limiting requests. Please wait a minute.')
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout(abort, 45000)
    signal?.addEventListener('abort', abort, { once: true })
    try {
      let res, body
      try {
        res = await fetch(url, {
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          headers: { Accept: ndjson ? 'application/x-ndjson' : 'application/json' },
        })
        body = await res.text()
      } catch {
        signal?.throwIfAborted()
        throw new Error('Could not reach ' + host + '. Check your connection or import a PGN instead.')
      }
      if (res.status === 429) {
        const seconds = Math.max(60, Number(res.headers.get('Retry-After')) || 0)
        cooldown.set(host, Date.now() + seconds * 1000)
        throw new Error(host + ' limited requests. Wait ' + Math.ceil(seconds / 60) + ' min before retrying.')
      }
      if (res.status === 404 || res.status === 410) throw new Error(notFound)
      if (!res.ok)
        throw new Error(host + ' could not provide this game data (' + res.status + '). Try importing a PGN.')
      try {
        return ndjson
          ? body
              .split(/\r?\n/)
              .filter((l) => l.trim())
              .map((l) => JSON.parse(l))
          : JSON.parse(body)
      } catch {
        throw new Error(host + ' returned an incomplete archive. Try again or import a PGN.')
      }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  })
  queue = job.catch(() => {})
  return job
}
function player(username) {
  const s = String(username || '')
    .trim()
    .replace(/^@/, '')
  if (!/^[a-z0-9_-]{1,50}$/i.test(s))
    throw new Error('Enter an exact player username, without spaces or a profile link.')
  return s.toLowerCase()
}
function lichessGame(g) {
  if (!['standard', 'fromPosition'].includes(g.variant)) throw new Error(variants)
  if (
    ![
      'mate',
      'resign',
      'stalemate',
      'timeout',
      'draw',
      'outoftime',
      'cheat',
      'unknownFinish',
      'insufficientMaterialClaim',
    ].includes(g.status) ||
    !g.moves?.trim()
  )
    throw new Error(ongoing)
  const { white, black } = g.players
  const who = (p) => p.user?.name || p.name || (p.aiLevel ? 'Stockfish ' + p.aiLevel : 'Anonymous')
  const label = g.speed ? g.speed[0].toUpperCase() + g.speed.slice(1) : 'Chess'
  return {
    white: who(white),
    black: who(black),
    wr: rating(white.rating),
    br: rating(black.rating),
    date: day(g.createdAt),
    result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2',
    event: g.arenaTour?.name || g.swissTour?.name || (g.rated ? 'Rated ' : 'Casual ') + label,
    moves: g.moves.trim().replace(/\s+/g, ' '),
    ...(g.initialFen && g.initialFen !== 'startpos' ? { fen: normalizeFen(g.initialFen) } : {}),
    source: 'Lichess',
    id: g.id,
    ...(g.opening?.eco ? { eco: g.opening.eco } : {}),
  }
}
function chessLink(path) {
  const m = path.match(
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:analysis\/)?(?:game\/(live|daily)\/|(live|daily)\/game\/|game\/)(\d+)(?:\/|$)/i,
  )
  return m ? { kind: (m[1] || m[2] || '').toLowerCase(), id: m[3] } : null
}
function chessGame(raw) {
  if (raw.rules && raw.rules !== 'chess') throw new Error(variants)
  if (!raw.pgn || !raw.end_time) throw new Error(ongoing)
  const pgn = records(raw.pgn).next().value
  if (!pgn) throw new Error('This archive has no PGN moves.')
  const item = fromPgn(pgn, false)
  return {
    ...item,
    white: raw.white?.username || item.white,
    black: raw.black?.username || item.black,
    wr: rating(raw.white?.rating) || item.wr,
    br: rating(raw.black?.rating) || item.br,
    date: item.date || day(raw.end_time * 1000),
    source: 'Chess.com',
    id: raw.url || item.id,
  }
}
const ccBase = 'https://api.chess.com/pub/player/'
const noUser = 'Player unavailable. Check the platform and exact username, or try importing a PGN.'
async function months(user, signal) {
  const info = await request(ccBase + user + '/games/archives', signal, noUser)
  if (!Array.isArray(info?.archives)) throw new Error('No public Chess.com archives were returned.')
  // Keep only dates. Never follow arbitrary URLs in an API response or cursor.
  return [
    ...new Set(
      info.archives.map((u) => u.match(/\/games\/(\d{4}\/(?:0[1-9]|1[0-2]))\/?$/)?.[1]).filter(Boolean),
    ),
  ]
    .sort()
    .reverse()
}
async function month(user, date, signal) {
  if (!/^\d{4}\/(?:0[1-9]|1[0-2])$/.test(date)) throw new Error('Invalid archive month.')
  const data = await request(
    ccBase + user + '/games/' + date,
    signal,
    'Chess.com could not find this month. Try a refreshed search.',
  )
  if (!Array.isArray(data.games)) throw new Error('Chess.com returned an unreadable game list.')
  return data.games
}
function converted(data, convert) {
  const games = []
  for (const row of data) {
    try {
      games.push(convert(row))
    } catch {
      /* Unsupported variants and unfinished records are excluded. */
    }
  }
  return games
}

export async function playerGames(platform, username, cursor = null, signal) {
  const user = player(username)
  if (platform === 'lichess') {
    const p = new URLSearchParams({
      max: '100',
      finished: 'true',
      ongoing: 'false',
      moves: 'true',
      clocks: 'false',
      evals: 'false',
      opening: 'true',
      sort: 'dateDesc',
    })
    if (cursor) p.set('until', String(cursor))
    const rows = await request('https://lichess.org/api/games/user/' + user + '?' + p, signal, noUser, true)
    const end = rows.at(-1)?.createdAt
    const next = rows.length === 100 && Number.isFinite(end) && (!cursor || end <= cursor) ? end - 1 : null
    return { games: converted(rows, lichessGame), cursor: next }
  }
  if (platform !== 'chess.com') throw new Error('Choose Chess.com or Lichess.')
  const dates = cursor || (await months(user, signal))
  let i = 0
  while (i < dates.length) {
    const rows = await month(user, dates[i++], signal)
    const games = converted(
      rows.sort((a, b) => b.end_time - a.end_time),
      chessGame,
    )
    if (games.length) return { games, cursor: i < dates.length ? dates.slice(i) : null }
  }
  return { games: [], cursor: null }
}

export async function importLink(url, username = '', onProgress = () => {}, signal) {
  const input = String(url || '').trim()
  const bad = 'Paste a completed game link from Lichess or Chess.com.'
  let link
  try {
    link = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input)
  } catch {
    throw new Error(bad)
  }
  const host = link.hostname.replace(/^www\./, '')
  if (host === 'lichess.org') {
    // A 12-character player link has a private suffix. Send only the public eight-character game ID.
    const match = link.pathname.match(
      /^\/(?:game\/(?:export\/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\.pgn)?(?:\/|$)/,
    )
    if (!match) throw new Error('Use a Lichess game URL such as lichess.org/787zsVup.')
    onProgress('Loading the Lichess game…')
    const data = await request(
      'https://lichess.org/game/export/' + match[1] + '?moves=true&clocks=false&evals=false&opening=true',
      signal,
      'Lichess could not find this public game. Check the link or import its PGN.',
    )
    return lichessGame(data)
  }
  if (host !== 'chess.com') throw new Error(bad)
  const target = chessLink(link.pathname)
  if (!target) throw new Error('Use a Chess.com live or daily game link, or paste its PGN.')
  if (!username.trim())
    throw new Error(
      'Enter either player’s username so Chess_for_free_n_fun can find the game in Chess.com’s public archives.',
    )
  const user = player(username)
  onProgress('Loading Chess.com archives…')
  const dates = await months(user, signal)
  for (const [i, date] of dates.entries()) {
    onProgress('Checking ' + date + ' · ' + (i + 1) + ' of ' + dates.length + ' months')
    const rows = await month(user, date, signal)
    const found = rows.find((r) => {
      const item = chessLink(String(r.url || '').replace(/^https?:\/\/(?:www\.)?chess\.com/i, ''))
      return item && item.id === target.id && (!target.kind || target.kind === item.kind)
    })
    if (found) return chessGame(found)
  }
  throw new Error(
    'This completed game was not found in that player’s public archive. Verify the username, allow time for a recent game to appear, or paste the PGN.',
  )
}
