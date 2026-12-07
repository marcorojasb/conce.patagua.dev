// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { POSTERS, diagramFiles, type PosterId } from './network-diagram-files';

// El wiki muestra cada afiche con <img src="….svg">: si el XML está mal formado
// (p. ej. un atributo repetido) el navegador muestra una imagen rota, aunque el
// PNG y el PDF, que salen de otro motor, se vean bien.
describe('afiches en public/plano', () => {
  for (const id of Object.keys(POSTERS) as PosterId[]) {
    it(`${diagramFiles(id).svg} es un SVG bien formado`, () => {
      const source = readFileSync(join(process.cwd(), 'public', diagramFiles(id).svg), 'utf8');
      const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
      expect(doc.getElementsByTagName('parsererror')[0]?.textContent ?? '').toBe('');
      expect(doc.documentElement.nodeName).toBe('svg');
    });
  }
});
