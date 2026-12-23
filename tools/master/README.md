# Chess_for_free_n_fun master games

This study set includes 2,200 completed standard chess games played between 1954 and 2026. It has 191,837 played moves and 194,037 positions when each game's starting position is included. We used Stockfish 17 at depth 9 to evaluate 193,947 nonterminal positions. The other 90 positions have exact checkmate or draw scores.

Seven workers processed separate games concurrently. Each ran one engine thread with an 8 MiB search hash. The engine cleared its search history at each new game. The scores are preliminary and can change with deeper analysis.

## Data and sampling

The source is [PGN Mentor](https://www.pgnmentor.com/files.html). We selected 200 distinct games from each of its Anand, Carlsen, Caruana, Fischer, Gukesh, Karpov, Kasparov, Nakamura, PolgarJ, Praggnanandhaa, and Tal player archives. The sample gives priority to selected famous games and world championship events. It excludes short fragments, games exceeding 190 plies, duplicates, variants, parser errors, illegal moves and games beginning from custom positions. Its results should be used for study and are unrepresentative of general win rates.

The data file contains the game scores and computed recommendations. It omits source comments, annotations and side variations. Common player initials are expanded. The date and ratings come from archive metadata and can be incomplete or imprecise. Unknown dates retain PGN question marks. Unavailable ratings are null.

## File format

Each object in `games.json` contains `white`, `black`, `wr`, `br`, `date`, `event`, `eco`, `result`, `moves`, and `evals`. The move string uses space-separated SAN. The evaluations include the starting position at index zero, then the position after each ply. Each pair contains a White-perspective centipawn score and the strongest UCI move found for the side to play. Positive scores favor White.

Mate scores use ±(100000 − moves to mate). A score of +100000 means White has delivered checkmate, and −100000 means Black has delivered checkmate. Terminal positions use an empty UCI string. Games ending by resignation or agreement can still have a legal move in the final position.

## Reproduction and validation

Run these commands in an empty directory containing these scripts on x86-64 Linux with Python 3.12, pip, curl, sha256sum and dpkg-deb. Stockfish 17 is downloaded from Debian and run locally.

```sh
bash source.sh
python prep.py
python run.py
python validate.py
```

The player archives change over time. The download script checks their SHA-256 hashes against the exact inputs used here. If a checksum fails, use a matching archive snapshot for exact reproduction. Start in a fresh directory for different inputs or engine settings. The engine script caches completed games by index so an interrupted run can resume.

The Python validator replays each game, checks all recommendations for legality, verifies terminal results and compares the assembled file with individual records. To repeat the independent strict SAN and UCI compatibility check using Node.js, run these commands.

```sh
npm install --no-save chess.js@1.4.0
node replay.cjs
```
