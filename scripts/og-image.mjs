#!/usr/bin/env node
/**
 * Renders public/og.png — the 1200×630 card that shows up when the site is
 * shared on LinkedIn, Slack, X or in a Google result's preview.
 *
 * It is the site in one picture: the name, the journey's branch graph in its
 * colours, and the small figure with the dog standing on the line.
 *
 * Re-run it if your name or role changes, or the palette does:
 *   npx playwright install chromium   # once
 *   node scripts/og-image.mjs
 *
 * The generated PNG is committed, so the site build never depends on a browser.
 */

import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const profile = await readFile(resolve(ROOT, 'src/data/profile.ts'), 'utf8');
const pick = (key) => profile.match(new RegExp(`${key}:\\s*'([^']*)'`))?.[1] ?? '';

const name = pick('name');
const role = pick('role');
const tagline = pick('tagline');
const [first, ...rest] = name.split(' ');

/** The site's own fonts, embedded, so the card never waits on a network. */
const font = async (pkg, file) => {
  const dir = dirname(require.resolve(`@fontsource/${pkg}/package.json`));
  return (await readFile(resolve(dir, 'files', file))).toString('base64');
};
const [serif, serifItalic, sans] = await Promise.all([
  font('instrument-serif', 'instrument-serif-latin-400-normal.woff2'),
  font('instrument-serif', 'instrument-serif-latin-400-italic.woff2'),
  font('inter', 'inter-latin-400-normal.woff2'),
]);

/** The figure with the dog, taken from the component so there is one drawing. */
const walkerSource = await readFile(resolve(ROOT, 'src/components/Walker.astro'), 'utf8');
const walker = walkerSource.match(/<svg[\s\S]*?<\/svg>/)?.[0].replace(/<svg[^>]*>|<\/svg>/g, '') ?? '';

// The palette, as in src/styles/global.css.
const BG = '#0b0f1e';
const FG = '#eef0fb';
const MUTED = '#b6bcd8';
const CORAL = '#ff7a59';
const VIOLET = '#a990ff';
const CYAN = '#3fd9e6';
const GREEN = '#6fe39a';
const AMBER = '#ffc44d';
const BLUE = '#5eb0ff';
const PINK = '#ff7ac8';

/** A stop marker: a ring in its colour, like the ones on the journey. */
const stop = (x, y, colour) =>
  `<circle cx="${x}" cy="${y}" r="9" fill="${BG}" stroke="${colour}" stroke-width="4" />`;

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
  @font-face { font-family: 'Serif'; src: url(data:font/woff2;base64,${serif}) format('woff2'); }
  @font-face { font-family: 'Serif'; font-style: italic; src: url(data:font/woff2;base64,${serifItalic}) format('woff2'); }
  @font-face { font-family: 'Sans'; src: url(data:font/woff2;base64,${sans}) format('woff2'); }
  * { margin: 0; box-sizing: border-box; }
  body {
    width: 1200px; height: 630px; background: ${BG}; color: ${FG};
    font-family: 'Sans', system-ui, sans-serif; padding: 76px 84px; position: relative;
    overflow: hidden;
  }
  .dots {
    position: absolute; inset: 0;
    background-image: radial-gradient(rgba(238,240,251,.16) 1.2px, transparent 1.3px);
    background-size: 30px 30px;
    mask-image: radial-gradient(ellipse 60% 75% at 74% 62%, #000, transparent 78%);
  }
  .glow { position: absolute; border-radius: 50%; filter: blur(30px); }
  .glow.a { width: 640px; height: 640px; top: -60px; right: 40px;
    background: radial-gradient(circle, rgba(255,122,89,.30), transparent 64%); }
  .glow.b { width: 520px; height: 520px; bottom: -260px; right: -140px;
    background: radial-gradient(circle, rgba(169,144,255,.34), transparent 64%); }
  .role {
    font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 20px; letter-spacing: .22em;
    text-transform: uppercase; color: ${MUTED}; margin-bottom: 22px; position: relative;
  }
  h1 {
    font-family: 'Serif', Georgia, serif; font-weight: 400; font-size: 132px;
    line-height: .92; letter-spacing: -.02em; position: relative;
  }
  h1 em { font-style: italic; color: ${CORAL}; }
  p {
    font-size: 26px; color: ${MUTED}; margin-top: 28px; max-width: 520px;
    line-height: 1.4; position: relative;
  }
  svg { position: absolute; left: 84px; right: 84px; bottom: 44px; width: 1032px; height: 250px; overflow: visible; }
  .ln { fill: none; stroke-width: 6; stroke-linecap: round; }
</style></head><body>
  <div class="glow a"></div><div class="glow b"></div><div class="dots"></div>
  <div class="role">${role}</div>
  <h1>${first}<br><em>${rest.join(' ')}</em></h1>
  ${tagline ? `<p>${tagline}</p>` : ''}
  <svg viewBox="0 0 1032 250">
    <path class="ln" stroke="${GREEN}" d="M40 150C80 150 80 215 120 215H1010" />
    <path class="ln" stroke="${CORAL}" d="M0 150H1010" />
    <path class="ln" stroke="${VIOLET}" d="M690 150C730 150 730 90 770 90H890" />
    <path class="ln" stroke="${CYAN}" d="M790 90C820 90 820 34 850 34H890" />
    ${stop(40, 150, AMBER)}${stop(560, 150, CORAL)}${stop(625, 150, BLUE)}${stop(690, 150, PINK)}
    ${stop(770, 90, VIOLET)}${stop(850, 34, CYAN)}${stop(640, 215, AMBER)}${stop(900, 215, GREEN)}
    <g transform="translate(905 46) scale(2)">${walker}</g>
  </svg>
</body></html>`;

// Either Playwright package will do; a machine that already has a browser can
// point at it: PLAYWRIGHT_CHROMIUM_PATH=/path/to/chromium npm run og
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('playwright-core'));
}

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
await page.screenshot({ path: resolve(ROOT, 'public/og.png') });
await browser.close();

console.log('  wrote public/og.png');
