import sys

sys.path.insert(0, "lib")
import json, chess, time, collections
from pathlib import Path

seen = set()
n = 0
matches = 0
recommendations = 0
mates = 0
terminal = 0
players = set()
eco = set()
count = collections.Counter()
for i in range(2200):
    f = Path("results", str(i) + ".json")
    while not f.exists() or f.stat().st_size == 0:
        time.sleep(0.5)
    g = json.load(f.open())
    board = chess.Board()
    assert g["moves"] not in seen
    seen.add(g["moves"])
    players.update((g["white"], g["black"]))
    eco.add(g["eco"])
    count.update([g["result"]])
    played = g["moves"].split()
    assert len(g["evals"]) == len(played) + 1
    for index, (score, best) in enumerate(g["evals"]):
        n += 1
        assert isinstance(score, int) and abs(score) <= 100000, (i, index, score, best)
        if best:
            assert board.is_legal(chess.Move.from_uci(best)), (
                i,
                index,
                best,
                board.fen(),
            )
            recommendations += 1
        else:
            assert index == len(played) and board.is_game_over()
            assert board.result() == g["result"]
            assert (
                score == {"1-0": 100000, "0-1": -100000, "1/2-1/2": 0}[board.result()]
            )
            terminal += 1
        if abs(score) > 90000:
            mates += 1
        if index < len(played):
            actual = board.push_san(played[index]).uci()
            matches += actual == best
    if i % 500 == 0:
        print("Verified", i, flush=True)
assert n == 194037
print(
    dict(
        unique_games=len(seen),
        distinct_players=len(players),
        distinct_eco=len(eco),
        positions=n,
        played=n - len(seen),
        recommendations=recommendations,
        matches=matches,
        mate_scores=mates,
        terminal_positions=terminal,
        results=count,
    )
)
while not Path("games.json").exists():
    time.sleep(1)
time.sleep(0.3)
games = json.load(open("games.json"))
assert len(games) == 2200 and all(
    g == json.load(Path("results", str(i) + ".json").open())
    for i, g in enumerate(games)
)
print("Verified full JSON archive", Path("games.json").stat().st_size)
