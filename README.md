# Chess_for_free_n_fun

A chess review and tactics site. The board, rules, Stockfish 19 Lite engine, 2,200 reviewed master games and 10,000 rated puzzles ship together. The browser runs the engine. Live player history and game links require internet access to the relevant platform.

## Start locally

Extract the folder named `chess` to your Desktop. Open a terminal inside it. With Python 3 installed, run the following on Windows.

```powershell
py -m http.server 8080 --bind 127.0.0.1 --directory dist
```

On macOS and Linux use `python3` in place of `py`. Open [localhost:8080](http://127.0.0.1:8080/). Use Ctrl+C in the terminal to stop the server. Opening index.html directly from disk prevents the browser from loading modules, JSON and workers.

## What to try

1. Start with Kasparov–Topalov, Wijk aan Zee 1999. Select an evaluation point, step with the arrow keys or play the game with Space. Press F to flip the board.
2. The board is playable on every tab: drag or click pieces for either side. Playing the next game move advances the review; any other move starts an exploration variation (Undo / Back to game to leave). Right-drag on the board to draw an arrow, right-click a square for a circle, repeat to erase — or use the Move/Arrow toolbar under the board (keys M/A). Hovering an engine line previews its arrow.
3. Open Engine for three candidate lines. Try a line by selecting it, clicking squares or dragging a piece. Use Reset to leave the variation. Choose depth 8–25 for individual analysis. Deep settings can take a long time on a phone.
4. Move, capture, check, castle and promotion sounds play automatically (synthesised in the browser, no audio files) — toggle them with the Sound button under the board. Open Coach for a plain-English explanation of the move and position, the opening name for the position on screen, and an optional voice coach (browser speech, key V; male voice by default, switchable in the Coach tab) that narrates moves and the best move; "Ask by voice" accepts spoken commands such as "best move", "next" or "flip" where the browser supports speech recognition. Open Book for the opening name/ECO and book moves in chess.com explorer style — most-played move first, a White-wins/Draws/Black-wins segmented bar and the games count per move, plus notable games reaching the position; live Lichess masters explorer stats when online, falling back to the bundled 2,200 master games offline. Tap a book move to play it, or a notable game to open it.
5. Import finished standard games. A Lichess game link works on its own. A Chess.com link needs one player's username to find a match in public monthly archives. A PGN should include the result. FEN opens a study position. Avoid engine assistance during play.
6. Open Players to search the included collection by name, or choose a platform and enter an exact username. Load older pages as needed. Select games for Batch review. Multiple PGNs also open the queue. Keep this tab open during analysis. Completed results persist in IndexedDB where available. Export CSV summaries or full JSON.
7. In Puzzles, select a rating range and set. Move for the indicated side. Each correct move triggers the opponent's reply. A second hint reveals the destination. Endless shuffle cycles through the selected range. Ratings refer to Lichess puzzle difficulty.

| Rating | Practice sets | Distinct puzzles |
| --- | --- | ---: |
| Below 1000 | 5 × 500 | 2,500 |
| 1000–1499 | 10 × 250 | 2,500 |
| 1500–1999 | 8 × 250 | 2,000 |
| 2000–2499 | 8 × 250 | 2,000 |
| 2500 and above | 4 × 250 | 1,000 |

## GitHub

Source lives at [Negi-Shourya/chess_for_free_n_fun](https://github.com/Negi-Shourya/chess_for_free_n_fun). With Git installed and your own GitHub authentication available, run these commands from the extracted folder to publish.

```sh
git status --short --branch
git remote -v
git add -A && git commit -m "Chess_for_free_n_fun"
git push origin HEAD:main
```

Avoid force pushing. Keep keys and passwords out of the repository. The existing MIT license is preserved for the project's own code. Third-party materials retain their own licenses.

## Hosting and data

Serve `dist/` unchanged from an HTTPS static host with JavaScript modules, same-origin Web Workers and the application/wasm MIME type. No npm build or paid API is required. The current default saves progress locally. In Settings, the app indicates whether account storage is active. See [Supabase setup](supabase/README.md) to activate the optional database, public catalog and account sync. The browser never needs a privileged key.

**Vercel:** import the repository as-is. The committed `vercel.json` sets `outputDirectory` to `dist`, skips install/build (there are no dependencies to install), and serves the Stockfish `.wasm` with the `application/wasm` MIME type — there is no `package.json` and none is needed. Leave **Root Directory** at the repository root; do not point it at `dist/` as well. If an earlier deploy shows a blank page, redeploy after this file lands (Deployments → ⋯ → Redeploy, or push again).

See [CONTEXT.md](CONTEXT.md) for implementation details and [PROGRESS.md](PROGRESS.md) for test coverage and outstanding work.
