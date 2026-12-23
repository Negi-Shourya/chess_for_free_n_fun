# Run with python-chess and zstandard in PYTHONPATH; subset is first 15 MiB of database.lichess.org/lichess_db_puzzle.csv.zst
import chess,zstandard,io,csv,json,math,re,collections,statistics
from collections import Counter,defaultdict
terms=set("advantage crushing equality veryLong short long oneMove endgame middlegame opening master masterVsMaster superGM mate".split())
def signal(themes):
    tags=[tag for tag in themes.split() if tag not in terms]
    return tags or [themes.split()[0]]
bins=defaultdict(list)
n=0
with open('subset.csv.zst','rb') as f:
    records=csv.reader(io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(f),encoding='utf-8',newline=''))
    next(records)
    for row in records:
        if len(row)<11: continue
        n+=1
        i,fen,moves,rating,dev,pop,plays,themes,url=row[:9]
        score,dev,pop,plays=map(int,(rating,dev,pop,plays))
        if dev>100 or pop<88 or plays<150 or len(moves.split())%2: continue
        if not re.fullmatch(r'[a-zA-Z0-9]{5}',i): continue
        color='w' if ' b ' in fen else 'b'
        idx=min(max(score//100,4),27)
        grade=pop+min(math.log10(plays/150),2.5)*1.45-(dev-75)*0.18 
        if 'mateIn1' in themes: grade-=1.4
        if 'equality' in themes: grade-=1.1
        if 'master' in themes or 'superGM' in themes: grade+=0.2
        bins[idx,color].append((grade,[i,fen,moves,score,themes],url.split('#')[0].replace('/black',''),(pop,plays,dev)))
print('Scanned',n)
targets=[(5,500,dict(zip(range(4,10),[20,40,70,100,120,150]))),
         (10,250,{j:50 for j in range(10,15)}),
         (8,250,{j:50 for j in range(15,20)}),
         (8,250,{j:50 for j in range(20,25)}),
         (4,250,{25:100,26:80,27:70})]
allgames=set(); positions=set(); ids=set(); out=[]; lines=0
missed=Counter()
def valid(p,game):
    global lines
    i,fen,moves,rating,themes=p
    if game in allgames or i in ids:
        missed['dupGame']+=1
        return False
    b=chess.Board(fen); assert b.is_valid()
    seq=moves.split()
    for index,mv in enumerate(seq):
        move=b.parse_uci(mv)
        assert move and move in b.legal_moves
        if index==len(seq)-1 and 'mate' in themes.split():
            for alt in b.generate_legal_moves():
                if alt==move or not b.gives_check(alt): continue
                b.push(alt)
                also=b.is_checkmate()
                b.pop()
                if also: 
                    missed['ambiguousMate']+=1
                    return False
        b.push(move)
        if index==0:
            key=tuple(b.fen().split()[:4])
            if key in positions: 
                missed['dupFen']+=1
                return False
    assert b.is_valid()
    if ('mate' in themes.split())!=b.is_checkmate():
        missed['badMate']+=1
        return False
    lines+=len(seq)
    allgames.add(game); ids.add(i); positions.add(key)
    return True
for rg in bins:
    bins[rg].sort(reverse=True)
for repeats,batchsize,amounts in targets:
    stage=[]; stats=[]; colors=Counter(); tags=Counter()
    for rep in range(repeats):
        batch=[]
        for idx,tot in amounts.items():
            for color in ('w','b'):
                candidates=bins[idx,color]
                chosen=0; motifs=Counter()
                while chosen<tot//2:
                    best=-1; bestg=-999
                    for k,(grade,p,game,stat) in enumerate(candidates[:max(tot*2,50)]):
                        if grade<bestg: break
                        sig=signal(p[-1]); diversity=min(motifs[tag] for tag in sig)/max(1,tot//2)
                        v=grade-diversity*5
                        if v>bestg: best=k; bestg=v
                    if best<0: raise RuntimeError((idx,color,len(candidates),chosen))
                    _,p,game,stat=candidates.pop(best)
                    if valid(p,game):
                        chosen+=1
                        batch.append(p); stats.append(stat); colors[color]+=1
                        motifs.update(signal(p[-1])); tags.update(p[-1].split())
        assert len(batch)==batchsize
        batch.sort(key=lambda p:p[3])
        stage.extend(batch)
    out.extend(stage)
    print(len(stage),'range',min(x[3] for x in stage),max(x[3] for x in stage),'colors',colors,'motifs',len(tags),'most common',tags.most_common(9))
    print('min/median/max (popularity, plays, deviation)', [(min(z),statistics.median(z),max(z)) for z in zip(*stats)])
    print('avg plies',sum(len(p[2].split())-1 for p in stage)/len(stage))
assert len(out)==len(ids)==len(positions)==len(allgames)==10000
print('Rejected',missed,'validated plies',lines)
with open('puzzles.json','w') as f: json.dump(out,f,separators=(',',':'))
