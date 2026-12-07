// PDF del manual de normas gráficas: abre la edición impresa
// (/wiki/sistema-grafico/imprimir, src/wiki/manual-print.tsx) en el servidor
// de desarrollo y la imprime en A4 con el Chromium de Playwright. Escribe
// public/brand/manual-sistema-grafico.pdf, el que se descarga del manual. El
// workflow manual-pdf.yml lo rehace en cada cambio a main y lo sube solo si
// cambió.
//
// Los enlaces del PDF apuntan a https://conce.patagua.dev (no al servidor
// local) y los que van a otra parte del manual saltan a esa parte dentro del
// PDF. Las fechas del archivo son las de la edición, no las de la corrida: el
// mismo manual da el mismo PDF y el workflow no sube copias iguales.
//
// Usa Inter y JetBrains Mono de Google Fonts (como index.html): hace falta red.
//
//   npm run manual:pdf
//   npm run manual:pdf -- --out /tmp/manual.pdf

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startDevServer } from './lib/smoke-harness.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const PRINT_PATH = '/wiki/sistema-grafico/imprimir';
const SITE = 'https://conce.patagua.dev';
const PORT = 5187;

const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.join(ROOT, 'public/brand/manual-sistema-grafico.pdf');

/**
 * Chromium escribe la hora de la corrida en /CreationDate y /ModDate. Se
 * cambian por la fecha de la edición con el mismo largo, para no mover la
 * tabla de posiciones (xref) del PDF.
 */
function pinPdfDates(pdf: Buffer, editionIso: string): Buffer {
  const stamp = `D:${editionIso.replaceAll('-', '')}000000`;
  const text = pdf.toString('latin1');
  const pinned = text.replace(/\/(CreationDate|ModDate) \(D:(\d{14})([^)]*)\)/g, (_, key: string, _date: string, zone: string) => {
    return `/${key} (${stamp}${zone.replace(/[0-9]/g, '0')})`;
  });
  return Buffer.from(pinned, 'latin1');
}

async function main(): Promise<void> {
  const server = startDevServer(PORT);
  const browser = await chromium.launch();
  try {
    await server.ready();
    const page = await browser.newPage({ colorScheme: 'light' });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    // El manual no consulta /api: si algo lo intenta, falla en vez de salir a la fuente en vivo.
    await page.route('**/api/**', (route) => {
      errors.push(`consulta inesperada a ${route.request().url()}`);
      return route.abort();
    });

    await page.goto(`${server.baseUrl}${PRINT_PATH}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('html[data-manual-ready]', { timeout: 60_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined)));
    });
    // Las piezas para redes se pintan en un lienzo cuando terminan de cargar sus letras.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    if (errors.length > 0) throw new Error(errors.join('\n'));

    const edition = await page.evaluate((site) => {
      const parts = new Set([...document.querySelectorAll('.manual-part')].map((el) => el.id));
      for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        const url = new URL(a.href);
        if (url.origin !== location.origin) continue;
        const slug = /^\/wiki\/([^/]+)\/?$/.exec(url.pathname)?.[1];
        if (url.pathname === location.pathname) a.setAttribute('href', url.hash || '#');
        else if (slug && parts.has(slug) && !url.hash) a.setAttribute('href', `#${slug}`);
        else a.setAttribute('href', `${site}${url.pathname}${url.search}${url.hash}`);
      }
      return document.querySelector<HTMLElement>('[data-edition]')?.dataset.edition ?? '';
    }, SITE);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(edition)) throw new Error(`Fecha de edición inválida: «${edition}»`);

    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
    mkdirSync(path.dirname(OUT), { recursive: true });
    writeFileSync(OUT, pinPdfDates(pdf, edition));
    console.log(`${path.relative(ROOT, OUT)}: ${(pdf.length / 1024).toFixed(0)} KB, edición ${edition}`);
  } catch (err) {
    console.error(server.output());
    throw err;
  } finally {
    await browser.close();
    server.stop();
  }
}

await main();
