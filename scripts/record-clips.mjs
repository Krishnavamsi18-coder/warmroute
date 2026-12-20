// Records the home-page feature tiles from the seeded demo:
//   node scripts/record-clips.mjs   (needs `npm run build && npx vite preview` on :4173, ffmpeg on PATH or FFMPEG)
// Each flow runs at 1280×800 while Chrome's DevTools screencast streams timestamped JPEG frames;
// ffmpeg turns the last 7 s into an H.264 loop (≤1.5 MB) plus a WebP poster in public/media/tiles/.
// (Playwright's recordVideo is not used: it fails on Windows profile paths with spaces.)
// Raw frames stay in qa/clips (gitignored).
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const RAW = 'qa/clips';
const OUT = 'public/media/tiles';
fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

async function session(email) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 28.5893, longitude: 77.2507 }, permissions: ['geolocation'] });
  const page = await ctx.newPage();
  await page.addInitScript(() => { localStorage.setItem('warmroute.lang', 'en'); localStorage.setItem('warmroute.lastVisit', String(Date.now())); });
  if (email) {
    await page.goto(`${BASE}/signin/citizen`);
    await page.getByRole('textbox', { name: 'Email' }).first().fill(email);
    await page.getByRole('textbox', { name: 'Password' }).first().fill('WarmRoute@2026');
    await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
    await page.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 30000 });
  }
  return { ctx, page };
}
const glide = async (page, to, ms = 2500) => page.evaluate(([y, d]) => new Promise((r) => { const s = scrollY, t0 = performance.now(); const f = (n) => { const p = Math.min(1, (n - t0) / d); scrollTo(0, s + (y - s) * (1 - Math.pow(1 - p, 3))); p < 1 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); }), [to, ms]);

const FLOWS = {
  report: ['citizen1@warmroute.demo', async (p) => {
    await p.goto(`${BASE}/report`); await p.getByRole('button', { name: /use my location/i }).waitFor({ timeout: 20000 }); await p.waitForTimeout(800);
    await p.getByRole('button', { name: /use my location/i }).click(); await p.waitForTimeout(3000);
    await glide(p, 420, 1200);
    for (const name of [/elderly/i, /no blanket/i, /sick/i]) { await p.getByRole('button', { name }).first().click().catch(() => {}); await p.waitForTimeout(700); }
    await glide(p, 760, 1500); await p.waitForTimeout(1500);
  }],
  dispatch: [null, async (p) => {
    // The story's dispatch scene: route draws from the NGO base, the officer moves, ETA counts down.
    await p.goto(`${BASE}/`); await p.waitForTimeout(3000);
    const at = (f) => p.evaluate((x) => { const st = document.getElementById('story'); const pin = st.parentElement.classList.contains('pin-spacer') ? st.parentElement : st; return pin.getBoundingClientRect().top + scrollY - 64 + x * innerHeight * 7; }, f);
    await p.evaluate((y) => scrollTo(0, y), await at(0.355)); await p.waitForTimeout(1500);
    await glide(p, await at(0.5), 5000); await p.waitForTimeout(1500);
  }],
  live: [null, async (p) => {
    await p.goto(`${BASE}/live`); await p.waitForTimeout(3500);
    await glide(p, 420); await p.waitForTimeout(1200);
    await p.getByRole('button', { name: /blankets/i }).first().click().catch(() => {}); await p.waitForTimeout(2000);
  }],
  quest: ['citizen1@warmroute.demo', async (p) => {
    await p.goto(`${BASE}/quest`); await p.waitForTimeout(3500);
    await glide(p, 700); await p.waitForTimeout(800);
    await p.getByRole('button', { name: /open kambal chest/i }).first().click().catch(() => {}); await p.waitForTimeout(3000);
  }],
  saath: ['citizen1@warmroute.demo', async (p) => {
    await p.goto(`${BASE}/saath`); await p.waitForTimeout(5000);
    await glide(p, 600, 3000); await p.waitForTimeout(1500);
  }],
  donor: ['donor1@warmroute.demo', async (p) => {
    await p.goto(`${BASE}/donate`); await p.waitForTimeout(4000);
    await glide(p, 360); await p.waitForTimeout(2500);
  }],
};

for (const [key, [email, run]] of Object.entries(FLOWS).filter(([k]) => !process.env.ONLY || process.env.ONLY.split(',').includes(k))) {
  const { ctx, page } = await session(email);
  const dir = path.join(RAW, key);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', async (f) => {
    const file = path.join(dir, `${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp });
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1280, maxHeight: 800, everyNthFrame: 1 });
  await run(page);
  await page.waitForTimeout(300);
  await cdp.send('Page.stopScreencast');
  await ctx.close();
  if (frames.length < 2) { console.log(key, 'no frames'); continue; }
  // Keep the last 7 s; each frame lasts until the next one arrived.
  const end = frames[frames.length - 1].t + 0.1;
  const keep = frames.filter((f) => f.t >= end - 7);
  const list = keep.map((f, i) => `file '${path.resolve(f.file).replace(/\\/g, '/')}'\nduration ${Math.max(0.02, (keep[i + 1]?.t ?? end) - f.t).toFixed(3)}`).join('\n');
  const listFile = path.join(dir, 'list.txt');
  fs.writeFileSync(listFile, `ffconcat version 1.0\n${list}\nfile '${path.resolve(keep[keep.length - 1].file).replace(/\\/g, '/')}'\n`);
  const mp4 = path.join(dir, `${key}.mp4`); // intermediate only: Amplify's SPA rewrite does not serve .mp4
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-vf', 'scale=960:-2,fps=24', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', mp4]);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-sseof', '-3', '-i', mp4, '-frames:v', '1', '-vf', 'scale=960:-2', '-c:v', 'libwebp', '-quality', '78', path.join(OUT, `${key}.webp`)]);
  const anim = path.join(OUT, `${key}.anim.webp`);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', mp4, '-vf', 'fps=8,scale=480:-2:flags=lanczos', '-loop', '0', '-c:v', 'libwebp', '-quality', '45', '-compression_level', '6', anim]);
  console.log(key, `${keep.length} frames`, `${(fs.statSync(anim).size / 1024).toFixed(0)} KB`);
}
await browser.close();

