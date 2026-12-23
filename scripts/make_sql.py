"""Build a dashboard-compatible SQL import. Run locally, never stores credentials."""
import json
from pathlib import Path
from seed_chess import records

root = Path(__file__).resolve().parents[1]
start = (root/'supabase/migrations/20261223000100_chesslens.sql').read_text(encoding='utf8')
games, puzzles = records()
table_fields = [
    ('cl_games', ['id', 'ordinal', 'game'], ['text','integer','jsonb'], [(i,o,json.loads(g)) for i,o,g in games], 400),
    ('cl_puzzles', ['id','ordinal','fen','moves','rating','themes'], ['text','integer','text','text','integer','text'], puzzles, 3000),
]
chunks=[]
for table, fields, types, data, size in table_fields:
    for offset in range(0,len(data),size):
        part=data[offset:offset+size]
        columns=','.join(fields)
        updates=','.join(f'{k}=excluded.{k}' for k in fields[1:])
        values=','.join(f'(item->>{i})::{t}' for i,t in enumerate(types))
        payload=json.dumps(part,separators=(',',':'))
        delim='$chesslens$'
        if delim in payload:
            raise ValueError('Invalid delimiter in data')
        chunks.append(f'insert into public.{table}({columns})\nselect {values}\nfrom jsonb_array_elements({delim}{payload}{delim}::jsonb) as item\non conflict(id) do update set {updates};\n')
out=root/'supabase'
verify="select (select count(*) from public.cl_games) as games, (select count(*) from public.cl_puzzles) as puzzles;\n"
assert start.strip().endswith('commit;')
(out/'SETUP.sql').write_text(start.strip()[:-7]+'\n'+'\n'.join(chunks)+'commit;\n'+verify,encoding='utf8')
parts=out/'seed-parts'
parts.mkdir(exist_ok=True)
for i,chunk in enumerate(chunks,1):
    (parts/f'{i:02}.sql').write_text(chunk+verify,encoding='utf8')
print(f'Built SETUP.sql and {len(chunks)} optional data chunks.')

