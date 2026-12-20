import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { shareCardAlt } from '@/brand/share-card';
import { resolveAnomalies, type Taco } from '@/lib/anomalies';
import { resolveGpsDetours, stopName, type GpsDetourSection } from '@/lib/gps-detours';
import {
  ALT_MAX,
  GPS_SOURCE,
  detourPost,
  detourShareDrawing,
  LOOKS_LIKE_LINK,
  ROUTE_CONTEXT_M,
  detourStreets,
  stopStreets,
  tacoPost,
  tacoShareDrawing,
  tacoStreets,
  usedStreets,
  VISOR_NOTICES_URL,
  VISOR_SITE,
  X_LINK_LENGTH,
  X_MAX,
  xLength,
  type DetourStreets,
} from '@/lib/social-posts';
import { clockLabel } from '@/lib/service-notices';
import { pathMeters, type NamedStreet } from '@/lib/streets-along';
import { parseAnomalies } from '@/realtime/anomalies';
import { anomaliesFixture } from '@/realtime/anomalies.fixtures';
import { parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture, gpsPartialDetoursFixture } from '@/realtime/gps-detours.fixtures';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

// Los desvíos de ejemplo (gps-detours.fixtures.ts) dichos un martes a las 11:00 de Chile.
const MAY = Date.parse('2026-05-12T11:00:00-04:00');
const sections = () => resolveGpsDetours(parseGpsDetours(gpsDetoursFixture(MAY))!, routes.ROUTES, MAY);
const section = (firstStop: string) => sections().find((s) => s.stopIds[0] === `gtfs-stop-${firstStop}`)!;
const links = (text: string) => text.match(LOOKS_LIKE_LINK) ?? [];
const meters = (paths: ReadonlyArray<ReadonlyArray<readonly [number, number]>>) => paths.reduce((sum, p) => sum + pathMeters(p.map(([lat, lng]) => [lat, lng])), 0);

/** Las calles como las cuenta quien arma la pieza: casi todos los paraderos en Lientur, y van por Freire y Paicaví. */
function lienturStreets(s: GpsDetourSection): DetourStreets {
  const used = meters(detourShareDrawing(s, routes.ROUTES).streets);
  return {
    stops: s.stopIds.map((_, i) => (i === s.stopIds.length - 1 ? 'Tucapel' : 'Lientur')),
    used: [
      { name: 'Freire', meters: used * 0.5 },
      { name: 'Castellón', meters: 20 },
      { name: 'Paicaví', meters: used * 0.4 },
    ],
  };
}

describe('xLength', () => {
  it('cuenta como X: 1 por letra con tilde o signo común, 2 por «…», flechas y emojis', () => {
    expect(xLength('Desvío: la 63B')).toBe(14);
    expect(xLength('“O’Higgins”')).toBe(11);
    expect(xLength('…')).toBe(2);
    expect(xLength('↔')).toBe(2);
    expect(xLength('🚌')).toBe(2);
  });

  it(`un enlace vale ${X_LINK_LENGTH}, sea del largo que sea, también un dominio escrito`, () => {
    expect(xLength(VISOR_NOTICES_URL)).toBe(X_LINK_LENGTH);
    expect(xLength(`Mapa: ${VISOR_NOTICES_URL}`)).toBe(6 + X_LINK_LENGTH);
    expect(xLength('conce.patagua.dev')).toBe(X_LINK_LENGTH);
    expect(xLength('Lientur esq. Freire. O’Higgins esq. Orompello.')).toBe(46);
  });
});

