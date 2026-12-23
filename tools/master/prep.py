import sys, re, zipfile, io, glob, random, logging, json

sys.path.insert(0, "lib")
import chess.pgn

logging.getLogger("chess.pgn").setLevel(logging.CRITICAL)
rng = random.Random(4303)


def fmt(name):
    if "," not in name:
        return name
    a, b = map(str.strip, name.split(",", 1))
    m = {
        "Anand": "Viswanathan",
        "Carlsen": "Magnus",
        "Caruana": "Fabiano",
        "Fischer": "Bobby",
        "Gukesh": "D",
        "Kasparov": "Garry",
        "Nakamura": "Hikaru",
        "Polgar": "Judit",
        "Praggnanandhaa": "R",
        "Karpov": "Anatoly",
        "Tal": "Mikhail",
        "So": "Wesley",
        "Aronian": "Levon",
        "Vachier Lagrave": "Maxime",
        "Topalov": "Veselin",
        "Kramnik": "Vladimir",
        "Nepomniachtchi": "Ian",
        "Firouzja": "Alireza",
        "Giri": "Anish",
        "Svidler": "Peter",
        "Grischuk": "Alexander",
        "Radjabov": "Teimour",
        "Gelfand": "Boris",
        "Ivanchuk": "Vassily",
        "Leko": "Peter",
        "Spassky": "Boris",
        "Timman": "Jan",
        "Shirov": "Alexei",
        "Kortschnoj": "Viktor",
        "Petrosian": "Tigran",
        "Geller": "Efim",
        "Larsen": "Bent",
        "Reshevsky": "Samuel",
        "Botvinnik": "Mikhail",
        "Abdusattorov": "Nodirbek",
        "Erigaisi": "Arjun",
        "Mamedyarov": "Shakhriyar",
        "Short": "Nigel",
        "Duda": "Jan-Krzysztof",
        "Kamsky": "Gata",
        "Rapport": "Richard",
        "Keymer": "Vincent",
        "Dubov": "Daniil",
        "Karjakin": "Sergey",
        "Wojtaszek": "Radoslaw",
        "Vidit": "Santosh Gujrathi",
        "Fedoseev": "Vladimir",
        "Morozevich": "Alexander",
        "Dominguez Perez": "Leinier",
        "Adams": "Michael",
        "Artemiev": "Vladislav",
        "Kasimdzhanov": "Rustam",
        "Bareev": "Evgeny",
        "Sarana": "Alexey",
        "Sarin": "Nihal",
        "Ponomariov": "Ruslan",
        "Navara": "David",
    }
    if a == "Fischer" and b == "Robert James":
        return "Bobby Fischer"
    if a == "Gukesh" and b == "D":
        return "D Gukesh"
    if a == "Vidit" and b.startswith("S"):
        return "Vidit Gujrathi"
    b = b.rstrip("0123456789")
    if a in m and (
        m[a].startswith(b)
        or m[a] == b.split(" ")[0]
        or (a == "Kasparov" and b == "Gary")
        or (a == "Tal" and b == "Mihail")
    ):
        b = m[a]
    if len(b) <= 2 and a not in ("Praggnanandhaa", "Gukesh") and not b.endswith("."):
        b += "."
    if a == "Vachier Lagrave":
        a = "Vachier-Lagrave"
    return (b + " " + a).strip()


def rating(r):
    return int(r) if r.isdigit() and 1200 <= int(r) <= 3300 else None


def select():
    seen = set()
    groups = []
    assert len(glob.glob("*.zip")) == 11
    for src in sorted(glob.glob("*.zip")):
        z = zipfile.ZipFile(src)
        text = (
            z.read(z.namelist()[0]).decode("cp1252", errors="replace").replace("\r", "")
        )
        pgn = re.split(r'\n\s*(?=\[Event ")', text)
        rng.shuffle(pgn)

        def priority(p):
            if "Byrne, Donald" in p and "1956." in p and "Fischer, Robert James" in p:
                return -5
            if "Kasparov, Gary" in p and "1999.01.20" in p and "Topalov" in p:
                return -5
            if (
                '[Event "WCh' in p
                and p.find(" rapid") < 0
                and p.find(" blitz") < 0
                and "online" not in p
            ):
                return -1
            return 0

        picked = []
        for a in sorted(pgn, key=priority):
            if len(picked) == 200:
                break
            if len(a) < 240 or re.search(
                "chess960|random|Fischer960|simul|odds|FEN |\\[Variant |unplayed",
                a,
                re.I,
            ):
                continue
            try:
                g = chess.pgn.read_game(io.StringIO(a))
                if g is None or g.errors:
                    continue
                h = g.headers
                if (
                    h["Result"] not in ["1-0", "0-1", "1/2-1/2"]
                    or h.get("Date", "?").startswith("?")
                    or "?" in h["White"] + h["Black"]
                ):
                    continue
                if h.get("Date", "") > "2026.12.23":
                    continue
                b = chess.Board()
                ply = list(g.mainline_moves())
                if not 25 <= len(ply) <= 190 or tuple(ply) in seen:
                    continue
                moves = []
                uci = []
                for m in ply:
                    if not m or b.is_insufficient_material():
                        raise ValueError
                    moves.append(b.san(m))
                    uci.append(m.uci())
                    b.push(m)
                outcome = b.outcome()
                if outcome and outcome.result() != h["Result"]:
                    continue
                entry = {
                    "white": fmt(h["White"]),
                    "black": fmt(h["Black"]),
                    "date": h["Date"],
                    "result": h["Result"],
                    "event": h["Event"],
                    "wr": rating(h.get("WhiteElo", "")),
                    "br": rating(h.get("BlackElo", "")),
                    "eco": h.get("ECO", ""),
                    "moves": " ".join(moves),
                    "uci": uci,
                    "forced": b.is_checkmate() or b.is_stalemate(),
                    "draw": outcome is not None and outcome.result() == "1/2-1/2",
                }
                picked.append(entry)
                seen.add(tuple(ply))
            except (ValueError, KeyError):
                continue
        assert len(picked) == 200, (src, len(picked))
        groups.append(picked)
        print(
            src,
            len(picked),
            picked[0]["event"],
            picked[0]["white"],
            picked[0]["black"],
            flush=True,
        )
    mixed = [g for gr in zip(*groups) for g in gr]
    open("base.json", "w").write(
        json.dumps(mixed, ensure_ascii=False, separators=(",", ":"))
    )
    print(len(mixed), sum(len(g["uci"]) + 1 for g in mixed))


if __name__ == "__main__":
    select()
