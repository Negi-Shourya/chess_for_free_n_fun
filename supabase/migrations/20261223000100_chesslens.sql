-- Run once on Supabase. Shared data is curated by the database owner.
begin;
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
set local search_path = pg_catalog, extensions, public;

create table public.cl_games (
  id text primary key,
  ordinal integer not null check (ordinal >= 0),
  game jsonb not null check (jsonb_typeof(game) = 'object'
    and game ?& array['white','black','moves','evals']
    and jsonb_typeof(game->'evals') = 'array'),
  players text generated always as ((game->>'white') || ' ' || (game->>'black')) stored
);
create index cl_games_players_idx on public.cl_games using gin (players gin_trgm_ops);
create index cl_games_order_idx on public.cl_games(ordinal, id);

create table public.cl_puzzles (
  id text primary key,
  ordinal integer not null check (ordinal >= 0),
  fen text not null,
  moves text not null,
  rating integer not null check (rating between 0 and 9999),
  themes text not null
);
create index cl_puzzles_order_idx on public.cl_puzzles(ordinal, id);
create index cl_puzzles_rating_idx on public.cl_puzzles(rating, ordinal);

create table public.cl_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (length(id) between 1 and 256),
  game jsonb not null check (jsonb_typeof(game) = 'object'
    and game ?& array['white','black'] and octet_length(game::text) <= 1048576),
  white text generated always as (left(game->>'white',128)) stored,
  black text generated always as (left(game->>'black',128)) stored,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index cl_reviews_recent_idx on public.cl_reviews(user_id, updated_at desc, id);
create function public.cl_stamp_review() returns trigger language plpgsql
  set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.cl_stamp_review() from public, anon, authenticated;
create trigger cl_reviews_updated before insert or update on public.cl_reviews
  for each row execute function public.cl_stamp_review();

create table public.cl_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  puzzle_id text not null references public.cl_puzzles(id),
  solved_at timestamptz not null default now(),
  primary key (user_id, puzzle_id)
);
create index cl_progress_puzzle_idx on public.cl_progress(puzzle_id);

alter table public.cl_games enable row level security;
alter table public.cl_puzzles enable row level security;
alter table public.cl_reviews enable row level security;
alter table public.cl_progress enable row level security;
revoke all on public.cl_games, public.cl_puzzles, public.cl_reviews, public.cl_progress
  from public, anon, authenticated;

grant select on public.cl_games, public.cl_puzzles to anon, authenticated;
create policy cl_games_read on public.cl_games for select to anon, authenticated using (true);
create policy cl_puzzles_read on public.cl_puzzles for select to anon, authenticated using (true);

grant select, insert(user_id,id,game), update(user_id,id,game) on public.cl_reviews to authenticated;
create policy cl_reviews_read on public.cl_reviews for select to authenticated
  using (user_id = (select auth.uid()));
create policy cl_reviews_create on public.cl_reviews for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy cl_reviews_update on public.cl_reviews for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert(user_id,puzzle_id) on public.cl_progress to authenticated;
create policy cl_progress_read on public.cl_progress for select to authenticated
  using (user_id = (select auth.uid()));
create policy cl_progress_create on public.cl_progress for insert to authenticated
  with check (user_id = (select auth.uid()));
commit;