describe('borrador de un aviso de desvío', () => {
  it(`para X: ${X_MAX} o menos como los cuenta X, que lo ve el GPS y un solo enlace, el de los avisos del visor, al final`, () => {
    for (const s of sections()) {
      for (const streets of [undefined, lienturStreets(s)]) {
        const { x } = detourPost(s, routes.ROUTES, MAY, streets);
        expect(xLength(x), x).toBeLessThanOrEqual(X_MAX);
        expect(x.startsWith('Desvío: '), x).toBe(true);
        expect(x).toContain('Lo ve el GPS de las micros; puede no haber aviso oficial.');
        expect(links(x)).toEqual([VISOR_NOTICES_URL]);
        expect(x.endsWith(`\n${VISOR_NOTICES_URL}`)).toBe(true);
      }
    }
  });

  it('para Instagram, sin enlaces (ahí no se pueden tocar); la pieza con la dirección del visor, su fuente y su texto alternativo', () => {
    for (const s of sections()) {
      const post = detourPost(s, routes.ROUTES, MAY);
      expect(links(post.instagram), post.instagram).toEqual([]);
      expect(post.instagram).toContain('enlace en el perfil');
      expect(post.card.link).toBe(VISOR_SITE);
      expect(post.card.source).toBe(GPS_SOURCE);
      expect(post.alt.length).toBeLessThanOrEqual(ALT_MAX);
      expect(post.alt).toBe(shareCardAlt(post.card));
    }
  });

  it('con muchas líneas: «las micros de N líneas», sus códigos aparte y, si no caben, primero se quita dónde retoman y después se acortan los códigos', () => {
    const lientur = section('39600');
    const codes = [...new Set(lientur.lines.map((l) => l.code))];
    expect(codes).toHaveLength(27);
    const post = detourPost(lientur, routes.ROUTES, MAY, lienturStreets(lientur));
    expect(post.card.title).toBe('No pasan por 6 paraderos de Lientur');
    expect(post.card.when).toBe('Desde ayer a las 21:01');
    expect(post.card.body).toEqual([
      'Van por Freire y Paicaví.',
      `Dejan el recorrido después de ${stopName(lientur.fromStopId!)} y lo retoman en ${stopName(lientur.toStopId!)}.`,
    ]);
    expect(post.x.split('\n')[0]).toBe('Desvío: las micros de 27 líneas no pasan por 6 paraderos de Lientur desde ayer a las 21:01. Van por Freire y Paicaví.');
    const codeLine = /^Líneas: (.+) y (\d+) más\.$/m.exec(post.x);
    expect(codeLine).not.toBeNull();
    const shown = codeLine![1].split(', ');
    expect(shown).toEqual(codes.slice(0, shown.length));
    expect(shown.length + Number(codeLine![2])).toBe(27);
    // La pieza lleva todas sus insignias, sin repetir.
    expect(post.card.lines.map((l) => l.code)).toEqual(codes);
  });

  it(`si ni lo mínimo cabe en X con las calles de los paraderos, dice cuántos paraderos: la imagen y el enlace dicen cuáles`, () => {
    const lientur = section('39600');
    const long = (name: string) => `Avenida ${name} ${'de la Costanera del Gran Concepción '.repeat(3).trim()}`;
    const names = [long('Uno'), long('Uno'), long('Dos'), long('Dos'), long('Tres'), long('Tres')];
    const post = detourPost(lientur, routes.ROUTES, MAY, { stops: names, used: [] });
    expect(post.card.title).toBe(`No pasan por 6 paraderos de ${long('Uno')} y ${long('Dos')}`);
    expect(xLength(post.x), post.x).toBeLessThanOrEqual(X_MAX);
    expect(post.x.split('\n')[0]).toBe('Desvío: las micros de 27 líneas no pasan por 6 paraderos desde ayer a las 21:01.');
    expect(post.x.endsWith(`\n${VISOR_NOTICES_URL}`)).toBe(true);
  });

  it('sin las calles nombra los paraderos, y sin por dónde van dice dónde dejan y retoman el recorrido', () => {
    const lientur = section('39600');
    const post = detourPost(lientur, routes.ROUTES, MAY);
    expect(post.card.title).toBe('No pasan por 6 paraderos');
    expect(post.card.body).toEqual([`Dejan el recorrido después de ${stopName(lientur.fromStopId!)} y lo retoman en ${stopName(lientur.toStopId!)}.`]);
    // Un solo paradero, por su nombre.
    const one = { ...lientur, stopIds: [lientur.stopIds[0]] };
    expect(detourPost(one, routes.ROUTES, MAY).card.title).toBe(`No pasan por ${stopName(lientur.stopIds[0])}`);
    // Sin puntas conocidas no hay frases.
    const bare = detourPost({ ...lientur, fromStopId: null, toStopId: null }, routes.ROUTES, MAY);
    expect(bare.card.body).toBeUndefined();
  });

  it('una sola línea, en singular, y hasta tres se nombran en la frase', () => {
    const single = sections().find((s) => s.kind === 'linea')!;
    const code = single.lines[0].code;
    const post = detourPost(single, routes.ROUTES, MAY, { stops: [null, null], used: [{ name: 'Freire', meters: 300 }, { name: 'Paicaví', meters: 250 }] });
    expect(post.card.title).toBe('No pasa por 2 paraderos');
    expect(post.card.body?.[0]).toBe('Va por Freire y Paicaví.');
    expect(post.x.startsWith(`Desvío: la ${code} no pasa por 2 paraderos desde ayer a las 21:30. Va por Freire y Paicaví. Deja el recorrido`)).toBe(true);
    expect(post.instagram).toContain(`Línea: ${code} a `);
    expect(post.x).not.toContain('Líneas:');

    const three = section('49137');
    const codes = three.lines.map((l) => l.code);
    expect(codes).toHaveLength(3);
    expect(detourPost(three, routes.ROUTES, MAY).x.startsWith(`Desvío: la ${codes[0]}, la ${codes[1]} y la ${codes[2]} no pasan por 2 paraderos desde las 04:19.`)).toBe(true);
  });

  it('cuando las micros vuelven, la respuesta dice a qué hora de Chile; mientras sigue, no hay respuesta', () => {
    const ended = detourPost(section('49137'), routes.ROUTES, MAY);
    expect(ended.ended).toBe('Ya pasan de nuevo por 2 paraderos: el GPS vio volver las micros a las 10:40.');
    expect(links(ended.ended!)).toEqual([]);
    expect(detourPost(section('39600'), routes.ROUTES, MAY).ended).toBeNull();
  });

  it('si algunas micros siguen pasando, dice «pasan menos micros» y cuántas de cada 10 se desvían, no que no pasan', () => {
    // Juan Antonio Ríos (11-12-2026): de las últimas micros de sus líneas, 32 pasaron y 118 se lo saltaron.
    const [partial] = resolveGpsDetours(parseGpsDetours(gpsPartialDetoursFixture(MAY))!, routes.ROUTES, MAY).filter((s) => s.endedAt == null);
    expect(partial.recent).toEqual({ passed: 32, skipped: 118 });
    const codes = [...new Set(partial.lines.map((l) => l.code))];
    const post = detourPost(partial, routes.ROUTES, MAY, { stops: partial.stopIds.map(() => 'Juan Antonio Ríos'), used: [] });
    const where = `${partial.stopIds.length} paraderos de Juan Antonio Ríos`;
    expect(post.card.title).toBe(`Pasan menos micros por ${where}`);
    expect(post.card.partial).toBe(true);
    const change = `Dejan el recorrido después de ${stopName(partial.fromStopId!)} y lo retoman en ${stopName(partial.toStopId!)}.`;
    expect(post.card.body).toEqual(['8 de cada 10 se desvían.', change]);
    const since = `desde las ${clockLabel(partial.since)}`;
    // En X, con los códigos de sus 7 líneas aparte, no cabe dónde dejan y retoman el recorrido.
    expect(post.x.split('\n')[0]).toBe(`Desvío: 8 de cada 10 micros de ${codes.length} líneas no pasan por ${where} ${since}.`);
    expect(xLength(post.x)).toBeLessThanOrEqual(X_MAX);
    expect(post.instagram).toContain(`8 de cada 10 micros de ${codes.length} líneas no pasan por ${where} ${since}. ${change} Las demás siguen pasando.`);
    expect(post.instagram).toContain('Paraderos con menos micros:');
    expect(post.alt).toContain('Pasan menos micros por');
    expect(post.alt).toContain('8 de cada 10 se desvían.');

    // Una de cada 10, en singular; con las líneas nombradas en la frase.
    const few = { ...partial, lines: partial.lines.slice(0, 1), recent: { passed: 9, skipped: 1 } };
    const one = detourPost(few, routes.ROUTES, MAY, { stops: partial.stopIds.map(() => null), used: [{ name: 'Freire', meters: 400 }] });
    expect(one.card.body).toEqual(['1 de cada 10 se desvía.', 'Va por Freire.', change.replace('Dejan', 'Deja').replace('retoman', 'retoma')]);
    expect(one.x.split('\n')[0]).toBe(`Desvío: 1 de cada 10 micros de la ${few.lines[0].code} no pasa por ${partial.stopIds.length} paraderos ${since}. Va por Freire.`);

    // Si no pasó ninguna, o no se sabe, no pasan.
    for (const recent of [{ passed: 0, skipped: 30 }, null]) {
      const none = detourPost({ ...partial, recent }, routes.ROUTES, MAY);
      expect(none.card.title).toBe(`No pasan por ${partial.stopIds.length} paraderos`);
      expect(none.card.partial).toBeUndefined();
      expect(none.instagram).toContain('Paraderos sin micros:');
      expect(none.instagram).not.toContain('Las demás siguen pasando.');
    }
  });

  it('la respuesta del fin dice desde cuándo volvieron a pasar (la primera micro que volvió), de otro día con su día', () => {
    // La Reconquista (11-12-2026): se supo hace 5 min que volvieron; la primera micro volvió hace 29.
    const [ended] = resolveGpsDetours(parseGpsDetours(gpsPartialDetoursFixture(MAY))!, routes.ROUTES, MAY).filter((s) => s.endedAt != null);
    expect(ended.backAt).toBe(MAY - 29 * 60_000);
    const post = detourPost(ended, routes.ROUTES, MAY);
    expect(post.ended).toBe(`Ya pasan de nuevo por ${stopName(ended.stopIds[0])}: el GPS vio volver las micros a las ${clockLabel(ended.backAt!)}.`);
    // Se supo a la mañana siguiente: la primera micro volvió ayer.
    const night = Date.parse('2026-05-11T23:40:00-04:00');
    expect(detourPost({ ...ended, backAt: night }, routes.ROUTES, MAY).ended).toBe(
      `Ya pasan de nuevo por ${stopName(ended.stopIds[0])}: el GPS vio volver las micros ayer a las 23:40.`,
    );
    // Sin la primera micro, cuándo se supo.
    expect(detourPost({ ...ended, backAt: null }, routes.ROUTES, MAY).ended).toContain(`a las ${clockLabel(ended.endedAt!)}.`);
  });

  it('la pieza lleva la fecha de Chile y el dibujo del visor, con el recorrido de siempre antes y después del tramo', () => {
    const lientur = section('39600');
    const { card } = detourPost(lientur, routes.ROUTES, MAY);
    expect(card.date).toBe('12 may 2026');
    const d = card.drawing;
    expect(d.skipped.length).toBeGreaterThan(0);
    expect(d.streets.length).toBeGreaterThan(0);
    expect(d.ends).toHaveLength(2);
    expect(d.stops.length).toBeGreaterThanOrEqual(lientur.stopIds.length);
    expect(d.route.length).toBeGreaterThan(0);
    for (const p of d.route) expect(pathMeters(p.map(([lat, lng]) => [lat, lng]))).toBeLessThanOrEqual(ROUTE_CONTEXT_M + 1);
    // Sin calle ajustada, no hay por dónde van.
    expect(detourPost(section('39660'), routes.ROUTES, MAY).card.drawing.streets).toEqual([]);
  });
});

