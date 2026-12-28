import { describe, expect, it } from 'vitest';
import { mapControlsFit } from '@/hooks/use-map-sheet-inset';

// «Mi ubicación» 42 px y el zoom 82, como en el visor; el riel termina a 268 px.
const LOCATE = 42;
const ZOOM = 82;
const RAIL = 268;

describe('mapControlsFit (botones de abajo a la derecha sobre una hoja)', () => {
  it('con espacio van los dos, sobre la hoja', () => {
    // Teléfono de 664 px con «Cerca de ti» recogida (150 px sobre la atribución).
    expect(mapControlsFit(500, RAIL, LOCATE, ZOOM)).toBe('all');
  });

  it('en un teléfono chico se va primero el zoom, que se reemplaza con dos dedos', () => {
    // iPhone SE (568 px) con la misma hoja.
    expect(mapControlsFit(390, RAIL, LOCATE, ZOOM)).toBe('no-zoom');
  });

  it('con la hoja subida no cabe ninguno: no quedan a medias debajo', () => {
    expect(mapControlsFit(300, RAIL, LOCATE, ZOOM)).toBe('none');
  });

  it('el borde es exacto: los dos con su aire entre ellos y con la hoja y el riel', () => {
    const exact = RAIL + 10 + ZOOM + 10 + LOCATE + 10;
    expect(mapControlsFit(exact, RAIL, LOCATE, ZOOM)).toBe('all');
    expect(mapControlsFit(exact - 1, RAIL, LOCATE, ZOOM)).toBe('no-zoom');
  });
});
