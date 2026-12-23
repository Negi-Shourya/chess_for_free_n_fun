"""Upload the bundled corpus using the database owner's libpq settings, never the browser."""
import hashlib
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'dist'


def records():
    games = json.loads((ROOT / 'games.json').read_text(encoding='utf-8'))
    puzzles = json.loads((ROOT / 'puzzles.json').read_text(encoding='utf-8'))
    if not games or not puzzles:
        raise ValueError('Empty corpus')
    game_rows = []
    for n, game in enumerate(games):
        if len(game['evals']) != len(game['moves'].split()) + 1:
            raise ValueError(f'Incomplete evaluation at index {n}')
        key = json.dumps([game[k] for k in ('white', 'black', 'date', 'moves')])
        game_rows.append((hashlib.sha256(key.encode()).hexdigest(), n, json.dumps(game)))
    puzzle_rows = [(key, n, fen, moves, rating, themes)
                   for n, (key, fen, moves, rating, themes) in enumerate(puzzles)]
    return game_rows, puzzle_rows


def seed(conn, games, puzzles):
    with conn.cursor() as cur:
        cur.execute('CREATE TEMP TABLE incoming_games (id text, ordinal integer, game jsonb) ON COMMIT DROP')
        cur.execute('CREATE TEMP TABLE incoming_puzzles (LIKE public.cl_puzzles) ON COMMIT DROP')
        for statement, rows in [('COPY incoming_games FROM STDIN', games),
                                ('COPY incoming_puzzles FROM STDIN', puzzles)]:
            with cur.copy(statement) as stream:
                for row in rows:
                    stream.write_row(row)
        cur.execute('''INSERT INTO public.cl_games (id, ordinal, game)
                       SELECT * FROM incoming_games ON CONFLICT (id) DO UPDATE
                       SET ordinal=excluded.ordinal, game=excluded.game''')
        cur.execute('''INSERT INTO public.cl_puzzles (id, ordinal, fen, moves, rating, themes)
                       SELECT * FROM incoming_puzzles ON CONFLICT (id) DO UPDATE
                       SET ordinal=excluded.ordinal, fen=excluded.fen, moves=excluded.moves,
                           rating=excluded.rating, themes=excluded.themes''')


if __name__ == '__main__':
    import psycopg

    for variable in ('PGHOST', 'PGUSER', 'PGDATABASE'):
        if not os.getenv(variable):
            raise SystemExit(f'Set {variable} in a trusted local terminal.')
    games, puzzles = records()
    with psycopg.connect(sslmode='verify-full', connect_timeout=15) as conn:
        seed(conn, games, puzzles)
    print(f'Upserted {len(games)} reviewed games and {len(puzzles)} puzzles.')