describe('calles del desvío con las del mapa base', () => {
  it('la de cada paradero por el trazado de su línea, y por dónde van', () => {
    const lientur = section('39600');
    const directions = lientur.lines.map((l) => routes.ROUTES.find((r) => r.id === l.routeId)!.directions!.find((d) => d.directionId === l.directionId)!);
    const drawing = detourShareDrawing(lientur, routes.ROUTES);
    const [detour] = drawing.streets;
    const half = Math.floor(detour.length / 2);
    const streets = [
      // Una calle por cada trazado de las líneas (el mismo nombre): todos los paraderos quedan en ella.
      { name: 'Del recorrido', lines: directions.map((d) => d.path.map(([lat, lng]) => [lat, lng] as [number, number])) },
      { name: 'Primera', lines: [detour.slice(0, half + 1).map(([lat, lng]) => [lat, lng] as [number, number])] },
      { name: 'Segunda', lines: [detour.slice(half).map(([lat, lng]) => [lat, lng] as [number, number])] },
    ];
    const found = detourStreets(lientur, routes.ROUTES, streets);
    expect(found.stops).toEqual(lientur.stopIds.map(() => 'Del recorrido'));
    expect(found.used.map((s) => s.name)).toContain('Primera');
    expect(found.used.map((s) => s.name)).toContain('Segunda');
    const post = detourPost(lientur, routes.ROUTES, MAY, found);
    expect(post.card.title).toBe('No pasan por 6 paraderos de Del recorrido');
    expect(post.card.body?.[0]).toBe('Van por Primera y Segunda.');
    // En el mapa van los nombres de las calles que dice, cada uno en su trozo más largo del dibujo.
    expect(post.labels.map((l) => l.name)).toEqual(['Del recorrido', 'Primera', 'Segunda']);
    const [first] = post.labels.filter((l) => l.name === 'Primera');
    expect(first.path.length).toBeGreaterThan(1);
    expect(found.runs!.used.filter((r) => r.name === 'Primera').every((r) => r.meters <= meters([first.path]) + 1e-6)).toBe(true);
    // Sin calles del mapa base, nada que nombrar.
    expect(detourStreets(lientur, routes.ROUTES, [])).toEqual({ stops: lientur.stopIds.map(() => null), used: [], runs: { skipped: [], used: [] } });
    expect(detourPost(lientur, routes.ROUTES, MAY).labels).toEqual([]);
  });
});

