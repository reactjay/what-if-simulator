// Captures real product footage for the promo video.
// Usage: node promo/capture.mjs [appUrl]   (default http://localhost:5173)
// Needs Google Chrome installed (set CHROME_PATH to override).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const APP = process.argv[2] || 'http://localhost:5173';
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = path.resolve('promo/footage');
fs.mkdirSync(path.join(OUT, 'replay'), { recursive: true });

const state = JSON.parse(fs.readFileSync('promo/demo-state.json', 'utf8'));
const hash = Buffer.from(JSON.stringify(state)).toString('base64');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1.5 });

async function open(theme, h = hash) {
  await page.goto(`${APP}/?theme=${theme}#${h}`, { waitUntil: 'networkidle0' });
  await sleep(4500); // data + entrance animations
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
}

// 1) Blind replay: step the cursor forward candle by candle from the entry.
await open('dark');
await page.evaluate(() => document.querySelector('.track')?.focus());
const steps = Number(process.env.STEPS || 150);
for (let i = 0; i < steps; i++) {
  await page.keyboard.press('ArrowRight');
  await sleep(45);
  await page.screenshot({ path: path.join(OUT, 'replay', `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 88 });
}

// 2) Stills: the finished picture in dark and light, and the wallet palette.
const full = { ...state };
delete full.rp;
const fullHash = Buffer.from(JSON.stringify(full)).toString('base64');
await open('dark', fullHash);
await page.screenshot({ path: path.join(OUT, 'dark.jpg'), type: 'jpeg', quality: 90 });
await page.evaluate(() => window.scrollTo(0, 360));
await sleep(600);
await page.screenshot({ path: path.join(OUT, 'dark-board.jpg'), type: 'jpeg', quality: 90 });
await open('light', fullHash);
await page.screenshot({ path: path.join(OUT, 'light.jpg'), type: 'jpeg', quality: 90 });

await page.goto(`${APP}/?theme=dark&wallet=86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY`, { waitUntil: 'networkidle0' });
await sleep(6000);
await page.screenshot({ path: path.join(OUT, 'wallet.jpg'), type: 'jpeg', quality: 90 });

await browser.close();
console.log('footage written to', OUT);
