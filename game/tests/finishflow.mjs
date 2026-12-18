// Validate finish -> results -> BALAP LAGI -> pause -> MENU UTAMA -> start again.
import { launchBrowser, openGame, shot, state, sleep } from './helpers.mjs';
const browser = await launchBrowser();
const { page, logs } = await openGame(browser);
await page.evaluate(() => { const g = window.__SENGIT__.game; g.config.game.laps = 1; g.laps = 1; });
await page.click('#btn-start');
await sleep(150);
await page.evaluate(() => { const g = window.__SENGIT__.game; g.debugAutopilot = true; g.debugAutoNitro = true; });
let s;
for (let i = 0; i < 150; i++) { await sleep(1000); s = await state(page); if (s.state === 'results') break; }
console.log('reached results:', s.state, 'rank', s.finalResult?.rank, 'time', s.finalResult?.time?.toFixed(2), 'score', Math.round(s.finalResult?.score || 0));
// BALAP LAGI
await page.click('#btn-race-again');
await sleep(250);
s = await state(page);
console.log('after BALAP LAGI:', JSON.stringify({ state: s.state, raceTime: s.raceTime, rank: s.player.rank, progress: s.player.progress, hudVisible: s.hudVisible, resultsVisible: s.resultsVisible, menuVisible: s.menuVisible }));
await sleep(3300);
s = await state(page);
console.log('second race GO:', JSON.stringify({ state: s.state, raceTime: s.raceTime, playerVisible: await page.evaluate(() => window.__SENGIT__.game.player.visual.group.visible) }));
await shot(page, '30-second-race.png');
// pause -> MENU UTAMA
await page.keyboard.press('Escape'); await sleep(300);
s = await state(page);
console.log('paused:', JSON.stringify({ state: s.state, pauseVisible: await page.evaluate(() => !document.getElementById('pause').classList.contains('hidden')) }));
await page.click('#btn-pause-menu'); await sleep(400);
s = await state(page);
console.log('back to menu:', JSON.stringify({ state: s.state, menuVisible: s.menuVisible, hudVisible: s.hudVisible, pauseVisible: await page.evaluate(() => !document.getElementById('pause').classList.contains('hidden')), racersHidden: await page.evaluate(() => window.__SENGIT__.game.racers.every(r => !r.visual.group.visible)) }));
await shot(page, '31-menu-after-race.png');
// start again then pause -> restart
await page.click('#btn-start'); await sleep(400);
await page.keyboard.press('Escape'); await sleep(250);
await page.click('#btn-pause-restart'); await sleep(300);
s = await state(page);
console.log('pause -> restart:', JSON.stringify({ state: s.state, cdStage: s.cdStage, pauseVisible: await page.evaluate(() => !document.getElementById('pause').classList.contains('hidden')) }));
const bad = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[requestfailed]'));
console.log('errors:', bad.length, bad.slice(0, 5));
await browser.close();
