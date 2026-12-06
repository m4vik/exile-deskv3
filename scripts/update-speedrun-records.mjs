// Prints the current Any Class Any % world records for PoE 2 from speedrun.com.
// Copy the values into src/speedrunRecords.ts. Usage: node scripts/update-speedrun-records.mjs
const game = '9doxlxmd';
const categories = {act1: '02q0p6jk', acts1to3: '82431zmd', full: 'xd1nlz72'};
const anyClass = 'var-p85yqj5l=14o49owq';

for (const [id, category] of Object.entries(categories)) {
  const response = await fetch(`https://www.speedrun.com/api/v1/leaderboards/${game}/category/${category}?top=1&${anyClass}&embed=players`);
  if (!response.ok) throw Error(`${id}: HTTP ${response.status}`);
  const {data} = await response.json();
  const best = data.runs[0]?.run;
  if (!best) {console.log(id, 'нет рекорда'); continue;}
  const runner = data.players.data.map(player => player.names?.international ?? player.name).join(', ');
  console.log(JSON.stringify({id, ms: Math.round(best.times.primary_t * 1000), runner, date: best.date, url: best.weblink, version: best.values.rn1ydqpn}));
}
