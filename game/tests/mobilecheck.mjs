import { launchBrowser, openGame, shot, sleep } from './helpers.mjs';
const browser = await launchBrowser({ width: 390, height: 844 });
const { page, logs } = await openGame(browser);
const rects = () => page.evaluate(() => {
  const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); const hidden = el.classList.contains('hidden') || getComputedStyle(el).display === 'none' || r.width === 0; return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), hidden }; };
  const ov = (a, b) => a && b && !a.hidden && !b.hidden && !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  const items = { speedo: rect('.speedo-panel'), nitro: rect('.nitro-panel'), mini: rect('.minimap-panel'), cond: rect('.condition-panel'), rank: rect('.rank-badge'), left: rect('.hud-left'), right: rect('.hud-right'), ticker: rect('.hud-ticker'), menuSide: rect('.menu-side'), configCard: rect('.config-card'), resultsCard: rect('.results-card') };
  const oob = Object.entries(items).filter(([,v]) => v && !v.hidden && (v.x < -2 || v.y < -2 || v.x + v.w > window.innerWidth + 2 || v.y + v.h > window.innerHeight + 2)).map(([k]) => k);
  return { vw: window.innerWidth, vh: window.innerHeight, items, overlaps: { nitroSpeedo: ov(items.nitro, items.speedo), miniSpeedo: ov(items.mini, items.speedo), rankLeft: ov(items.rank, items.left), rankRight: ov(items.rank, items.right), leftTicker: ov(items.left, items.ticker), rightTicker: ov(items.right, items.ticker) }, oob, touch: rect('#touch-controls') };
});
await sleep(1000); console.log('MENU', JSON.stringify(await rects(), null, 1)); await shot(page, '40-mobile-menu.png');
await page.click('#btn-config'); await sleep(300); console.log('CONFIG', JSON.stringify(await rects(), null, 1)); await shot(page, '41-mobile-config.png');
await page.click('#cfg-back'); await sleep(200); await page.click('#btn-start'); await sleep(3300);
await page.evaluate(() => { const g = window.__SENGIT__.game; g.debugAutopilot = true; });
await sleep(2500);
console.log('RACE', JSON.stringify(await rects(), null, 1)); await shot(page, '42-mobile-race.png');
const bad = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[requestfailed]'));
console.log('errors', bad.length, bad.slice(0,4));
await browser.close();
