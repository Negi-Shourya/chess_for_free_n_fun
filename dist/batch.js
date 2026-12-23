import { Engine, analyse, replay, grade } from './engine.js'
import { main, esc, icon, b, toast, depths, get, set } from './ui.js'

const size = 12
const workers = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 3) - 1))
let depth = Number(get('batchDepth', 8)),
  page = 0,
  run = null,
  tickTimer
let serial = 0,
  rows = [],
  storageError = false,
  restored = false
const keys = new Set()
const keyOf = (g) => JSON.stringify([g.white, g.black, g.date, g.fen, g.moves])
const active = () => location.hash === '#batch' && main.querySelector('.batch')
const completed = () => rows.filter((r) => r.status === 'done')
const count = (status) => rows.reduce((n, r) => n + (r.status === status), 0)

// Rows are keyed by the original score sheet. Incomplete games restart from move one.
let db
const ready = new Promise((resolve) => {
  function unavailable() {
    storageError = true
    resolve()
  }
  try {
    const request = indexedDB.open('chesslens-batch', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('games', { keyPath: 'key' })
    request.onerror = request.onblocked = unavailable
    request.onsuccess = () => {
      if (storageError) {
        request.result.close()
        return
      }
      db = request.result
      db.onversionchange = () => {
        db.close()
        db = null
        storageError = true
        refresh()
      }
      const read = db.transaction('games').objectStore('games').getAll()
      read.onerror = unavailable
      read.onsuccess = () => {
        const earlier = []
        for (const row of read.result.sort((a, b) => a.order - b.order)) {
          const pending = rows.find((r) => r.key === row.key)
          if (pending) {
            Object.assign(pending, row)
            continue
          }
          keys.add(row.key)
          earlier.push({ ...row, id: ++serial })
        }
        rows = earlier.concat(rows)
        resolve()
      }
    }
  } catch {
    unavailable()
  }
}).then(() => {
  restored = true
  refresh()
})

async function persist(changes, remove = false) {
  await ready
  if (!db) return
  try {
    const tx = db.transaction('games', 'readwrite')
    tx.onabort = () => {
      storageError = true
      refresh()
    }
    const table = tx.objectStore('games')
    for (const { game, key, status, stats, order, message } of changes) {
      if (remove) table.delete(key)
      else table.put({ game, key, status: status === 'working' ? 'waiting' : status, stats, order, message })
    }
  } catch {
    storageError = true
    refresh()
  }
}

export function addBatch(games) {
  const added = []
  for (const game of games) {
    if (!game?.moves || game.result === '*') continue
    const key = keyOf(game)
    if (keys.has(key)) continue
    keys.add(key)
    const row = { game, key, id: ++serial, status: 'waiting', order: Date.now() + serial / 100000 }
    added.push(row)
    rows.push(row)
  }
  if (added.length) {
    persist(added)
    page = Math.floor((rows.length - added.length) / size)
    refresh()
  } else toast('No new completed games to queue.')
  return added.length
}

function refresh() {
  if (active()) renderBatch()
}

function progress() {
  if (!active()) return
  const done = count('done')
  let partial = 0
  for (const row of rows)
    if (row.status === 'working') {
      partial += row.fraction || 0
      const el = main.querySelector('#job' + row.id)
      if (el) el.textContent = Math.round((row.fraction || 0) * 100) + '%'
    }
  const bar = main.querySelector('.batch progress')
  if (bar) bar.value = done + partial
}

async function lane(job) {
  let engine
  try {
    while (job === run) {
      const row = rows.find((r) => r.status === 'waiting')
      if (!row) break
      row.status = 'working'
      row.fraction = 0
      refresh()
      try {
        if (!engine) {
          engine = new Engine()
          job.engines.add(engine)
          await engine.ready
        }
        if (job !== run) break
        const result = await analyse(engine, row.game, job.depth, (n, total) => {
          if (job !== run) return
          row.fraction = n / total
          if (!tickTimer)
            tickTimer = setTimeout(() => {
              tickTimer = null
              progress()
            }, 160)
        })
        if (job !== run) break
        const { accuracy, bins } = grade(replay(result), result)
        row.stats = { accuracy, blunders: bins[0][7] + bins[1][7], mistakes: bins[0][6] + bins[1][6] }
        row.game = result
        row.status = 'done'
        persist([row])
      } catch (err) {
        if (job !== run) break
        row.status = 'failed'
        row.message = err.message || 'Analysis failed.'
        persist([row])
        if (!engine || engine.closed) break
      }
      refresh()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  } finally {
    engine?.close()
    job.engines.delete(engine)
  }
}

async function start() {
  await ready
  if (run || !count('waiting')) return
  const job = (run = { depth, engines: new Set() })
  const n = Math.min(count('waiting'), workers)
  try {
    await Promise.all(Array.from({ length: n }, () => lane(job)))
  } finally {
    if (run === job) {
      run = null
      refresh()
      toast(
        count('failed') ? 'Some games need attention. Check the batch queue.' : 'Batch analysis complete.',
      )
    }
  }
}

function cancel() {
  const job = run
  if (!job) return
  run = null
  for (const engine of job.engines) engine.close()
  for (const row of rows) if (row.status === 'working') row.status = 'waiting'
  refresh()
  toast('Stopped. Completed reviews are still available.')
}

function exportFile(format) {
  const done = completed()
  if (!done.length) return
  const cell = (value) => {
    let s = String(value ?? '')
    if (/^[\s\u0000-\u001f]*[=+@-]/.test(s)) s = "'" + s
    return '"' + s.replaceAll('"', '""') + '"'
  }
  const csv = format === 'csv'
  const content = csv
    ? [
        [
          'White',
          'Black',
          'Date',
          'Result',
          'Depth',
          'White accuracy',
          'Black accuracy',
          'Mistakes',
          'Blunders',
        ],
        ...done.map(({ game: g, stats: s }) => [
          g.white,
          g.black,
          g.date,
          g.result,
          g.depth,
          ...s.accuracy,
          s.mistakes,
          s.blunders,
        ]),
      ]
        .map((fields) => fields.map(cell).join(','))
        .join('\r\n')
    : JSON.stringify(done.map(({ game, stats }) => ({ ...game, stats })))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([content], { type: csv ? 'text/csv;charset=utf-8' : 'application/json' }),
  )
  a.download = 'chesslens-reviews.' + format
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

function rowHtml({ id, game: g, status, stats, message, fraction }) {
  const done = status === 'done',
    working = status === 'working'
  const state = done
    ? 'Depth ' + g.depth
    : working
      ? Math.round((fraction || 0) * 100) + '%'
      : status === 'failed'
        ? 'Failed'
        : 'Queued'
  return `<div class="batch-row">
    <div class="batch-names"><strong>${esc(g.white)} <span>vs</span> ${esc(g.black)}</strong>
      <small>${[g.date, g.result].filter(Boolean).map(esc).join(' · ')}</small>
      ${status === 'failed' ? `<small class="batch-error">${esc(message)}</small>` : ''}</div>
    <div class="batch-accuracy">${done ? stats.accuracy.map((v) => (v === '–' ? v : esc(v) + '%')).join(' / ') : '–'}</div>
    <span class="batch-status ${status}" id="job${id}">${esc(state)}</span>
    <div class="batch-actions flex">${done ? b('batch:open:' + id, null, 'Review', 'outline') : status === 'failed' ? b('batch:retry:' + id, null, 'Retry', 'outline', 'Retry game', !!run) : ''}
    ${working ? '' : b('batch:remove:' + id, 'X', '', '', 'Remove game')}</div>
  </div>`
}

export function renderBatch() {
  const total = rows.length,
    done = completed(),
    failed = count('failed'),
    waiting = count('waiting')
  const pages = Math.max(1, Math.ceil(total / size))
  page = Math.min(page, pages - 1)
  const stopped = !run
  const importTools = `<div class="flex batch-tools"><a href="#players" class="outline">Browse players</a>${b('import', 'Plus', 'Import games', 'primary')}</div>`
  const summary = ['mistakes', 'blunders'].map((key) => done.reduce((n, r) => n + r.stats[key], 0))
  main.innerHTML = `<section class="batch">
    <div class="flex spread batch-heading"><h1>Batch analysis</h1>${total ? importTools : ''}</div>
    <div class="panel">
      <div class="flex spread batch-heading"><div>
        <h2>${done.length} of ${total} reviewed</h2>
        <p>${
          run
            ? 'Keep this tab open. You can explore other games while analysis runs.'
            : 'Stockfish 19 Lite runs locally on this device with up to ' +
              workers +
              (workers === 1 ? ' worker.' : ' workers.')
        }</p>
      </div>
      <div class="flex batch-tools">${depths(depth, 'batch-depth', 6)}
        ${run ? b('batch:cancel', 'CircleStop', 'Stop', 'outline') : b('batch:start', 'Play', waiting ? 'Analyze ' + waiting : failed ? 'Retry failed' : 'Analyze games', 'primary', 'Start batch', !restored || (!waiting && !failed))}
      </div></div>
      <progress max="${total || 1}" value="${done.length}" aria-label="Games reviewed"></progress>
      <div class="flex spread batch-meta">
        <span>${waiting} queued · ${count('working')} running · ${failed} failed</span>
        <span>${done.length ? summary[0] + ' mistakes · ' + summary[1] + ' blunders' : 'Higher depth takes longer.'}</span>
      </div>
      ${storageError ? '<p class="batch-error">Local storage unavailable. Export completed games before leaving.</p>' : ''}
    </div>
    ${
      !total
        ? `<div class="panel batch-empty">${icon('Layers', 40)}
      <h2>${restored ? 'Add games to your queue' : 'Loading saved games…'}</h2>
      <p>Import a PGN with multiple games or select games from a player’s history.</p>
      ${importTools}
    </div>`
        : `<div class="panel">
      <div class="flex spread batch-heading"><h2>Game queue</h2><div class="flex batch-tools">
        ${b('batch:csv', 'FileText', 'CSV', 'outline', 'Export summary as CSV', !done.length)}
        ${b('batch:json', 'Download', 'JSON', 'outline', 'Export all completed reviews', !done.length)}
        ${b('batch:clear', 'Trash2', '', '', 'Clear local queue and reviews', !!run)}
      </div></div>
      <div class="batch-row batch-labels"><span>Players</span><span>Accuracy (W / B)</span><span>Status</span><span></span></div>
      ${rows
        .slice(page * size, (page + 1) * size)
        .map(rowHtml)
        .join('')}
      ${pages > 1 ? `<div class="batch-pages flex">${b('batch:prev', 'ChevronLeft', '', '', 'Previous page', page === 0)} Page ${page + 1} of ${pages} ${b('batch:next', 'ChevronRight', '', '', 'Next page', page >= pages - 1)}</div>` : ''}
    </div>`
    }
  </section>`
  const select = main.querySelector('#batch-depth')
  select.disabled = !stopped
  select.onchange = () => {
    depth = Number(select.value)
    set('batchDepth', depth)
  }
  progress()
}

export async function batchAction(action, element) {
  const [, cmd, id] = action.split(':')
  const row = rows.find((r) => r.id === Number(id))
  if (cmd === 'cancel') return cancel()
  if (cmd === 'open' && row?.status === 'done') {
    document.dispatchEvent(new CustomEvent('review', { detail: structuredClone(row.game) }))
    return
  }
  if (cmd === 'json' || cmd === 'csv') return exportFile(cmd)
  if (cmd === 'start' || cmd === 'retry') {
    if (run) return
    if (cmd === 'retry' || !count('waiting')) {
      const retry = rows.filter((r) => r.status === 'failed' && (!id || row === r))
      for (const r of retry) r.status = 'waiting'
      persist(retry)
    }
    return start()
  }
  if (cmd === 'remove' && row && row.status !== 'working') {
    if (row.status === 'done' && !confirm('Remove this review from this device?')) return
    rows = rows.filter((r) => r !== row)
    keys.delete(row.key)
    persist([row], true)
  }
  if (
    cmd === 'clear' &&
    !run &&
    confirm('Clear all queued games and completed batch reviews from this device?')
  ) {
    persist(rows, true)
    rows = []
    keys.clear()
  }
  if (cmd === 'prev') page = Math.max(0, page - 1)
  if (cmd === 'next') page++
  refresh()
}
