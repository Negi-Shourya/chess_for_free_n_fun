"""Integration test on an EMPTY, TEMPORARY local PostgreSQL, never a real Supabase project."""
import os
import sys
from pathlib import Path

import psycopg

base = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base / 'scripts'))
import seed_chess

if os.getenv('CHESS_DISPOSABLE_TEST') != 'yes':
    raise SystemExit('Use a disposable local PostgreSQL and set CHESS_DISPOSABLE_TEST=yes.')
a = '00000000-0000-4000-8000-000000000001'
b = '00000000-0000-4000-8000-000000000002'
games, puzzles = seed_chess.records()
with psycopg.connect('host=127.0.0.1 port=5466 user=postgres dbname=postgres', autocommit=True) as db:
    def expect_denied(sql):
        try:
            db.execute(sql)
        except psycopg.errors.InsufficientPrivilege:
            return
        raise AssertionError('RLS check unexpectedly passed: ' + sql)
    db.execute(f"""
        create role anon;
        create role authenticated;
        create schema auth;
        create table auth.users(id uuid primary key);
        insert into auth.users values ('{a}'), ('{b}');
        create function auth.uid() returns uuid language sql stable as
            $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
        grant usage on schema auth to anon, authenticated;
    """)
    db.execute((base/'supabase/migrations/20261223000100_chesslens.sql').read_text())
    for _ in range(2):
        with db.transaction():
            seed_chess.seed(db, games, puzzles)
    db.execute('set role anon')
    assert db.execute('select count(*) from public.cl_games').fetchone()[0] == len(games)
    assert db.execute('select count(*) from public.cl_puzzles').fetchone()[0] == len(puzzles)
    assert db.execute("select count(*) from public.cl_games where players ilike '%kasparov%'").fetchone()[0] > 0
    expect_denied('select * from public.cl_reviews')
    expect_denied('select * from public.cl_progress')
    expect_denied("update public.cl_games set ordinal=1")
    db.execute('set role authenticated')
    db.execute(f"set request.jwt.claim.sub='{a}'")
    puzzle = puzzles[0][0]
    review = f"""insert into public.cl_reviews (user_id,id,game) values
        ('{a}','x','{{"white":"Alice","black":"Bob"}}')
        on conflict(user_id,id) do update set user_id=excluded.user_id,id=excluded.id,game=excluded.game"""
    solved = f"""insert into public.cl_progress(user_id,puzzle_id) values ('{a}','{puzzle}')
                 on conflict(user_id,puzzle_id) do nothing"""
    for _ in range(2):
        db.execute(review)
        db.execute(solved)
    assert db.execute('select white,black from public.cl_reviews').fetchall() == [('Alice','Bob')]
    assert db.execute('select puzzle_id from public.cl_progress').fetchall() == [(puzzle,)]
    expect_denied("delete from public.cl_puzzles")
    expect_denied("update public.cl_games set ordinal=1")
    expect_denied(f"update public.cl_reviews set user_id='{b}'")
    db.execute(f"set request.jwt.claim.sub='{b}'")
    assert not db.execute('select * from public.cl_reviews').fetchall()
    assert not db.execute('select * from public.cl_progress').fetchall()
    expect_denied(review)
    expect_denied(solved.replace(puzzle, puzzles[1][0]))
    db.execute(review.replace(a,b))
    assert db.execute('select user_id::text from public.cl_reviews').fetchall() == [(b,)]
print(f'PASS: {len(games)} games, {len(puzzles)} puzzles, repeat seeding, anon and two account roles')
