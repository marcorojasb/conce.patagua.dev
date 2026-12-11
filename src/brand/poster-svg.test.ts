// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { POSTERS, POSTER_THEMES, diagramFiles, type PosterId } from './network-diagram-files';
import { networkMapFiles } from './network-map-files';

// El wiki muestra cada afiche con <img src="….svg">: si el XML está mal formado
// (p. ej. un atributo repetido) el navegador muestra una imagen rota, aunque el
// PNG y el PDF, que salen de otro motor, se vean bien.
describe('afiches en public/plano', () => {
  const files = [
    ...(Object.keys(POSTERS) as PosterId[]).flatMap((id) => POSTER_THEMES.map((theme) => diagramFiles(id, theme).svg)),
    ...POSTER_THEMES.map((theme) => networkMapFiles(theme).svg),
  ];
  for (const file of files) {
    it(`${file} es un SVG bien formado`, () => {
      const source = readFileSync(join(process.cwd(), 'public', file), 'utf8');
      const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
      expect(doc.getElementsByTagName('parsererror')[0]?.textContent ?? '').toBe('');
      expect(doc.documentElement.nodeName).toBe('svg');
    });
  }
});
