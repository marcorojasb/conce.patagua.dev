// Escribe en public/ los SVG de la marca y de los pictogramas (src/brand/) y
// rasteriza con Playwright los PNG de los íconos de la app y la tarjeta para
// redes. Correrlo después de cambiar la geometría: brand-files.test.ts falla
// si los SVG quedaron atrás (los PNG se revisan a ojo).
//
// La tarjeta para redes usa las letras del sitio (Inter y Archivo de
// node_modules, como src/fonts.css): no hace falta red.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { BRAND_COLORS } from '../src/brand/isotipo.ts';
import { BRAND_PNGS, brandSvgFiles } from '../src/brand/files.ts';
import { logotipoSvg } from '../src/brand/logo.ts';
import { pictogramSvg } from '../src/brand/pictograms.ts';

const fontBase64 = (path: string) => readFileSync(join(process.cwd(), 'node_modules', path)).toString('base64');

const PUBLIC = join(process.cwd(), 'public');

const files = brandSvgFiles();
for (const [name, content] of Object.entries(files)) {
  const path = join(PUBLIC, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}
console.log(`${Object.keys(files).length} SVG escritos en public/`);

// Tarjeta para redes (og:image): logotipo a color sobre tinta, la bajada y
// los cuatro modos y lugares del visor.
function socialCard(): string {
  const icons = (['micro', 'biotren', 'paradero', 'terminal'] as const)
    .map((id) => pictogramSvg(id, BRAND_COLORS.papel, 56))
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
  @font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${fontBase64('inter-ui/variable-latin/InterVariable-subset.woff2')}) format('woff2')}
  html,body{margin:0;width:1200px;height:630px;background:${BRAND_COLORS.tinta};color:${BRAND_COLORS.papel};font-family:Inter,sans-serif}
  .card{box-sizing:border-box;width:1200px;height:630px;padding:88px 96px;display:flex;flex-direction:column;justify-content:space-between}
  svg{display:block}
  p{margin:40px 0 0;font-size:38px;line-height:1.3;font-weight:400;color:#cbd5e1;max-width:1000px}
  .icons{display:flex;gap:28px;opacity:.9}
</style></head><body><div class="card">
  <div>
    ${logotipoSvg({ tone: 'color', dark: true, domain: true, height: 92 })}
    <p>Micros, Biotrén y paraderos del Gran Concepción en un solo mapa, con llegadas en vivo.</p>
  </div>
  <div class="icons">${icons}</div>
</div></body></html>`;
}

const browser = await chromium.launch();
try {
  for (const png of BRAND_PNGS) {
    const page = await browser.newPage({ viewport: { width: png.width, height: png.height }, deviceScaleFactor: 1 });
    if (png.from === 'og') {
      await page.setContent(socialCard(), { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
    } else {
      const svg = readFileSync(join(PUBLIC, png.from), 'utf8').replace(/width="[^"]+" height="[^"]+"/, `width="${png.width}" height="${png.height}"`);
      await page.setContent(`<!doctype html><style>html,body{margin:0}svg{display:block}</style>${svg}`);
    }
    await page.screenshot({ path: join(PUBLIC, png.file), clip: { x: 0, y: 0, width: png.width, height: png.height } });
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(`${BRAND_PNGS.length} PNG rasterizados`);
