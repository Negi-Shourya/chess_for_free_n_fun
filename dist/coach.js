// Coach: opening book (local + Lichess explorer), plain-English explanations,
// and optional voice (speech synthesis / recognition). Pure helpers are
// importable in Node for tests; browser APIs are touched only when called.
import { get, set } from './ui.js'

export const pieceName = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }

// Longest-prefix opening lookup. `book` maps "e4 e5 Nf3" -> [ECO, name].
export function openingFor(seq, book = {}) {
  for (let i = Math.min(seq.length, 60); i > 0; i--) {
    const hit = book[seq.slice(0, i).join(' ')]
    if (hit) return { eco: hit[0], name: hit[1], ply: i }
  }
  return null
}

// Count book replies after `seq` (SANs) in a list of master games.
// Returns [{san, n, w, d, b}] sorted by frequency; w/d/b are from White's
// perspective, as stored in each game's final result.
export function localBookMoves(seq, games = []) {
  const key = seq.join(' ')
  const counts = new Map()
  let total = 0
  for (const game of games) {
    if (game.fen) continue // book keys assume the standard start position
    const moves = (game.moves || '').trim().split(/\s+/).filter(Boolean)
    if (moves.length <= seq.length) continue
    if (key && moves.slice(0, seq.length).join(' ') !== key) continue
    const san = moves[seq.length]
    const row = counts.get(san) || { san, n: 0, w: 0, d: 0, b: 0 }
    row.n++
    if (game.result === '1-0') row.w++
    else if (game.result === '0-1') row.b++
    else if (game.result === '1/2-1/2') row.d++
    counts.set(san, row)
    total++
  }
  return { total, moves: [...counts.values()].sort((a, b) => b.n - a.n) }
}

// Make SAN pronounceable: "Nxe5+" -> "Knight takes e5, check".
export function speechText(san = '') {
  return String(san)
    .replace('O-O-O', 'castle queenside')
    .replace('O-O', 'castle kingside')
    .replace(/x/g, ' takes ')
    .replace(/\+/g, ' check')
    .replace(/#/g, ' checkmate')
    .replace(/=Q/g, ' queens')
    .replace(/=R/g, ' rooks')
    .replace(/=B/g, ' bishops')
    .replace(/=N/g, ' knights')
    .replace(/^([NBRQK])/, (m) => ({ N: 'Knight', B: 'Bishop', R: 'Rook', Q: 'Queen', K: 'King' })[m] + ' ')
    .replace(/([a-h][1-8])/g, (m) => m[0] + ' ' + m[1])
    .replace(/\s+/g, ' ')
    .trim()
}

// Plain-English verdict for the position / last move. `ctx` fields are all
// optional: {move (verbose chess.js move), gradeLabel, loss, bestSan,
// evalCp (White perspective), line (SANs), opening, mate}.
export function explain(ctx = {}) {
  const out = []
  const { move, gradeLabel, loss, bestSan, evalCp, line, opening } = ctx
  if (opening?.name)
    out.push(`Opening: ${opening.name}${opening.eco ? ` (${opening.eco})` : ''}.`)
  if (move) {
    const who = move.color === 'w' ? 'White' : 'Black'
    const parts = []
    if (move.captured) parts.push(`captures the ${pieceName[move.captured]} on ${move.to}`)
    else if (move.piece === 'k' && Math.abs(move.from.charCodeAt(0) - move.to.charCodeAt(0)) > 1)
      parts.push('castles')
    else if (move.promotion) parts.push(`promotes to a ${pieceName[move.promotion]} on ${move.to}`)
    else parts.push(`moves the ${pieceName[move.piece]} to ${move.to}`)
    let sentence = `${who} played ${move.san}, ${parts.join(' ')}`
    if (move.san.endsWith('#')) sentence += ' — checkmate'
    else if (move.san.endsWith('+')) sentence += ', giving check'
    out.push(sentence + '.')
  }
  if (gradeLabel && loss != null && bestSan && move?.san !== bestSan) {
    out.push(
      loss >= 19
        ? `That was a blunder — it throws away about ${loss.toFixed(0)} points of winning chance. The engine prefers ${speechText(bestSan)}.`
        : loss >= 9
          ? `A mistake. Better was ${speechText(bestSan)}.`
          : loss >= 4
            ? `An inaccuracy. ${speechText(bestSan)} was stronger.`
            : `Close enough — ${speechText(bestSan)} scored about the same.`,
    )
  } else if (bestSan && !move)
    out.push(`Best move here is ${speechText(bestSan)}.`)
  if (evalCp != null) {
    const a = Math.abs(evalCp)
    const lead = evalCp > 0 ? 'White is better' : evalCp < 0 ? 'Black is better' : 'The position is level'
    const detail =
      a >= 99000
        ? `, with a forced mate in ${100000 - a} for ${evalCp > 0 ? 'White' : 'Black'}`
        : a < 25
          ? ', essentially equal'
          : a < 100
            ? ` by about ${(a / 100).toFixed(1)} pawns`
            : a < 350
              ? ` — a clear edge of about ${(a / 100).toFixed(1)} pawns`
              : ` — winning territory, about ${(a / 100).toFixed(2)} pawns`
    out.push(lead + detail + '.')
  }
  if (line?.length > 1)
    out.push(`The main line runs ${line.slice(0, 6).map(speechText).join(', ')}.`)
  return out.join(' ')
}

// Games in the bundled collection that reach `seq` — shown under the book
// moves as notable games (chess.com explorer style). Clicking one opens it.
export function localBookGames(seq, games = [], cap = 4) {
  const key = seq.join(' ')
  const out = []
  for (const game of games) {
    if (game.fen) continue
    const moves = (game.moves || '').trim().split(/\s+/).filter(Boolean)
    if (moves.length < seq.length) continue
    if (key && moves.slice(0, seq.length).join(' ') !== key) continue
    out.push(game)
    if (out.length >= cap) break
  }
  return out
}

// ---- move sounds (synthesised, no audio files) -----------------------------
let soundOn = true
try {
  soundOn = get('sound', true) !== false
} catch {}
export const soundEnabled = () => soundOn
export function setSoundEnabled(on) {
  soundOn = !!on
  try {
    set('sound', soundOn)
  } catch {}
  return soundOn
}
let actx = null
function audio() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!actx) actx = new AC()
  if (actx.state === 'suspended') actx.resume().catch(() => {})
  return actx
}
function thock(at, freq, gain, dur = 0.09) {
  const ctx = audio()
  if (!ctx) return
  const t = ctx.currentTime + at
  const osc = ctx.createOscillator(),
    g = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(freq, t)
  osc.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.45), t + dur)
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  osc.connect(g).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + dur)
  // Short filtered noise click layered on top, like a piece hitting wood.
  const len = Math.floor(ctx.sampleRate * 0.045)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
  const src = ctx.createBufferSource()
  src.buffer = buf
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 1600
  bp.Q.value = 0.8
  const ng = ctx.createGain()
  ng.gain.value = gain * 0.7
  src.connect(bp).connect(ng).connect(ctx.destination)
  src.start(t)
}
function ping(at, freq = 880) {
  const ctx = audio()
  if (!ctx) return
  const t = ctx.currentTime + at
  const osc = ctx.createOscillator(),
    g = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  g.gain.setValueAtTime(0.12, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
  osc.connect(g).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.24)
}
// `move` is a verbose chess.js move ({san, captured, promotion, flags, ...}).
export function playMoveSound(move, { quiet = false } = {}) {
  if (!soundOn || !move) return
  const vol = quiet ? 0.5 : 1
  if (move.san?.endsWith('#')) {
    thock(0, 200, 0.5 * vol)
    ping(0.05, 660)
    ping(0.18, 440)
  } else if (move.promotion) {
    thock(0, 220, 0.4 * vol)
    ping(0.02, 660)
    ping(0.12, 990)
  } else if (move.san?.endsWith('+')) {
    thock(0, move.captured ? 300 : 210, (move.captured ? 0.55 : 0.4) * vol)
    ping(0.03, 880)
  } else if (move.flags?.includes('k') || move.flags?.includes('q')) {
    thock(0, 190, 0.38 * vol)
    thock(0.1, 190, 0.38 * vol)
  } else if (move.captured) {
    thock(0, 300, 0.55 * vol, 0.11)
  } else {
    thock(0, 200, 0.4 * vol)
  }
}
export function playIllegalSound() {
  if (!soundOn) return
  thock(0, 110, 0.3, 0.14)
}

