// Renders build/icon.svg to build/icon.png (used for installers) and to the
// sizes the web version needs (build/web). Run: npm run icon
import { chromium } from 'playwright';
import fs from 'node:fs';
const svg = fs.readFileSync('build/icon.svg', 'utf8');
// Home screens cut icons to their own shape: the blue goes to the edge there.
const filled = svg.replace(/<rect [^>]*\/>/, '<rect width="1024" height="1024" fill="url(#bg)"/>');
// (CHROME: another browser than the one that came with Playwright.)
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
async function render(source, size, file) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${source.replace('width="1024" height="1024">', `width="${size}" height="${size}" style="display:block">`)}</body></html>`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}
fs.mkdirSync('build/web', { recursive: true });
await render(svg, 1024, 'build/icon.png');
for (const size of [192, 512]) await render(svg, size, `build/web/icon-${size}.png`);
await render(filled, 512, 'build/web/icon-512-maskable.png');
await render(filled, 180, 'build/web/icon-180.png');
await browser.close();
