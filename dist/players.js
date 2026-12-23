import { main, $, b, icon, esc, pic, toast, get } from './ui.js'
import { searchMasters, userEmail, listReviews, loadReview } from './cloud.js'
import { playerGames } from './imports.js'
import { addBatch } from './batch.js'
import { reviewGame } from './review.js'
const sources = { masters: 'Master games', 'chess.com': 'Chess.com', lichess: 'Lichess', saved: 'My reviews' }
let source = 'masters',
  q = '',
  rows = [],
  cursor = null,
  page = 0,
  selected = new Set(),
  job,
  progress = false,
  message = '',
  size = 15
function display() {
  if (location.hash !== '#players') return
  const master = source === 'masters',
    saved = source === 'saved',
    active = rows.slice(page * size, (page + 1) * size)
  const note = master
    ? 'Explore 2,200 games from the master collection.'
    : saved
      ? userEmail()
        ? 'Your private account reviews.'
        : 'Your last 40 local saves.'
      : 'Enter the exact username to browse completed public games, newest first.'
  main.innerHTML = `<section class="players"><div class="spread flex"><h1>Players & games</h1>${b('import', 'Plus', 'Import game', 'outline')}</div>
 <div class="panel"><div class="tabs">${Object.entries(sources)
   .map(([key, name]) => b('p:source:' + key, '', name, source === key ? 'on' : ''))
   .join('')}</div>
 <p>${note}</p>
 ${saved ? '' : `<form class="finder flex" id="find"><div class="input flex">${icon('Search')}<input name="player" value="${esc(q)}" aria-label="Player name" placeholder="${master ? 'Search by name, e.g. Carlsen' : sources[source] + ' username'}" maxlength="60" ${master ? '' : 'required'}></div><button class="primary">Search</button></form>`}
 ${master ? `<div class="flex quick">${['Carlsen', 'Anand', 'Kasparov', 'Polgar', 'Gukesh', 'Fischer'].map((s) => b('p:name:' + s, '', s)).join('')}</div>` : ''}</div>
 <div class="panel results"><div class="spread flex resultHead"><h2>${saved ? 'Saved reviews' : master && !q ? 'Master games' : q ? esc(q) : 'Player games'}</h2>
 ${rows.length ? `<div class="flex">${b('p:all', '', selected.size === rows.length ? 'Deselect all' : 'Select loaded', 'outline') + b('p:queue', 'Layers', 'Batch (' + selected.size + ')', 'primary', 'Add selected games to batch', !selected.size)}</div>` : ''}</div>
 ${message ? `<p role="alert">${esc(message)}</p>` : ''}
 ${rows.length ? `<p>${rows.length} games loaded${cursor != null ? ' · More available' : ''}</p>` : ''}
 ${active
   .map((g, i) => {
     const k = page * size + i
     return `<div class="gamerow">
 <input type="checkbox" aria-label="Select game ${k + 1}" data-do="p:pick:${k}" ${selected.has(k) ? 'checked' : ''}>
 <button class="game" data-do="p:view:${k}"><span>${pic('wk')}${esc(g.white)} <small>${esc(g.wr)}</small></span><span>${pic('bk')}${esc(g.black)} <small>${esc(g.br)}</small></span>
 <b>${esc(g.result?.replace('1/2-1/2', '½–½'))}</b><small>${esc(g.event || g.source)}<br>${esc(g.date?.split('.?')[0])}</small>${icon('ChevronRight')}</button></div>`
   })
   .join('')}
 ${rows.length || cursor != null ? `<div class="pager flex">${b('p:prev', 'ChevronLeft', '', 'outline', 'Previous page', page === 0)}<span>Page ${page + 1} of ${Math.max(1, Math.ceil(rows.length / size))}</span>${b('p:next', 'ChevronRight', '', 'outline', 'Next page', (page + 1) * size >= rows.length)}${cursor != null && !progress ? b('p:more', 'Plus', master || saved ? 'Load more games' : 'Load older games', 'outline') : ''}</div>` : ''}
 ${progress ? '<div class="loading">Loading games…</div>' : !rows.length && !message ? '<p>Search above to see a player’s public games.</p>' : ''}
 </div></section>`
}
export function renderPlayers() {
  if (source === 'saved' || (!rows.length && source === 'masters')) return search(q)
  display()
}
async function search(name, more = false) {
  job?.abort()
  const controller = (job = new AbortController())
  if (!more) {
    q = name.trim()
    rows = []
    selected.clear()
    page = 0
    cursor = null
  }
  progress = true
  message = ''
  display()
  try {
    let list,
      next = null
    if (source === 'masters') {
      list = await searchMasters(q, cursor || 0, 101)
      if (list.length > 100) {
        list.pop()
        next = rows.length + 100
      }
    } else if (source === 'saved') {
      list = more || userEmail() ? [] : get('reviews', [])
      if (userEmail()) {
        const cloud = await listReviews(cursor || 0, 51)
        if (cloud.length > 50) {
          cloud.pop()
          next = (cursor || 0) + 50
        }
        list = list.concat(
          cloud.map((r) => ({ ...r, cloud: true, event: 'Account', date: r.updated_at.slice(0, 10) })),
        )
      }
    } else {
      if (!q) return
      const result = await playerGames(source, q, cursor, controller.signal)
      list = result.games
      next = result.cursor
    }
    if (controller !== job) return
    if (more && list.length) page = Math.floor(rows.length / size)
    cursor = next
    rows = rows.concat(list)
    if (!rows.length)
      message =
        source === 'saved'
          ? 'Tap the bookmark on a game review to save it here.'
          : 'No matching games found. Try another name.'
  } catch (e) {
    if (controller === job) message = e.message
  } finally {
    if (controller === job) {
      progress = false
      display()
    }
  }
}
async function resolve(game) {
  return game.cloud ? await loadReview(game.id) : game
}
export async function playerAction(action) {
  const [, cmd, arg] = action.split(':')
  switch (cmd) {
    case 'search':
      return search($('#find').player.value)
    case 'source':
      source = arg
      return search('')
    case 'name':
      return search(arg)
    case 'more':
      return search(q, true)
    case 'prev':
      page--
      break
    case 'next':
      page++
      break
    case 'view':
      return reviewGame(await resolve(rows[+arg]))
    case 'pick':
      if (selected.has(+arg)) selected.delete(+arg)
      else selected.add(+arg)
      break
    case 'all':
      selected = selected.size === rows.length ? new Set() : new Set(rows.map((_, i) => i))
      break
    case 'queue': {
      const games = []
      for (const k of selected) games.push(await resolve(rows[k]))
      const count = addBatch(games)
      selected.clear()
      if (count) toast(count + ' games added to the batch')
      location.hash = 'batch'
      return
    }
  }
  display()
  if (['prev', 'next'].includes(cmd)) $('.results').scrollIntoView({ block: 'start' })
}
