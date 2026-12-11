import { describe, expect, it } from 'vitest';
import type { OfficialKindergarten } from '@/data/kindergartens.generated';
import type { School } from '@/data/schools.generated';
import { loadPlace, mayBePlace, placeNow, placeOsmUrl, withoutOfficialTwins } from '@/lib/places';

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
    expect(mayBePlace('junji-8112001')).toBe(true);
    expect(mayBePlace('integra-85108')).toBe(true);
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

  it('carga el jardín de la JUNJI como jardín oficial, sin enlace a OSM', async () => {
    const jardin = await loadPlace('junji-8112001');
    expect(jardin?.source).toBe('kindergarten');
    expect(jardin?.source === 'kindergarten' && jardin.kindergarten.operator).toBe('junji');
    expect(jardin && placeOsmUrl(jardin)).toBeNull();
  });

  it('un id que no existe queda en null después de cargar', async () => {
    expect(await loadPlace('minsal-1')).toBeNull();
  });
});

describe('jardines de OSM que repiten uno oficial', () => {
  const official: OfficialKindergarten = {
    id: 'junji-1',
    name: 'Los Notros',
    commune: 'Concepción',
    operator: 'junji',
    program: 'direct',
    enrollment: 60,
    lat: -36.8,
    lng: -73.05,
  };
  // 1° de latitud ~ 111 km: 0,0003° ~ 33 m y 0,001° ~ 111 m.
  const osm = (id: string, name: string, dLat: number, kind: School['kind'] = 'kindergarten'): School => ({
    id,
    kind,
    name,
    operator: null,
    religion: null,
    lat: official.lat + dLat,
    lng: official.lng,
  });

  it('quita el que está casi encima, se llame como se llame', () => {
    expect(withoutOfficialTwins([osm('a', 'Otro nombre', 0.0003)], [official])).toEqual([]);
  });

  it('quita el del mismo nombre algo más lejos, aunque diga «Jardín Infantil» y tenga tildes', () => {
    expect(withoutOfficialTwins([osm('b', 'Jardín Infantil Los Notros', 0.001)], [official])).toEqual([]);
  });

  it('deja el de otro nombre a una cuadra, el del mismo nombre lejos y lo que no es jardín', () => {
    const kept = [
      osm('c', 'Pequeños Pasos', 0.001),
      osm('d', 'Los Notros', 0.003),
      osm('e', 'Instituto', 0, 'college'),
    ];
    expect(withoutOfficialTwins(kept, [official]).map((s) => s.id)).toEqual(['c', 'd', 'e']);
  });
});
