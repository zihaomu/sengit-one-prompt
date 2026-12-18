import fs from 'node:fs';
import { launchBrowser, openGame, shot, state, sleep } from './helpers.mjs';
const browser = await launchBrowser();
const { page, logs } = await openGame(browser);
await sleep(800);
// ── audio mute toggle ──
await page.click('#btn-audio');
await sleep(200);
const aud1 = await page.evaluate(() => ({ muted: window.__SENGIT__.game.audio.muted, label: document.getElementById('btn-audio').textContent, started: window.__SENGIT__.game.audio.started }));
console.log('audio after click', JSON.stringify(aud1));
await page.click('#btn-audio');
await sleep(150);
console.log('audio after second click', await page.evaluate(() => ({ muted: window.__SENGIT__.game.audio.muted, label: document.getElementById('btn-audio').textContent })));

// ── config studio: customize sponsor + livery ──
await page.click('#btn-config');
await sleep(300);
await page.evaluate(() => {
  const rows = document.querySelectorAll('#sponsor-fields .sponsor-row');
  rows[0].querySelector('.s-name').value = 'GARUDA ENERGI';
  rows[0].querySelector('.s-tag').value = 'CAHAYA UNTUK JAKARTA';
  rows[0].querySelector('.s-color').value = '#0e7f4f';
  rows[0].querySelector('.s-accent').value = '#ffe06a';
  document.getElementById('lv-driver').value = 'BUDI';
  document.getElementById('lv-number').value = '99';
  document.getElementById('lv-decal').value = 'SENGIT RACING';
  document.getElementById('lv-primary').value = '#1ec0ff';
  document.getElementById('lv-secondary').value = '#fff4e6';
  document.getElementById('lv-accent').value = '#ffd23f';
  document.getElementById('lv-primary').dispatchEvent(new Event('input', { bubbles: true }));
});
await sleep(200);
await shot(page, '20-config-edited.png');
await page.click('#cfg-apply');
await sleep(400);
const cfg = await page.evaluate(() => {
  const g = window.__SENGIT__.game;
  const bb = g.world.billboards[0];
  return {
    sponsor0: g.config.sponsors[0], livery: g.config.livery, driver: g.player.name,
    paint: g.player.visual.paintMat.color.getHexString(), cabin: g.player.visual.cabinMat.color.getHexString(),
    ticker: document.getElementById('ticker-text').textContent.slice(0, 120),
    rankDriver: document.getElementById('rank-driver').textContent,
    configHidden: document.getElementById('config-panel').classList.contains('hidden'),
    menuVisible: !document.getElementById('menu').classList.contains('hidden'),
    billboardMapUuid: bb.material.map.uuid,
    stored: JSON.parse(localStorage.getItem('sengit.config.v1')).livery.driver,
  };
});
console.log('config applied', JSON.stringify(cfg));
await shot(page, '21-menu-custom.png');

// ── persistence check: reload with stored config only ──
const page2 = await page.browser().newPage();
await page2.setViewport({ width: 1600, height: 900 });
await page2.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
await page2.waitForFunction(() => window.__SENGIT__ && window.__SENGIT__.ready === true, { timeout: 60000, polling: 100 });
const persisted = await page2.evaluate(() => ({ sponsor0: window.__SENGIT__.game.config.sponsors[0].name, driver: window.__SENGIT__.game.config.livery.driver, paint: window.__SENGIT__.game.player.visual.paintMat.color.getHexString() }));
console.log('persisted reload', JSON.stringify(persisted));
await page2.close();

// ── reset config ──
await page.click('#btn-config'); await sleep(250);
await page.click('#cfg-reset'); await sleep(300);
const afterReset = await page.evaluate(() => ({ sponsor0: window.__SENGIT__.game.config.sponsors[0].name, driver: window.__SENGIT__.game.config.livery.driver, stored: localStorage.getItem('sengit.config.v1'), cfgHidden: document.getElementById('config-panel').classList.contains('hidden') }));
console.log('after reset', JSON.stringify(afterReset));
await page.click('#cfg-back').catch(() => {});
await sleep(200);

// ── start race, manual controls ──
await page.click('#btn-start');
await sleep(3200);
await page.keyboard.down('KeyW');
await sleep(2000);
let s = await state(page);
console.log('after 2s throttle', JSON.stringify({ state: s.state, kmh: s.player.speedKmh, gear: await page.evaluate(() => document.getElementById('gear').textContent), fov: await page.evaluate(() => window.__SENGIT__.game.camera.fov.toFixed(1)), nitro: s.player.nitro }));
await page.keyboard.down('ShiftLeft');
await sleep(1400);
s = await state(page);
console.log('during nitro', JSON.stringify({ kmh: s.player.speedKmh, nitroOn: s.player.nitroOn, nitro: s.player.nitro, fov: await page.evaluate(() => window.__SENGIT__.game.camera.fov.toFixed(1)), flamesVisible: await page.evaluate(() => window.__SENGIT__.game.player.visual.flameMeshes[0].visible), nitroState: await page.evaluate(() => document.getElementById('nitro-state').textContent) }));
await shot(page, '22-nitro.png');
await page.keyboard.up('ShiftLeft');
// drift
await page.keyboard.down('KeyA');
await page.keyboard.down('Space');
await sleep(700);
s = await state(page);
console.log('during drift', JSON.stringify({ kmh: s.player.speedKmh, drifting: s.player.drifting, slipDeg: s.player.slipDeg, combo: await page.evaluate(() => document.getElementById('combo-tag').textContent), nitro: s.player.nitro }));
await shot(page, '23-drift.png');
await page.keyboard.up('Space');
await page.keyboard.up('KeyA');
await sleep(900);
s = await state(page);
console.log('after drift release', JSON.stringify({ kmh: s.player.speedKmh, drifting: s.player.drifting, slipDeg: s.player.slipDeg }));
// barrier bump intentionally: hold left steering and W for 2.5s
await page.keyboard.down('KeyA');
await sleep(2200);
s = await state(page);
console.log('after wall scrape', JSON.stringify({ durability: s.player.durability, collisions: s.player.collisions, lat: s.player.lat, kmh: s.player.speedKmh }));
await page.keyboard.up('KeyA');
await page.keyboard.up('KeyW');
await sleep(300);
await shot(page, '24-after-wall.png');
// pause/resume
await page.keyboard.press('Escape'); await sleep(300);
s = await state(page);
const pauseVisible = await page.evaluate(() => !document.getElementById('pause').classList.contains('hidden'));
console.log('paused', JSON.stringify({ state: s.state, pauseVisible, raceTime: s.raceTime }));
await sleep(700);
const pausedTime = (await state(page)).raceTime;
await page.keyboard.press('Escape'); await sleep(250);
s = await state(page);
console.log('resumed', JSON.stringify({ state: s.state, raceTime: s.raceTime, frozen: Math.abs(s.raceTime - pausedTime) < 0.2 }));
await sleep(600);
console.log('race continues', JSON.stringify({ state: (await state(page)).state, raceTime: (await state(page)).raceTime.toFixed(2) }));
// restart with R
await page.keyboard.press('KeyR'); await sleep(350);
s = await state(page);
console.log('after R', JSON.stringify({ state: s.state, raceTime: s.raceTime, cdStage: s.cdStage, rank: s.player.rank, kmh: s.player.speedKmh }));
await shot(page, '25-restart-countdown.png');
fs.writeFileSync('tests/screens/interaction-logs.txt', logs.join('\n'));
const bad = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[requestfailed]'));
console.log('errors:', bad.length, bad.slice(0, 6));
await browser.close();
