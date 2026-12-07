import { describe, expect, it } from 'vitest';
import { loadPlace, mayBePlace, placeNow, placeOsmUrl } from '@/lib/places';

describe('lugares de la ficha de lugar', () => {
  it('un centro de atracción está a la mano y enlaza a OSM', () => {
    const udec = placeNow('osm-way-113312181');
    expect(udec?.source).toBe('poi');
    expect(udec?.name).toBe('Universidad de Concepción');
    expect(udec && placeOsmUrl(udec)).toBe('https://www.openstreetmap.org/way/113312181');
  });

  it('uno de Salud o Educación se acepta por enlace antes de cargar su dato', () => {
    expect(placeNow('minsal-118302')).toBeNull();
    expect(mayBePlace('minsal-118302')).toBe(true);
    expect(mayBePlace('rbd-4555')).toBe(true);
    expect(mayBePlace('paradero-1')).toBe(false);
  });

  it('carga el establecimiento de Salud y el colegio, sin enlace a OSM', async () => {
    const cesfam = await loadPlace('minsal-118302');
    expect(cesfam?.source).toBe('health');
    expect(cesfam?.name).toBe('Centro de Salud Familiar Boca Sur');
    expect(cesfam && placeOsmUrl(cesfam)).toBeNull();
    const liceo = await loadPlace('rbd-4555');
    expect(liceo?.source).toBe('school');
    expect(placeNow('rbd-4555')?.name).toBe('Liceo Enrique Molina Garmendia');
  });

  it('un id que no existe queda en null después de cargar', async () => {
    expect(await loadPlace('minsal-1')).toBeNull();
  });
});
