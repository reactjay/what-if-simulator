// Renders promo/scene.html frame by frame and encodes an MP4 for X.
// Usage: node promo/render.mjs [fps]     → promo/out/whatif-promo.mp4
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const FPS = Number(process.argv[2] || 30);
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FRAMES = path.resolve('promo/frames');
const OUT = path.resolve('promo/out');
fs.rmSync(FRAMES, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--allow-file-access-from-files', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await page.goto('file://' + path.resolve('promo/scene.html'), { waitUntil: 'load' });
await page.evaluate(() => window.__ready);
const duration = await page.evaluate(() => window.DURATION);
const only = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null; // seconds, for quick previews
const times = only ?? Array.from({ length: Math.round(duration * FPS) }, (_, i) => i / FPS);

for (let i = 0; i < times.length; i++) {
  await page.evaluate((t) => window.render(t), times[i]);
  await page.screenshot({ path: path.join(FRAMES, `${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94 });
  if (i % 150 === 0) process.stdout.write(`frame ${i}/${times.length}\n`);
}
await browser.close();

if (!only) {
  // original soundtrack, synthesized to the same timings (promo/soundtrack.mjs)
  execFileSync('node', [path.resolve('promo/soundtrack.mjs')], { stdio: 'inherit' });
  const mp4 = path.join(OUT, 'whatif-promo.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(FRAMES, '%05d.jpg'),
    '-i', path.join(OUT, 'soundtrack.wav'), '-map', '0:v', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '256k', '-shortest',
    '-movflags', '+faststart', mp4]);
  console.log('wrote', mp4);
}
