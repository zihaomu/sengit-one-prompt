import { launchBrowser, openGame, sleep } from './helpers.mjs';
const browser = await launchBrowser({ width: 1600, height: 900 });
const { page } = await openGame(browser);
const check = async (label) => {
  const data = await page.evaluate(() => {
    const ids = ['menu','config-panel','results','pause','hud','speedo-panel','nitro-panel','minimap-panel','condition-panel','rank-badge','hud-ticker','messages','countdown'];
    const q = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), hidden: el.classList.contains('hidden') || cs.display === 'none' || r.width === 0 }; };
    const out = {};
    for (const id of ids) out[id] = q('#' + id);
    out.topLeft = q('.hud-left'); out.topRight = q('.hud-right'); out.rank = q('.rank-badge');
    out.vw = window.innerWidth; out.vh = window.innerHeight;
    out.buttons = ['btn-start','btn-config','btn-audio','cfg-apply','cfg-reset','cfg-back','btn-race-again','btn-menu','btn-resume'].map(id => { const el = document.getElementById(id); if(!el) return [id,null]; const r = el.getBoundingClientRect(); return [id, {x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height), hidden: el.closest('.overlay').classList.contains('hidden') }]; });
    return out;
  });
  console.log('===', label, data.vw+'x'+data.vh);
  for (const k of ['menu','config-panel','results','pause','hud','speedo-panel','nitro-panel','minimap-panel','condition-panel','rank-badge','hud-ticker','topLeft','topRight','rank','messages','countdown']) {
    const v = data[k]; console.log(k, v ? `${v.hidden?'HIDDEN':'visible'} @${v.x},${v.y} ${v.w}x${v.h}` : 'none');
  }
  console.log('buttons', data.buttons.map(([id,v]) => `${id}:${v&&!v.hidden?`${v.x},${v.y} ${v.w}x${v.h}`:'hidden'}`).join(' | '));
  return data;
};
await sleep(1000);
await check('menu');
await page.click('#btn-config'); await sleep(300);
await check('config');
await page.click('#cfg-back'); await sleep(200);
await page.click('#btn-start'); await sleep(500);
await check('countdown');
await sleep(2800);
await page.keyboard.down('KeyW'); await sleep(2000);
await check('racing');
await page.keyboard.up('KeyW');
await page.evaluate(() => { const g = window.__SENGIT__.game; g.debugAutopilot = true; });
await sleep(300);
for (let i=0;i<200;i++){ await sleep(1000); const s=await page.evaluate(()=>window.__SENGIT__.game.debugState()); if(s.state==='results') break; }
await sleep(500);
await check('results');
await browser.close();
