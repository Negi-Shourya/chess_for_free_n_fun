// Additional compatibility test against chess.js 1.4.0.
const fs = require('node:fs');
const {Chess} = require(process.env.CHESS_JS_PATH || 'chess.js');
const games = JSON.parse(fs.readFileSync('base.json', 'utf8'));

async function replay() {
  let total = 0;
  let recommended = 0;
  for (let i = 0; i < games.length; i++) {
    const file = 'results/' + i + '.json';
    while (!fs.existsSync(file) || fs.statSync(file).size === 0) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    const game = JSON.parse(fs.readFileSync(file,'utf8'));
    const c = new Chess();
    const san = game.moves.split(' ');
    if (game.moves !== games[i].moves || game.evals.length !== san.length + 1) {
      throw Error('Inconsistent game data at game ' + i);
    }
    for (let j = 0; j <= san.length; j++) {
      const uci = game.evals[j][1];
      if (uci) {
        const m = c.move({ from:uci.slice(0,2), to:uci.slice(2,4), promotion:uci[4] });
        if (m.lan !== uci) throw Error('Unexpected recommendation at ' + [i,j,uci]);
        c.undo();
        recommended++;
      } else if (!c.isGameOver()) {
        throw Error('Unexpected game end at ' + [i,j]);
      }
      if (j < san.length) {
        const m = c.move(san[j], {strict:true});
        if (m.lan !== games[i].uci[j]) throw Error('Unexpected played move at ' + [i,j,m.lan,games[i].uci[j]]);
        total++;
      }
    }
    if (i % 500 === 0) console.log('Verified through game', i);
  }
  console.log('chess.js 1.4.0 replay passed', { games: games.length, played: total, recommended });
}

replay().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
