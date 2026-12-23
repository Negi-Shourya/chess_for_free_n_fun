import json, time, subprocess
from pathlib import Path
from multiprocessing import Pool

DEPTH = 9


def eng():
    s = subprocess.Popen(
        ["./17-1/usr/games/stockfish"],
        stdout=subprocess.PIPE,
        stdin=subprocess.PIPE,
        text=True,
        bufsize=1,
    )
    s.stdin.write("uci\nsetoption name Hash value 8\nisready\n")
    for line in s.stdout:
        if line == "readyok\n":
            return s


def calc(s, pos, depth):
    s.stdin.write(f"position startpos moves {pos}\ngo depth {depth}\n")
    for line in s.stdout:
        if line.startswith("info depth") and " score " in line:
            vals = line.split(" score ", 1)[1].split(" ")
            score = int(vals[1])
            kind = vals[0]
            if kind == "mate":
                score = 100000 - score if score > 0 else -100000 - score
        if line.startswith("bestmove"):
            move = line.split()[1]
            return score, move if move != "(none)" else ""
    raise ValueError("unexpected pipe close")


def init():
    global sf
    sf = eng()


def worker(data):
    i, g = data
    file = Path("results", str(i) + ".json")
    if file.exists():
        return len(g["uci"]) + 1
    moves = g.pop("uci")
    ended = g.pop("forced")
    drawn = g.pop("draw")
    sf.stdin.write("ucinewgame\n")
    pos = ""
    evals = []
    for j in range(len(moves) + 1):
        if j == len(moves) and (ended or drawn):
            score = 0 if drawn else -100000
            m = ""
        else:
            score, m = calc(sf, pos, DEPTH)
            assert m and 4 <= len(m) <= 5, (g, j, m, score)
        evals.append([score if j % 2 == 0 else -score, m])
        if j < len(moves):
            pos += " " + moves[j]
    g["evals"] = evals
    tmp = file.with_suffix(".tmp")
    tmp.write_text(json.dumps(g, ensure_ascii=False, separators=(",", ":")))
    tmp.replace(file)
    return len(evals)


if __name__ == "__main__":
    games = json.load(open("base.json"))
    start = time.time()
    done = 0
    Path("results").mkdir(exist_ok=True)
    with Pool(7, initializer=init) as pool:
        for k, sz in enumerate(pool.imap_unordered(worker, enumerate(games)), start=1):
            done += sz
            if k == 5 or k % 20 == 0:
                print(
                    k,
                    done,
                    round(time.time() - start, 1),
                    "elapsed, ETA",
                    round((time.time() - start) * (len(games) - k) / k),
                    flush=True,
                )
    data = [Path("results", str(i) + ".json").read_text() for i in range(len(games))]
    Path("games.json").write_text("[" + ",".join(data) + "]")
    print(Path("games.json").stat().st_size, done, time.time() - start, flush=True)
