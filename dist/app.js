import { $, main, b, icon, esc, modal, error, toast, dlg, get, set } from './ui.js'
import { initReview, renderReview, leaveReview, reviewGame, reviewAction, changeDepth } from './review.js'
import { playerAction, renderPlayers } from './players.js'
import { renderPuzzles, changePuzzle, puzzleAction } from './puzzles.js'
import { renderBatch, batchAction, addBatch } from './batch.js'
import { importLink } from './imports.js'
import * as cloud from './cloud.js'
const pages = {
  analysis: ['Analysis', 'ChartSpline', renderReview],
  players: ['Players', 'UsersRound', renderPlayers],
  puzzles: ['Puzzles', 'Puzzle', renderPuzzles],
  batch: ['Batch review', 'Layers', renderBatch],
}
let page = 'analysis',
  controller,
  reader,
  dark = get('dark', true),
  drag
function header() {
  document.body.classList.toggle('dark', dark)
  $('nav').innerHTML = Object.entries(pages)
    .map(([k, [name, ic]]) => `<a class="${page === k ? 'active' : ''}" href="#${k}">${icon(ic)}${name}</a>`)
    .join('')
  $('#actions').innerHTML =
    b('theme', dark ? 'Sun' : 'Moon', '', '', dark ? 'Light mode' : 'Dark mode') +
    b('account', cloud.userEmail() ? 'CircleUserRound' : 'Settings', '', '', 'Settings') +
    b('import', 'Plus', 'Import game', 'primary')
}
function route() {
  const hash = location.hash.slice(1)
  page = Object.hasOwn(pages, hash) ? hash : 'analysis'
  document.title = 'Chess_for_free_n_fun · ' + pages[page][0]
  if (page !== 'analysis') leaveReview()
  if (dlg.open) dlg.close()
  header()
  window.scrollTo(0, 0)
  Promise.resolve(pages[page][2]()).catch((e) => {
    main.innerHTML = '<p class="panel">' + esc(e.message) + '</p>'
  })
}
function importUI(mode = 'link') {
  controller?.abort()
  reader?.terminate()
  modal(
    'Import game',
    `<div class="tabs">${b('mode:link', 'Link', 'Game link', mode === 'link' ? 'on' : '') + b('mode:pgn', 'FileText', 'PGN / FEN', mode === 'pgn' ? 'on' : '')}</div>
 <form id="import" class="stack">
 ${mode === 'link' ? `<label>Completed game link<input id="url" placeholder="Paste a Chess.com or Lichess link" required autocomplete="off"></label><label id="who">Chess.com player<input id="username" placeholder="Either player’s username"></label><p id="help">Chess.com needs one username to search the game archives. A Lichess link works on its own.</p>` : `<label>Paste completed PGNs or a FEN position<textarea id="raw" placeholder="1. e4 e5 2. Nf3 Nc6 … 1-0" rows="6"></textarea></label><label class="filepick">${icon('FileUp')}<span id="filename">Select a PGN or text file</span><input type="file" accept=".txt,.pgn,.fen" id="file"></label><p>Multiple games go into Batch review. Unfinished or invalid games are skipped.</p>`}
 <button class="primary full" id="submit">${page === 'batch' ? 'Add to batch' : 'Import and review'}</button></form>`,
  )
  $('#url')?.focus()
  $('#raw')?.focus()
  if ($('#url'))
    $('#url').oninput = (e) => {
      $('#who').hidden = $('#help').hidden = /lichess\.org/i.test(e.target.value)
    }
  if ($('#file'))
    $('#file').onchange = (e) => ($('#filename').textContent = e.target.files[0]?.name || 'Select file')
}
async function importing() {
  const job = (controller = new AbortController()),
    submit = $('#submit'),
    original = submit.textContent
  $('#msg').textContent = ''
  submit.disabled = true
  try {
    let games
    if ($('#url')) {
      games = [
        await importLink(
          $('#url').value,
          $('#username').value,
          (s) => {
            submit.textContent = s
          },
          job.signal,
        ),
      ]
    } else {
      submit.textContent = 'Reading games…'
      let data = $('#file').files[0] ? await $('#file').files[0].text() : $('#raw').value
      if (job.signal.aborted) return
      games = await new Promise((resolve, reject) => {
        reader = new Worker('./read.js', { type: 'module' })
        job.signal.addEventListener('abort', () => reject(Error('Cancelled')), { once: true })
        reader.onmessage = (e) => (e.data.error ? reject(Error(e.data.error)) : resolve(e.data.games))
        reader.onerror = () => reject(Error('File could not be read.'))
        reader.postMessage(data)
      })
    }
    if (job.signal.aborted) return
    if (games.length === 1 && (page !== 'batch' || !games[0].moves)) reviewGame(games[0])
    else {
      let count = addBatch(games)
      location.hash = 'batch'
      if (count) toast(count + ' games added')
    }
    dlg.close()
  } catch (e) {
    if (!job.signal.aborted) error(e)
  } finally {
    submit.disabled = false
    submit.textContent = original
    if (controller === job) reader?.terminate()
  }
}
function settings() {
  const email = cloud.userEmail()
  modal(
    'Settings',
    `<div class="stack"><h3>Board color</h3><div class="flex palettes">${['Sage', 'Walnut', 'Slate'].map((name) => b('palette:' + name, '', name, 'outline ' + (get('palette', 'Sage') === name ? 'on' : ''))).join('')}</div>
 <h3>Review storage</h3>${!cloud.configured ? '<p>Reviews and practice progress are saved in this browser. Export games before clearing site data.</p>' : email ? `<span>${esc(email)}</span>${b('logout', 'LogOut', 'Sign out', 'outline')}` : `<form id="auth" class="stack"><label>Email<input name="email" required type="email" autocomplete="email"></label><label>Password<input name="password" type="password" minlength="8" autocomplete="current-password" required></label><div class="flex"><button class="primary">Sign in</button><button class="outline" value="signup">Create account</button></div></form>`}
 ${b('about', 'Info', 'About Chess_for_free_n_fun', 'outline')}</div>`,
  )
}
function about() {
  modal(
    'About Chess_for_free_n_fun',
    `<p>Review completed games and practice positions. Stockfish 19 Lite runs in your browser. The 2,200 master games were scanned with Stockfish 17 at depth 9. Use Engine to search deeper.</p>
 <p>Chess_for_free_n_fun estimates accuracy from the change in winning chances after each move. Brilliant flags selected material sacrifices. Great rewards a strong response to an error or a clear gap between the top two lines. These are custom labels and can change with depth.</p>
 <p>Use ← and → to step through moves, F to flip, V for the voice coach, A for the arrow tool (M for move tool), and Space to play or pause. Right-drag on the board to draw an arrow, right-click a square for a circle, repeat to erase. Pieces drag or click on any tab — the next game move advances the review, any other move starts an exploration you can undo. Coach explains aloud; Book shows opening moves and the opening name for the position on screen.</p>
 <details><summary>Sources and licenses</summary><p><a href="https://www.pgnmentor.com/files.html">PGN Mentor game scores</a> · <a href="https://database.lichess.org/#puzzles">Lichess CC0 puzzles</a> · <a href="https://github.com/lichess-org/chess-openings">Lichess openings</a></p>
 <p><a href="https://github.com/nmrugg/stockfish.js/tree/v19.0.2">Stockfish.js 19.0.2 source</a>, <a href="licenses/GPL.txt">GPL v3</a>. <a href="licenses/chess.txt">chess.js</a> · <a href="licenses/font.txt">DM Sans</a> · <a href="licenses/icons.txt">Lucide</a>.</p>
 <p>Chess pieces adapted from <a href="https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard">Cburnett</a> via Chessground, rescaled and recolored under <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.</p></details>`,
  )
}
async function action(a, el, e) {
  const [cmd, arg] = a.split(':')
  switch (cmd) {
    case 'theme':
      dark = !dark
      set('dark', dark)
      header()
      return
    case 'account':
      settings()
      return
    case 'palette':
      set('palette', arg)
      document.body.dataset.palette = arg
      settings()
      return
    case 'logout':
      await cloud.signOut()
      dlg.close()
      location.reload()
      return
    case 'close':
      dlg.close()
      return
    case 'import':
      return importUI()
    case 'mode':
      return importUI(arg)
    case 'about':
      return about()
    case 'batch':
      return batchAction(a, el)
    case 'p':
      return playerAction(a)
  }
  if (page === 'analysis') return reviewAction(a, el, e)
  if (page === 'puzzles') return puzzleAction(a)
}
document.body.dataset.palette = get('palette', 'Sage')
dlg.addEventListener('close', () => {
  controller?.abort()
  reader?.terminate()
})
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]')
  if (el) action(el.dataset.do, el, e).catch(error)
})
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.board')) e.preventDefault()
})
let rDrag = null
const squareAt = (x, y) => document.elementFromPoint(x, y)?.closest('.tile')?.dataset.square || ''
document.addEventListener('pointerdown', (e) => {
  if (e.button === 2) {
    const sq = e.target.closest('.tile')?.dataset.square
    if (sq && (page === 'analysis' || page === 'puzzles')) {
      rDrag = sq
      document.dispatchEvent(new CustomEvent('arrow-start', { detail: { square: sq } }))
    }
    return
  }
  if (e.button !== 0 || document.body.dataset.tool === 'arrow') return
  const t = e.target.closest('button.tile')
  if (!t || !t.querySelector('img')) return
  drag = { t, x: e.clientX, y: e.clientY }
})
document.addEventListener('pointermove', (e) => {
  if (rDrag) {
    const sq = squareAt(e.clientX, e.clientY)
    if (sq && sq !== rDrag) document.dispatchEvent(new CustomEvent('arrow-hover', { detail: { square: sq } }))
  }
})
document.addEventListener('pointerup', (e) => {
  if (e.button === 2 && rDrag) {
    const sq = squareAt(e.clientX, e.clientY) || rDrag
    document.dispatchEvent(new CustomEvent('arrow-end', { detail: { square: sq } }))
    rDrag = null
  }
})
document.addEventListener('pointermove', (e) => {
  if (!drag) return
  const { t, x, y } = drag
  if (!drag.img && Math.hypot(e.clientX - x, e.clientY - y) > 7) {
    drag.img = t.querySelector('img').cloneNode()
    drag.img.className = 'ghost'
    drag.img.width = t.offsetWidth
    document.body.append(drag.img)
  }
  if (drag.img) {
    drag.img.style.left = e.clientX + 'px'
    drag.img.style.top = e.clientY + 'px'
  }
})
document.addEventListener('pointercancel', () => {
  drag?.img?.remove()
  drag = null
})
document.addEventListener('pointerup', async (e) => {
  if (!drag) return
  const { t, img } = drag
  drag = null
  if (!img) return
  img.remove()
  const dest = document.elementFromPoint(e.clientX, e.clientY)?.closest('button.tile')
  if (!dest || dest === t) return
  if (!t.classList.contains('selected')) await action(t.dataset.do, t, e)
  if ($('.tile.selected')?.dataset.square === t.dataset.square) await action(dest.dataset.do, dest, e)
})
document.addEventListener('submit', async (e) => {
  e.preventDefault()
  try {
    if (e.target.id === 'find') await playerAction('p:search')
    if (e.target.id === 'import') await importing()
    if (e.target.id === 'auth') {
      const data = new FormData(e.target)
      const who = await (e.submitter.value === 'signup' ? cloud.signUp : cloud.signIn)(
        data.get('email'),
        data.get('password'),
      )
      dlg.close()
      route()
      toast(who ? 'Signed in' : 'Check your email to confirm your account')
    }
  } catch (err) {
    error(err)
  }
})
document.addEventListener('change', (e) => {
  const { id, value } = e.target
  if (id === 'stage' || id === 'pack') changePuzzle(id, value).catch(error)
  if (id === 'depth') changeDepth(value)
})
document.addEventListener('keydown', (e) => {
  if (
    page !== 'analysis' ||
    dlg.open ||
    /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey
  )
    return
  const a = { ArrowRight: 'next', ArrowLeft: 'back', f: 'flip', v: 'voice', a: 'tool:arrow', m: 'tool:move', Home: 'go:0', End: 'go:9999', ' ': 'play' }[e.key]
  if (typeof a === 'string') {
    e.preventDefault()
    action(a).catch(error)
  }
})
document.addEventListener('review', (e) => reviewGame(e.detail))
window.addEventListener('hashchange', route)
header()
initReview()
  .then(route)
  .catch((e) => (main.textContent = e.message))
