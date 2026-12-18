import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

export const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const URL = process.env.SENGIT_URL || 'http://127.0.0.1:5173/';
export const SHOTS = path.resolve('tests/screens');
fs.mkdirSync(SHOTS, { recursive: true });

export async function launchBrowser({ width = 1600, height = 900 } = {}) {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--window-size=' + width + ',' + height,
      '--ignore-gpu-blocklist',
      '--enable-webgl',
      ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
      '--enable-unsafe-swiftshader',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      '--disable-features=Translate',
      '--hide-scrollbars',
    ],
    defaultViewport: { width, height, deviceScaleFactor: 1 },
    protocolTimeout: 180000,
  });
  return browser;
}

export async function openGame(browser, { collectErrors = true, clearStorage = true } = {}) {
  const page = await browser.newPage();
  const logs = [];
  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') logs.push(`[${type}] ${msg.text()}`);
    else logs.push(`[${type}] ${msg.text()}`);
  });
  page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`));
  page.on('requestfailed', (req) => logs.push(`[requestfailed] ${req.url()} ${req.failure()?.errorText}`));
  await page.evaluateOnNewDocument((clear) => {
    if (clear) { try { localStorage.removeItem('sengit.config.v1'); } catch (e) {} }
  }, clearStorage);
  const t0 = Date.now();
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__SENGIT__ && window.__SENGIT__.ready === true, { timeout: 120000, polling: 100 });
  const loadMs = Date.now() - t0;
  return { page, logs, loadMs };
}

export async function shot(page, name) {
  const file = path.join(SHOTS, name);
  await page.screenshot({ path: file });
  return file;
}

export async function state(page) {
  return page.evaluate(() => window.__SENGIT__.game.debugState());
}

export async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