// Los tacos de ejemplo (anomalies.fixtures.ts) dichos el sábado 12 dic 2026 a las 08:10 de Chile.
const DEC = Date.parse('2026-12-12T08:10:00-03:00');
const tacos = () => resolveAnomalies(parseAnomalies(anomaliesFixture(DEC))!, routes.ROUTES).tacos;
const taco = (fromStop: string) => tacos().find((t) => t.fromStopId === `gtfs-stop-${fromStop}`)!;

type Point = readonly [number, number];
const M_PER_LAT = 110_540;
const mPerLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** Distancia de un punto a una línea, en metros (en el plano del lugar: trechos de cientos de metros). */
function metersToPath(path: readonly Point[], [lat, lng]: Point): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const ax = (path[i - 1][1] - lng) * mPerLng(lat);
    const ay = (path[i - 1][0] - lat) * M_PER_LAT;
    const dx = (path[i][1] - lng) * mPerLng(lat) - ax;
    const dy = (path[i][0] - lat) * M_PER_LAT - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/**
 * Las calles del mapa base alrededor de un taco: la del trecho (el trazado de
 * su primera línea, con su nombre) y una recta de 400 m que lo cruza a 20 m de
 * cada punta, como las esquinas de la fuente, que no quedan justo en el cruce.
 */
