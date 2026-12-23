# Chess_for_free_n_fun development notes

## Main components

- `dist/app.js` handles navigation, preferences, account UI, import and board input (including right-button arrow drawing, dispatched as `arrow-start`/`arrow-hover`/`arrow-end` events). `ui.js` renders the board (multiple arrows, circles, highlights), graph and controls. `style.css` and `batch.css` cover desktop, tablet and phone; the Chess_for_free_n_fun 2.0 theme section at the end of `style.css` overrides the earlier palette.
- `coach.js` holds the opening lookup (longest-prefix over `openings.json`, evaluated for the position on screen including explored moves), the offline book (move frequencies counted from the bundled master games) with a live Lichess masters-explorer fetch when online, plain-English move explanations, and the optional Web Speech voice coach (narration plus one-shot voice commands). The review board is playable on every tab: the next main-line move advances the game, any other legal move opens/extends an exploration variation.
- `review.js` manages position, replay, annotations, accuracy, moves, engine variations and export. The featured game is the 1999 Kasparov–Topalov game. Regenerate its analysis with Node 24 from the project root using `node tools/featured.cjs`.
- `engine.js` wraps UCI in Web Workers. Each worker runs one Stockfish 19 Lite instance. `batch.js` limits parallel games to three, with fewer on smaller devices. Each game's stored results have one entry per half-move plus the initial position. White-positive centipawn scores use ±(100000 − mate distance) for forced mates.
- `imports.js` reads standard completed PGNs and FEN. `read.js` handles pasted games and file parsing in a worker. API calls use a serial queue and back off when rate limited. Chess.com uses the public monthly archive API. Lichess uses the public game export and paged user history. Visibility, archive delays, platform limits and supported variants determine which games can be imported.
- `players.js` supports master search, account and device reviews, online usernames and queue selection. `puzzles.js` uses Lichess tuples [id, FEN, UCI moves, rating, themes]. The first half-move sets up the position. A solution requires the whole recorded line, with alternate immediate mates accepted.
- `cloud.js` uses the bundled catalog until a publishable key is configured in `config.js`. Anonymous saves remain in the browser. Account saves use Supabase user tokens held in memory. Batch results remain on the device. Use a personal browser profile on shared computers.

## Evaluation

The featured game uses three lines per position at depth 16. The included historical games use one line at depth 9 with Stockfish 17. Deeper searches may disagree. Individual imports default to depth 12 and batch jobs to depth 8. The engine panel can run a deeper three-line search on any position.

For each played move, Chess_for_free_n_fun estimates winning chances with a logistic function of the White score, then measures the loss for the mover. Matching the engine's best move has zero loss. Accuracy averages 100 × exp(−0.055 × lost percentage points). Other moves are Excellent, Good, Inaccuracy, Mistake or Blunder using loss thresholds of 1.5, 4, 9 and 19 points. An accepted sacrifice with a material deficit after the immediate recapture can be Brilliant. Great rewards certain best responses to errors and clear gaps between candidate lines. These heuristic labels are educational estimates. They are independent of ratings on other platforms.

## Data and licenses

- [Stockfish.js 19.0.2 source and build instructions](https://github.com/nmrugg/stockfish.js/tree/v19.0.2) and [release](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2), unmodified lite-single JavaScript and WASM, GPLv3. See dist/licenses/GPL.txt. The upstream network is nn-61e7af4bb97d. The engine runs as a separate worker using the UCI protocol.
- [chess.js 1.4.0](https://github.com/jhlywa/chess.js) under BSD-2-Clause. DM Sans under the SIL Open Font License. Lucide icons under their included licenses. Notices are in dist/licenses.
- Cburnett SVG chess pieces via Chessground 10.5.0, resized and recolored, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Adapted pieces retain that license. [Original artwork](https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces/Standard).
- [Lichess puzzle database](https://database.lichess.org/#puzzles) and [chess openings](https://github.com/lichess-org/chess-openings), CC0. The puzzle sample uses 313,601 raw rows, filters by play count, rating deviation and popularity, and balances colors in each set. Run tools/puzzles/reproduce.sh in a fresh copy of that directory to select from the latest export. Monthly data can change.
- [PGN Mentor](https://www.pgnmentor.com/files.html) provides game scores. No source annotations or PGN archives are distributed. For sampling, reproduction and validation see tools/master/README.md.