// ---- voice (Web Speech API; no-op where unsupported) ----------------------
const supported = typeof window !== 'undefined' && 'speechSynthesis' in window
export const voiceSupported = supported
let voiceOn = false
try {
  voiceOn = !!get('voice', false)
} catch {}
export const voiceEnabled = () => voiceOn
export function setVoiceEnabled(on) {
  voiceOn = !!on
  try {
    set('voice', voiceOn)
  } catch {}
  if (!voiceOn) stopVoice()
  return voiceOn
}
export function stopVoice() {
  if (supported) window.speechSynthesis.cancel()
}
let voicePref = 'male'
try {
  voicePref = get('coachVoice', 'male')
} catch {}
export const coachVoicePref = () => voicePref
export function setCoachVoice(pref) {
  voicePref = pref === 'female' ? 'female' : 'male'
  try {
    set('coachVoice', voicePref)
  } catch {}
  return voicePref
}
const MALE_NAMES = /david|daniel|guy|christopher|roger|arthur|brian|george|ryan|eric|male|fred|alex|thomas|william|jorge|diego/i
const FEMALE_NAMES = /zira|samantha|aria|jenny|emma|susan|hazel|female|serena|catherine|joana|luciana|google us english/i
export function pickVoice(pref = voicePref) {
  if (!supported) return null
  const en = window.speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang))
  const all = en.length ? en : window.speechSynthesis.getVoices()
  if (pref === 'female')
    return all.find((v) => FEMALE_NAMES.test(v.name))?.voiceURI ? all.find((v) => FEMALE_NAMES.test(v.name)) : all[0]
  return (
    all.find((v) => MALE_NAMES.test(v.name)) ||
    all.find((v) => !FEMALE_NAMES.test(v.name)) ||
    all[0] ||
    null
  )
}
if (supported) window.speechSynthesis.addEventListener?.('voiceschanged', () => pickVoice())
export function speak(text, { force = false } = {}) {
  if (!supported || (!voiceOn && !force) || !text) return false
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(String(text).slice(0, 600))
  u.rate = 1.0
  u.pitch = voicePref === 'female' ? 1.05 : 0.82
  const voice = pickVoice()
  if (voice) u.voice = voice
  window.speechSynthesis.speak(u)
  return true
}

const recogSupported = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
export const listenSupported = !!recogSupported
// One-shot voice command. `onText` gets the transcript (lower-cased).
export function listen(onText, onError) {
  if (!recogSupported) return false
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition
  const rec = new Rec()
  rec.lang = 'en-US'
  rec.interimResults = false
  rec.maxAlternatives = 1
  rec.onresult = (e) => onText(e.results?.[0]?.[0]?.transcript || '')
  rec.onerror = () => onError?.()
  rec.onend = () => {}
  try {
    rec.start()
    return true
  } catch {
    return false
  }
}
