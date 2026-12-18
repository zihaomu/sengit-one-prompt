// Phase 0 smoke test: boot the game, screenshot the menu, inspect load errors and debug state.
import fs from 'node:fs';
import { launchBrowser, openGame, shot, state, sleep } from './helpers.mjs';

const browser = await launchBrowser();
const { page, logs, loadMs } = await openGame(browser);
console.log('loaded in', loadMs, 'ms');
await sleep(1500);
await shot(page, '01-menu.png');
const s = await state(page);
console.log('state', JSON.stringify({ state: s.state, fps: s.fps, calls: s.calls, tris: s.triangles, traffic: s.traffic, world: s.world, menuVisible: s.menuVisible }));
await page.evaluate(() => {
  const el = document.getElementById('menu');
  return { hidden: el.classList.contains('hidden'), rect: el.getBoundingClientRect().toJSON(), loadingHidden: document.getElementById('loading').classList.contains('hidden') };
}).then((r) => console.log('menu dom', JSON.stringify(r)));
// screenshot after opening config studio
await page.click('#btn-config');
await sleep(400);
await shot(page, '02-config.png');
// return to menu
await page.click('#cfg-back');
await sleep(300);
// click start
await page.click('#btn-start');
await sleep(1100);
await shot(page, '03-countdown.png');
const sc = await state(page);
console.log('countdown state', JSON.stringify({ state: sc.state, cdElapsed: sc.cdElapsed, cdStage: sc.cdStage }));
await sleep(2400);
await shot(page, '04-go.png');
const sg = await state(page);
console.log('go state', JSON.stringify({ state: sg.state, raceTime: sg.raceTime, player: sg.player, traffic: sg.traffic }));
// drive full throttle for 3 seconds
await page.keyboard.down('KeyW');
await sleep(3000);
await shot(page, '05-driving.png');
const sd = await state(page);
console.log('drive state', JSON.stringify({ state: sd.state, raceTime: sd.raceTime, score: sd.score, player: sd.player, fps: sd.fps, calls: sd.calls }));
await page.keyboard.up('KeyW');
// save logs
fs.writeFileSync('tests/screens/smoke-logs.txt', logs.join('\n'));
console.log('--- browser logs (errors/warnings) ---');
for (const l of logs) if (l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[requestfailed]') || l.startsWith('[warning]')) console.log(l);
await browser.close();
