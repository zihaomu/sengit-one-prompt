import { launchBrowser, openGame, sleep } from './helpers.mjs';
const browser = await launchBrowser({ width: 1600, height: 900 });
const { page, logs } = await openGame(browser);
await page.click('#btn-start'); await sleep(3300);
await page.keyboard.down('KeyW'); await sleep(2200); await page.keyboard.down('ShiftLeft'); await sleep(900);
const stats = await page.evaluate(() => {
  const g = window.__SENGIT__.game;
  const mm = document.getElementById('minimap');
  const ctx = mm.getContext('2d'); const d = ctx.getImageData(0, 0, mm.width, mm.height).data;
  let nonEmpty = 0, teal = 0, orange = 0, bright = 0;
  for (let i = 0; i < d.length; i += 4) {
    const [r, g2, b, a] = [d[i], d[i+1], d[i+2], d[i+3]];
    if (a === 0) continue;
    if (r > 12 || g2 > 12 || b > 12) nonEmpty++;
    if (g2 > 130 && b > 110 && r < 120) teal++;
    if (r > 150 && g2 > 50 && g2 < 140 && b < 90 && r > g2 * 1.3) orange++;
    if (r + g2 + b > 450) bright++;
  }
  const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const overlaps = (a, b) => a && b && !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  const speedo = rect('.speedo-panel'), nitro = rect('.nitro-panel'), mini = rect('.minimap-panel'), cond = rect('.condition-panel');
  const ticks = document.querySelectorAll('#speedo-ticks line').length;
  return {
    minimapPixels: { nonEmpty, teal, orange, bright, size: [mm.width, mm.height] },
    needle: document.getElementById('needle').getAttribute('transform'),
    speed: document.getElementById('speed').textContent,
    nitroHeights: [document.getElementById('nitroA').style.height, document.getElementById('nitroB').style.height],
    nitroState: document.getElementById('nitro-state').textContent,
    tickCount: ticks,
    rects: { speedo, nitro, mini, cond },
    overlaps: { miniCond: overlaps(mini, cond), nitroSpeedo: overlaps(nitro, speedo), miniSpeedo: overlaps(mini, speedo) },
    audio: { engineGain: g.audio.g.engine.gain.value, synthGain: g.audio.g.synthGain.gain.value, tireGain: g.audio.g.tire.gain.value, nitroHiss: g.audio.g.hiss.gain.value, musicGain: g.audio.g.music?.gain.value, buffers: Object.keys(g.audio.buffers).length },
    fov: g.camera.fov,
    flames: g.player.visual.flameMeshes.map(m => m.visible),
  };
});
console.log(JSON.stringify(stats, null, 1));
await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
const bad = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[pageerror]') || l.startsWith('[requestfailed]') || l.includes('[warn]'));
console.log('non-debug logs:', bad.slice(0, 8));
await browser.close();
