import { describe, expect, it } from 'vitest';

import { pinPdfDates, pinStructureIds } from './pdf-pin.ts';

// Un trozo de PDF con etiquetas como el que escribe Chromium: dos celdas de una
// tabla, la de datos apuntando a la de encabezado, y las fechas de la corrida.
const cells = (header: number, data: number) =>
  [
    `<</Type /StructElem\n/S /TH\n/A [<</O /Table\n/Scope /Row>>]\n/ID (node${String(header).padStart(8, '0')})>>`,
    `<</Type /StructElem\n/S /TD\n/A [<</O /Table\n/Headers [(node${String(header).padStart(8, '0')})]>>]>>`,
    `<</Type /StructElem\n/S /TH\n/ID (node${String(data).padStart(8, '0')})>>`,
    '/CreationDate (D:20261220160812+00\'00\')\n/ModDate (D:20261220160812+00\'00\')',
  ].join('\n');

describe('el mismo manual da el mismo PDF', () => {
  it('numera las celdas en el orden en que aparecen, con el mismo largo', () => {
    // Del 18 al 20-12-2026 los números de los nodos se corrieron en uno sin otro cambio.
    const a = pinStructureIds(Buffer.from(cells(92, 641), 'latin1'));
    const b = pinStructureIds(Buffer.from(cells(93, 642), 'latin1'));
    expect(a.equals(b)).toBe(true);
    expect(a.length).toBe(Buffer.from(cells(92, 641), 'latin1').length);
    const text = a.toString('latin1');
    expect(text).toContain('/ID (node00000000)');
    expect(text).toContain('/Headers [(node00000000)]');
    expect(text).toContain('/ID (node00000001)');
  });

  it('distingue celdas distintas aunque se numeren de nuevo', () => {
    const one = pinStructureIds(Buffer.from(cells(92, 92), 'latin1')).toString('latin1');
    const two = pinStructureIds(Buffer.from(cells(92, 93), 'latin1')).toString('latin1');
    expect(one).not.toBe(two);
  });

  it('pone la fecha de la edición en vez de la de la corrida, con el mismo largo', () => {
    const raw = Buffer.from(cells(1, 2), 'latin1');
    const pinned = pinPdfDates(raw, '2026-12-15').toString('latin1');
    expect(pinned).toContain("/CreationDate (D:20261215000000+00'00')");
    expect(pinned).toContain("/ModDate (D:20261215000000+00'00')");
    expect(pinned.length).toBe(raw.length);
  });
});
