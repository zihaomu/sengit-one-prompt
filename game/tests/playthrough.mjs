// Phase E2E: start race, drive with the test autopilot, capture checkpoints/laps, verify finish & results.
import fs from 'node:fs';
import { launchBrowser, openGame, shot, state, sleep } from './helpers.mjs';

const lapsOverride = Number(process.env.SENGIT_LAPS || 0);
const browser = await launchBrowser();
const { page, logs } = await openGame(browser);
await page.evaluate((laps) => {
  const g = window.__SENGIT__.game;
  if (laps) { g.config.game.laps = laps; g.laps = laps; }
}, lapsOverride);
await page.click('#btn-start');
await sleep(150);
await page.evaluate(() => { const g = window.__SENGIT__.game; g.debugAutopilot = true; g.debugAutoNitro = true; });
await sleep(3300);

let t0 = Date.now();
let shotMid = false, shotLap2 = false, shotCp = false;
let lastState = null;
const timeline = [];
let loops = 0;
while (loops++ < 720) { // up to 6 min
  await sleep(1000);
  const s = await state(page);
  lastState = s;
  if (loops % 5 === 0) {
    const rivals = s.rivals.map((r) => `${r.name}:${r.progress.toFixed(0)}(r${r.rank})`).join(' ');
    console.log(`[${s.state} t=${s.raceTime.toFixed(1)} lap=${s.lap}/${s.laps}] P progress=${s.player.progress.toFixed(0)} kmh=${s.player.speedKmh.toFixed(0)} dur=${s.player.durability.toFixed(0)} rank=${s.player.rank} nitro=${s.player.nitro.map(n=>n.toFixed(0)).join('/')} score=${Math.round(s.score)} fps=${s.fps.toFixed(1)} calls=${s.calls} | ${rivals}`);
    timeline.push({ t: s.raceTime, progress: s.player.progress, lap: s.lap, rank: s.player.rank, score: s.score });
  }
  if (s.state === 'race' && !shotCp && s.stats.checkpoints >= 1) {
    await shot(page, '10-checkpoint.png'); shotCp = true;
    console.log('captured checkpoint shot');
  }
  if (s.state === 'race' && !shotMid && s.player.progress > 500) {
    await shot(page, '11-midrace.png'); shotMid = true;
    console.log('captured midrace shot');
  }
  if (s.state === 'race' && s.lap === 2 && !shotLap2) {
    await shot(page, '12-lap2.png'); shotLap2 = true;
    console.log('captured lap2 shot');
  }
  if (s.state === 'results') {
    await sleep(600);
    await shot(page, '13-results.png');
    console.log('REACHED RESULTS after', ((Date.now() - t0) / 1000).toFixed(1), 's');
    break;
  }
  if (s.state === 'finished' || s.state === 'results') {
    if (s.resultsVisible) { await sleep(400); await shot(page, '13-results.png'); break; }
  }
  if (s.player.durability <= 0 && loops % 20 === 0) console.log('WARNING durability 0');
}
const final = lastState;
await shot(page, '14-end.png');
console.log('final state', final.state, 'resultsVisible', final.resultsVisible);
console.log('finalResult', JSON.stringify(final.finalResult, null, 1));
fs.writeFileSync('tests/screens/playthrough-logs.txt', logs.join('\n') + '\n---\n' + JSON.stringify({ timeline, finalResult: final.finalResult, lastState: final }, null, 1));
const bad = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[requestfailed]'));
console.log('errors during run:', bad.length, bad.slice(0, 8));
await browser.close();
if (final.state !== 'results') { console.error('PLAYTHROUGH DID NOT REACH RESULTS'); process.exit(1); }
