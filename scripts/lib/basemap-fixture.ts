// Mapa base sin internet para smokes y benchmarks (Playwright). El TileJSON de
// OpenFreeMap (src/lib/basemap-style.ts) apunta a teselas vacías del mismo
// host y las tipografías responden vacías: MapLibre dibuja solo la tierra, sin
// errores. Esri, el respaldo sin WebGL2, recibe la imagen que se pase.

import type { Page } from 'playwright';

const OPENFREEMAP = /^https:\/\/tiles\.openfreemap\.org\//;
const ESRI = /^https:\/\/server\.arcgisonline\.com\//;

const TILEJSON = JSON.stringify({
  tilejson: '3.0.0',
  tiles: ['https://tiles.openfreemap.org/fixture/{z}/{x}/{y}.pbf'],
  minzoom: 0,
  maxzoom: 14,
});

export async function routeBasemap(page: Page, rasterTile: Buffer): Promise<void> {
  await page.route(OPENFREEMAP, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/planet') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: TILEJSON });
    }
    return route.fulfill({ status: 200, contentType: 'application/x-protobuf', body: Buffer.alloc(0) });
  });
  await page.route(ESRI, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: rasterTile }));
}