function tacoStreetsAround(t: Taco, own: string, fromName: string, toName: string): NamedStreet[] {
  const line = t.lines[0];
  const direction = routes.ROUTES.find((r) => r.id === line.routeId)!.directions!.find((d) => d.directionId === line.directionId)!;
  const { trecho } = tacoShareDrawing(t, routes.ROUTES);
  const [a, b] = [trecho[0], trecho[trecho.length - 1]];
  // Hacia dónde va el trecho, en metros, y su perpendicular.
  const ux = (b[1] - a[1]) * mPerLng(a[0]);
  const uy = (b[0] - a[0]) * M_PER_LAT;
  const norm = Math.hypot(ux, uy);
  const [ex, ey] = [ux / norm, uy / norm];
  const cross = (name: string, [lat, lng]: Point, ahead: number): NamedStreet => {
    const at = (meters: number): [number, number] => [lat + (ey * ahead - ex * meters) / M_PER_LAT, lng + (ex * ahead + ey * meters) / mPerLng(lat)];
    return { name, lines: [[at(-200), at(200)]] };
  };
  return [
    { name: own, lines: [direction.path.map(([lat, lng]): [number, number] => [lat, lng])] },
    cross(fromName, a, -20),
    cross(toName, b, 20),
  ];
}

describe('borrador de un aviso de taco', () => {
  it('nombra la calle del trecho y las esquinas de sus puntas por el mapa base, aunque el paradero diga «Gral.» u «Oriente»', () => {
    const paicavi = taco('39615');
    const calles = tacoStreets(paicavi, routes.ROUTES, tacoStreetsAround(paicavi, 'Avenida Paicaví', 'Paredes', 'General Cruz'));
    expect(calles.stops).toEqual(paicavi.stopIds.map(() => 'Avenida Paicaví'));
    expect(calles.from?.name).toBe('Paredes');
    expect(calles.to?.name).toBe('General Cruz');
    expect(calles.from!.path.length).toBeGreaterThan(1);

    const mayo = taco('39637');
    const otra = tacoStreets(mayo, routes.ROUTES, tacoStreetsAround(mayo, 'Avenida 21 de Mayo', 'Argomedo', 'Magallanes'));
    expect(stopName(mayo.fromStopId)).toContain('Argomedo Oriente');
    expect(tacoPost(mayo, routes.ROUTES, DEC, otra).card.title).toBe('Avenida 21 de Mayo, de Argomedo a Magallanes');
  });

  it('la pieza: la calle con sus esquinas, las dos velocidades, desde cuándo, cuánto se tarda y cuántas micros lo muestran', () => {
    const paicavi = taco('39615');
    const calles = tacoStreets(paicavi, routes.ROUTES, tacoStreetsAround(paicavi, 'Avenida Paicaví', 'Paredes', 'General Cruz'));
    const { card, labels } = tacoPost(paicavi, routes.ROUTES, DEC, calles);
    expect(card.kind).toBe('taco');
    expect(card.date).toBe('12 dic 2026');
    expect(card.title).toBe('Avenida Paicaví, de Paredes a General Cruz');
    expect([card.kmh, card.typicalKmh]).toEqual([6.8, 18.6]);
    expect(card.since).toBe('desde las 07:46');
    expect(card.body).toEqual(['Recorrer sus 815 m toma 7 min en vez de 3.', 'Lo muestran 5 de las 6 micros que pasaron.']);
    expect(card.link).toBe(VISOR_SITE);
    expect(card.source).toBe(GPS_SOURCE);
    // Todas sus insignias, sin repetir.
    const codes = card.lines.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toEqual([...new Set(paicavi.lines.map((l) => l.code))]);
    // En el mapa, el nombre de la calle del trecho y los de sus dos puntas.
    expect(labels.map((l) => l.name)).toEqual(['Avenida Paicaví', 'Paredes', 'General Cruz']);
  });

  it(`para X: ${X_MAX} o menos, qué y dónde con las dos velocidades primero, que lo mide el GPS y el enlace de los avisos al final; si no cabe, se acortan los códigos`, () => {
    const paicavi = taco('39615');
    const calles = tacoStreets(paicavi, routes.ROUTES, tacoStreetsAround(paicavi, 'Avenida Paicaví', 'Paredes', 'General Cruz'));
    for (const t of tacos()) {
      for (const streets of [undefined, t === paicavi ? calles : undefined]) {
        const { x } = tacoPost(t, routes.ROUTES, DEC, streets);
        expect(xLength(x), x).toBeLessThanOrEqual(X_MAX);
        expect(x.startsWith('Taco fuera de lo común '), x).toBe(true);
        expect(x).toContain('Lo mide el GPS de las micros.');
        expect(links(x)).toEqual([VISOR_NOTICES_URL]);
        expect(x.endsWith(`\n${VISOR_NOTICES_URL}`)).toBe(true);
      }
    }
    const { x } = tacoPost(paicavi, routes.ROUTES, DEC, calles);
    expect(x.split('\n')[0]).toBe(
      'Taco fuera de lo común en Avenida Paicaví, de Paredes a General Cruz, desde las 07:46: las micros van a 7 km/h y lo común a esta hora es 19 km/h.',
    );
    expect(x.split('\n')[1]).toBe('Recorrer sus 815 m toma 7 min en vez de 3.');
    const codes = [...new Set(paicavi.lines.map((l) => l.code))];
    const codeLine = /^Líneas: (.+) y (\d+) más\.$/m.exec(x);
    expect(codeLine).not.toBeNull();
    const shown = codeLine![1].split(', ');
    expect(shown).toEqual(codes.slice(0, shown.length));
    expect(shown.length + Number(codeLine![2])).toBe(codes.length);
  });

  it('para Instagram, sin enlaces: la frase entera, los paraderos del trecho y las líneas; texto alternativo como el de la pieza', () => {
    const paicavi = taco('39615');
    const calles = tacoStreets(paicavi, routes.ROUTES, tacoStreetsAround(paicavi, 'Avenida Paicaví', 'Paredes', 'General Cruz'));
    const post = tacoPost(paicavi, routes.ROUTES, DEC, calles);
    expect(links(post.instagram), post.instagram).toEqual([]);
    expect(post.instagram.startsWith('Taco fuera de lo común · 12 dic 2026\n\n')).toBe(true);
    expect(post.instagram).toContain(
      'En Avenida Paicaví, de Paredes a General Cruz, las micros van a 7 km/h desde las 07:46; lo común a esta hora es 19 km/h. Recorrer sus 815 m toma 7 min en vez de 3. Lo muestran 5 de las 6 micros que pasaron.',
    );
    expect(post.instagram).toContain(`Paraderos del trecho:\n${paicavi.stopIds.map((id) => `· ${stopName(id)}`).join('\n')}`);
    expect(post.instagram).toContain(`Líneas: ${[...new Set(paicavi.lines.map((l) => l.code))].join(', ')}.`);
    expect(post.instagram).toContain('enlace en el perfil');
    expect(post.alt).toBe(shareCardAlt(post.card));
    expect(post.alt.length).toBeLessThanOrEqual(ALT_MAX);
  });

  it('sin las calles, entre sus dos paraderos; con la calle pero sin esquinas, la calle y entre qué paraderos', () => {
    const paicavi = taco('39615');
    const between = `entre ${stopName(paicavi.fromStopId)} y ${stopName(paicavi.toStopId)}`;
    const bare = tacoPost(paicavi, routes.ROUTES, DEC);
    expect(bare.card.title).toBe(`E${between.slice(1)}`);
    expect(bare.card.body).toEqual(['Recorrer sus 815 m toma 7 min en vez de 3.', 'Lo muestran 5 de las 6 micros que pasaron.']);
    expect(bare.x.split('\n')[0]).toBe(`Taco fuera de lo común ${between} desde las 07:46: las micros van a 7 km/h y lo común a esta hora es 19 km/h.`);
    expect(bare.labels).toEqual([]);

    // La 21 de Mayo hasta Laguna Redonda: ese paradero no es de esquina.
    const mayo = taco('39637');
    const corta = { ...mayo, stopIds: mayo.stopIds.slice(0, 2), toStopId: mayo.stopIds[1] };
    expect(stopName(corta.toStopId)).not.toContain('esq.');
    const calles = tacoStreets(corta, routes.ROUTES, tacoStreetsAround(corta, 'Avenida 21 de Mayo', 'Argomedo', 'Magallanes'));
    expect(calles.to).toBeNull();
    const post = tacoPost(corta, routes.ROUTES, DEC, calles);
    expect(post.card.title).toBe('Avenida 21 de Mayo');
    expect(post.card.body?.[0]).toBe(`Entre ${stopName(corta.fromStopId)} y ${stopName(corta.toStopId)}.`);
    expect(post.labels.map((l) => l.name)).toEqual(['Avenida 21 de Mayo']);
  });

  it('cuánto se tarda, con los km/h que dice la pieza: a menos de 1 km/h dice 1 y el tiempo a 1 km/h', () => {
    const parado = tacoPost({ ...taco('39615'), kmh: 0.2 }, routes.ROUTES, DEC);
    expect(parado.x.split('\n')[0]).toContain('las micros van a 1 km/h');
    // 815 m: 49 min a 1 km/h y 3 a 19.
    expect(parado.card.body?.[0]).toBe('Recorrer sus 815 m toma 49 min en vez de 3.');
  });

  it(`si ni lo mínimo cabe en X con las esquinas, va solo la calle del trecho`, () => {
    const paicavi = taco('39615');
    const own = `Avenida Paicaví ${'de la Costanera del Gran Concepción '.repeat(2).trim()}`;
    const calles = tacoStreets(paicavi, routes.ROUTES, tacoStreetsAround(paicavi, own, 'Paredes', 'General Cruz'));
    const { card, x } = tacoPost(paicavi, routes.ROUTES, DEC, calles);
    expect(card.title).toBe(`${own}, de Paredes a General Cruz`);
    expect(xLength(x), x).toBeLessThanOrEqual(X_MAX);
    expect(x.split('\n')[0]).toBe(`Taco fuera de lo común en ${own} desde las 07:46: las micros van a 7 km/h y lo común a esta hora es 19 km/h.`);
    expect(x.endsWith(`\n${VISOR_NOTICES_URL}`)).toBe(true);
  });

  it('cuánto se tarda va solo si es más que lo común; la respuesta de cuando ya no se ve dice a qué hora de Chile', () => {
    const paicavi = taco('39615');
    // 100 m: 1 min a 6,8 km/h y 1 min a 18,6.
    const corto = tacoPost({ ...paicavi, meters: 100 }, routes.ROUTES, DEC);
    expect(corto.card.body).toEqual(['Lo muestran 5 de las 6 micros que pasaron.']);
    expect(corto.x).not.toContain('Recorrer');
    expect(tacoPost(paicavi, routes.ROUTES, DEC).ended).toBeNull();
    const calles = tacoStreets(paicavi, routes.ROUTES, tacoStreetsAround(paicavi, 'Avenida Paicaví', 'Paredes', 'General Cruz'));
    const ended = tacoPost(paicavi, routes.ROUTES, DEC, calles, Date.parse('2026-12-12T08:40:00-03:00')).ended;
    expect(ended).toBe('Ya no se ve el taco en Avenida Paicaví, de Paredes a General Cruz: el GPS dejó de verlo a las 08:40.');
    expect(links(ended!)).toEqual([]);
  });

  it('el dibujo: el trecho del mapa del visor y sus paraderos sobre la línea', () => {
    for (const t of tacos()) {
      const { trecho, stops } = tacoShareDrawing(t, routes.ROUTES);
      expect(trecho.length).toBeGreaterThan(1);
      expect(stops).toHaveLength(t.stopIds.length);
      for (const stop of stops) expect(metersToPath(trecho, stop)).toBeLessThan(1);
      // El trecho mide lo que dice el detector, con lo que se aparta el trazado del GTFS de los paraderos.
      expect(Math.abs(pathMeters(trecho.map(([lat, lng]) => [lat, lng])) - t.meters)).toBeLessThan(t.meters * 0.25);
    }
  });
});

describe('calles que se nombran', () => {
  it('los paraderos sin micros se nombran por las menos calles, tres como mucho, que tienen dos tercios de ellos, en el orden del tramo', () => {
    expect(stopStreets(['Lientur', 'Lientur', 'Lientur', 'Tucapel'])).toEqual(['Lientur']);
    expect(stopStreets(['Víctor Lamas', 'Esmeralda'])).toEqual(['Víctor Lamas', 'Esmeralda']);
    expect(stopStreets(['Lientur', 'O’Higgins', 'O’Higgins', 'Tucapel', 'Tucapel', null])).toEqual(['O’Higgins', 'Tucapel']);
    expect(stopStreets(['A', 'B', 'C', 'B', 'D', 'E'])).toEqual(['A', 'B', 'C']);
    expect(stopStreets(['A', 'B', 'C', 'D', 'E', 'F'])).toEqual([]);
    expect(stopStreets([null, null])).toEqual([]);
    expect(stopStreets([])).toEqual([]);
  });

  it('por dónde van: las calles con buena parte del camino, tres como mucho, en el orden en que las recorren', () => {
    const stretches = [
      { name: 'A', meters: 50 },
      { name: 'B', meters: 400 },
      { name: 'C', meters: 90 },
      { name: 'D', meters: 300 },
      { name: 'E', meters: 200 },
      { name: 'F', meters: 120 },
    ];
    // Con 1000 m, cuenta desde 200 m (la quinta parte).
    expect(usedStreets(stretches, 1000)).toEqual(['B', 'D', 'E']);
    // Con 300 m, desde 80 m: entran cinco y quedan las tres más largas, en su orden.
    expect(usedStreets(stretches, 300)).toEqual(['B', 'D', 'E']);
    expect(usedStreets([{ name: 'X', meters: 300 }, { name: 'Y', meters: 500 }, { name: 'Z', meters: 400 }], 1200)).toEqual(['X', 'Y', 'Z']);
  });
});
