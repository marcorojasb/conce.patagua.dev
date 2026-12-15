import { describe, expect, it } from 'vitest';
import {
  ROUTE_MODE_LABEL,
  routeMode,
  compareRouteCodes,
  directionCode,
  groupByCorridor,
  groupByLine,
  groupDetail,
  isInterurban,
  lineFamily,
  lineOperatorName,
  matchGroupQuery,
  matchesRouteQuery,
  rankRoutes,
  routeCodeKey,
  routeMatchScore,
  routeDirectionsLabel,
  routeGroupContext,
  routeLineName,
  routeLiveryName,
  lineLiveryName,
  routePillCode,
  routeShortName,
  searchGroups,
} from '@/lib/route-labels';
import { BADGE_NAME_BY_ROUTE, BADGE_NAMES, BUS_LINES, LIVERY_LINES, interurbanOperator } from '@/data/bus-lines';
import { GTFS_BUS_ROUTES } from '@/data/gtfs-bus-routes.generated';
import type { Route, RouteDirection } from '@/types/transport';

function direction(directionId: 0 | 1, destination: string): RouteDirection {
  return { directionId, headsign: `Op ${destination}`, destination, path: [], stops: [] };
}

describe('routeShortName', () => {
  it('quita el código que ya se muestra aparte', () => {
    expect(routeShortName({ code: '02A', name: '02A: Centinela I - Mirador del Pacífico' })).toBe(
      'Centinela I - Mirador del Pacífico',
    );
    expect(routeShortName({ code: 'L1', name: 'Biotrén L1 · Hualqui ↔ Mercado Talcahuano' })).toBe(
      'Hualqui ↔ Mercado Talcahuano',
    );
    expect(routeShortName({ code: '17 O', name: '17 O: Lomas de San Sebastián' })).toBe('Lomas de San Sebastián');
  });

  it('usa los destinos oficiales de cada sentido, en el orden de las letras de la píldora', () => {
    const name = 'Vía Láctea 10N - Los Bloques - Vía Láctea 10A - Centinela';
    // 10A/N: la A va a Centinela y la N a Los Bloques.
    expect(
      routeShortName({ code: '10AN', name, directions: [direction(1, 'Los Bloques'), direction(0, 'Centinela')] }),
    ).toBe('Centinela ↔ Los Bloques');
    expect(routeShortName({ code: '70F', name: 'Las Bahías 70F - Nonguén', directions: [direction(1, 'Nonguén')] })).toBe(
      'Hacia Nonguén',
    );
  });

  it('deja el nombre tal cual si no empieza con el código', () => {
    expect(routeShortName({ code: '201', name: 'Concepción ↔ Santa Juana' })).toBe('Concepción ↔ Santa Juana');
    expect(routeShortName({ code: '201', name: '201:' })).toBe('201:');
  });
});

describe('routeCodeKey', () => {
  it('iguala códigos escritos de distintas formas', () => {
    expect(routeCodeKey('201 AU')).toBe(routeCodeKey('201-AU'));
    // La 201-AU es la 201: enlaces y listas viejas llegan a ella.
    expect(routeCodeKey('201-AU')).toBe(routeCodeKey('201'));
    expect(routeCodeKey('02a')).toBe('2A');
    expect(routeCodeKey('10 J')).toBe('10J');
    expect(routeCodeKey('B02')).toBe('B02');
    expect(routeCodeKey('80J-Y')).toBe('80JY');
    // La píldora de la línea completa ("30Q/E") es el mismo código.
    expect(routeCodeKey('30Q/E')).toBe('30QE');
    expect(routeCodeKey('23B/S')).toBe(routeCodeKey('23BS'));
  });
});

describe('matchesRouteQuery', () => {
  const route10AN = {
    code: '10AN',
    name: 'Vía Láctea 10N - Los Bloques - Vía Láctea 10A - Centinela',
    operator: 'Vía Láctea',
    directions: [
      { ...direction(0, 'Centinela'), variant: '10A', headsign: 'Vía Láctea 10A - Centinela' },
      { ...direction(1, 'Los Bloques'), variant: '10N', headsign: 'Vía Láctea 10N - Los Bloques' },
    ],
  };
  const route201AU = {
    code: '201-AU',
    name: '201-AU - Santa Juana - 201-AU - Concepción',
    operator: 'Operador no informado en el GTFS',
    directions: [],
  };

  it('encuentra por código, variante de un sentido o código escrito de otra forma', () => {
    expect(matchesRouteQuery(route10AN, '10an')).toBe(true);
    expect(matchesRouteQuery(route10AN, '10A')).toBe(true);
    expect(matchesRouteQuery(route10AN, '10 n')).toBe(true);
    expect(matchesRouteQuery(route10AN, '10P')).toBe(false);
    expect(matchesRouteQuery(route201AU, '201 au')).toBe(true);
  });

  it('encuentra por la etiqueta que muestra la píldora', () => {
    const route30QE = {
      code: '30QE',
      name: '30Q - Penco Chico - 30E - Higueras',
      operator: 'Expresos Chiguayante',
      directions: [
        { ...direction(0, 'Higueras'), variant: '30Q', headsign: '30Q - Higueras' },
        { ...direction(1, 'Penco Chico'), variant: '30E', headsign: '30E - Penco Chico' },
      ],
    };
    const route23BS = {
      code: '23BS',
      name: '23B - Lomas - 23S - Centro',
      operator: 'Buses Base',
      directions: [
        { ...direction(0, 'Centro'), variant: '23B', headsign: '23B - Centro' },
        { ...direction(1, 'Lomas'), variant: '23S', headsign: '23S - Lomas' },
      ],
    };
    expect(matchesRouteQuery(route30QE, '30Q/E')).toBe(true);
    expect(matchesRouteQuery(route30QE, '30q/')).toBe(true);
    expect(matchesRouteQuery(route23BS, '23B/S')).toBe(true);
    expect(matchesRouteQuery(route10AN, '10A/N')).toBe(true);
    expect(matchesRouteQuery(route23BS, '30Q/E')).toBe(false);
  });

  it('encuentra por destino u operador sin importar tildes', () => {
    expect(matchesRouteQuery(route10AN, 'centinela')).toBe(true);
    expect(matchesRouteQuery(route10AN, 'via lactea')).toBe(true);
    expect(matchesRouteQuery(route201AU, 'concepcion')).toBe(true);
    expect(matchesRouteQuery(route201AU, 'tomé')).toBe(false);
  });
});

describe('lineFamily', () => {
  it('agrupa variantes por número de línea', () => {
    expect(lineFamily('30Q')).toBe('30');
    expect(lineFamily('02A')).toBe('2');
    expect(lineFamily('10 J')).toBe('10');
    expect(lineFamily('201')).toBe('201');
    // Biobús es la unidad de negocio B0: B01 y B02 son la misma línea.
    expect(lineFamily('B01')).toBe('B0');
    expect(lineFamily('B02')).toBe('B0');
  });
});

describe('compareRouteCodes', () => {
  it('ordena de forma natural', () => {
    expect(['30Q', '201', '10B', '02A', '10A'].sort(compareRouteCodes)).toEqual(['02A', '10A', '10B', '30Q', '201']);
  });
});

describe('isInterurban', () => {
  it('reconoce todas las redes interurbanas, no solo la del 201', () => {
    expect(isInterurban({ network: 'Interurbano Santa Juana' })).toBe(true);
    expect(isInterurban({ network: 'Interurbano Tomé' })).toBe(true);
    expect(isInterurban({ network: 'Interurbano Lota' })).toBe(true);
    expect(isInterurban({ network: 'GTFS Gran Concepción' })).toBe(false);
    expect(isInterurban({})).toBe(false);
  });
});

describe('routePillCode y directionCode', () => {
  // Los recorridos tal como los arma src/data/routes.ts desde el GTFS oficial.
  const byCode = (code: string): Pick<Route, 'code' | 'directions'> => {
    const route = GTFS_BUS_ROUTES.find((r) => r.ref === code);
    if (!route) throw new Error(`sin ${code}`);
    const directions = (route.directions ?? []).map(
      (d): RouteDirection => ({ directionId: d.directionId, headsign: d.headsign, variant: d.variant, path: [], stops: [] }),
    );
    return { code: route.ref, directions };
  };

  it('junta los dos letreros cuando solo cambia la última letra', () => {
    expect(routePillCode(byCode('30QE'))).toBe('30Q/E');
    expect(routePillCode(byCode('20VA'))).toBe('20V/A');
    expect(routePillCode(byCode('23BS'))).toBe('23B/S');
    expect(routePillCode(byCode('02AD'))).toBe('02A/D');
  });

  it('deja el código cuando los dos sentidos dicen lo mismo, hay uno solo o no hay letrero', () => {
    expect(routePillCode(byCode('201'))).toBe('201');
    expect(routePillCode(byCode('02C-Y'))).toBe('02C-Y');
    expect(routePillCode(byCode('80J-Y'))).toBe('80J-Y');
    expect(routePillCode(byCode('401'))).toBe('401');
    expect(routePillCode({ code: 'L1' })).toBe('L1');
  });

  it('dos letreros que difieren en más que la última letra van completos, en orden de sentido', () => {
    const route = {
      code: 'X1',
      directions: [direction(1, 'B'), direction(0, 'A')].map((d, i) => ({ ...d, variant: i === 0 ? '11B' : '10A' })),
    };
    expect(routePillCode(route)).toBe('10A/11B');
  });

  it('por sentido: el letrero de ese sentido, o el código de la línea si no tiene', () => {
    expect(directionCode(byCode('30QE'), 0)).toBe('30Q');
    expect(directionCode(byCode('30QE'), 1)).toBe('30E');
    expect(directionCode(byCode('23BS'), 1)).toBe('23S');
    expect(directionCode(byCode('201'), 0)).toBe('201');
    expect(directionCode(byCode('02C-Y'), 1)).toBe('02C');
    expect(directionCode(byCode('80J-Y'), 0)).toBe('80J');
    expect(directionCode(byCode('401'), 1)).toBe('401');
    // Un sentido que la línea no tiene: el código de la línea.
    expect(directionCode(byCode('02C-Y'), 0)).toBe('02C-Y');
    // Sin sentido (ambos o Biotrén): el de la línea completa.
    expect(directionCode(byCode('30QE'), null)).toBe('30Q/E');
    expect(directionCode({ code: 'L1' }, null)).toBe('L1');
  });
});

// Los recorridos tal como los arma src/data/routes.ts desde el GTFS oficial
// (sin trazados ni paraderos, que la lista no usa).
const GTFS = GTFS_BUS_ROUTES.map((r) => ({
  id: r.id,
  code: r.ref,
  name: r.name,
  operator: lineOperatorName(r.ref, r.operator) ?? interurbanOperator(r.network) ?? 'Operador sin confirmar',
  network: r.network,
  directions: (r.directions ?? []).map(
    (d): RouteDirection => ({
      directionId: d.directionId,
      headsign: d.headsign,
      variant: d.variant,
      destination: d.destination,
      path: [],
      stops: [],
    }),
  ),
}));
const URBAN = GTFS.filter((r) => !isInterurban(r));
const INTERURBAN = GTFS.filter((r) => isInterurban(r));
const LINES = groupByLine(URBAN);
const line = (number: string) => {
  const group = LINES.find((g) => g.number === number);
  if (!group) throw new Error(`sin línea ${number}`);
  return group;
};
const codes = (group: { routes: Array<{ code: string }> }) => group.routes.map((r) => r.code);
const summary = (query: string) =>
  searchGroups(LINES, query).map((g) => `${g.number}:${g.match ?? codes(g).join(',')}`);

describe('routeShortName y routeDirectionsLabel con el GTFS', () => {
  const byRef = (code: string) => GTFS.find((r) => r.code === code)!;

  it('el primer destino es el de la primera letra de la píldora', () => {
    expect(routePillCode(byRef('10AN'))).toBe('10A/N');
    expect(routeShortName(byRef('10AN'))).toBe('Centinela ↔ Los Bloques');
    expect(routePillCode(byRef('14HT'))).toBe('14H/T');
    expect(routeShortName(byRef('14HT'))).toBe('San Vicente ↔ Coquimbo');
    expect(routeShortName(byRef('401'))).toBe('Concepción ↔ Tomé');
  });

  it('con un solo sentido la fila empieza con mayúscula; la frase con el código, no', () => {
    expect(byRef('401Y').directions).toHaveLength(1);
    expect(routeShortName(byRef('401Y'))).toMatch(/^Hacia /);
    expect(routeDirectionsLabel(byRef('401Y'))).toMatch(/^401Y a /);
  });

  it('dice lo que muestra cada letrero', () => {
    expect(routeDirectionsLabel(byRef('10AN'))).toBe('10A a Centinela, 10N a Los Bloques');
    expect(routeDirectionsLabel(byRef('80KH'))).toBe('80K a San Vicente, 80H a Hualqui');
    expect(routeDirectionsLabel({ code: 'L1' })).toBeNull();
  });
});

describe('groupByLine', () => {
  it('toda línea urbana del GTFS tiene nombre y comunas curados en bus-lines.ts', () => {
    const curated = new Set(BUS_LINES.map((l) => l.number));
    for (const group of LINES) {
      expect(curated.has(group.number!), `línea ${group.number} (${codes(group).join(', ')})`).toBe(true);
      expect(group.communes.length).toBeGreaterThan(0);
    }
  });

  it('ordena por número de unidad de negocio, como las señales de paradero, con Biobús al final', () => {
    const numbers = LINES.map((g) => g.number);
    expect(numbers.slice(0, 4)).toEqual(['02', '10', '11', '12']);
    expect(numbers.indexOf('18')).toBeLessThan(numbers.indexOf('20'));
    expect(numbers.at(-2)).toBe('90');
    expect(numbers.at(-1)).toBe('B0');
    expect(line('B0').name).toBe('Biobús');
    // Dentro de la línea, por código.
    expect(codes(line('10'))).toEqual(['10AN', '10BO', '10CP', '10DM', '10JL', '10TK']);
  });

  it('nombra la línea por su empresa y no por el letrero del GTFS', () => {
    expect(line('10').name).toBe('Vía Láctea');
    expect(line('14').name).toBe('Chiguayante Sur');
    // Como la micro, sin «Buses» delante.
    expect(line('65').name).toBe('Cóndor');
    expect(line('65').operators).toEqual(['Cóndor']);
    expect(line('22').name).toBe('San Pedro');
    expect(line('12').name).toBe('Nueva Sotrapel');
    expect(groupDetail(line('14'))).toBe('Chiguayante ↔ Talcahuano');
    expect(groupDetail(line('72'))).toBe('Concepción');
  });

  it('en la segunda línea, San Pedro de la Paz va corta para que quepa en un teléfono', () => {
    expect(groupDetail(line('21'))).toBe('San Pedro ↔ Concepción');
    expect(groupDetail(line('20'))).toBe('San Pedro ↔ Talcahuano');
    expect(groupDetail(line('40'))).toBe('Hualpén ↔ San Pedro');
    // La lista completa (el title del encabezado) y la búsqueda siguen con el nombre entero.
    expect(line('21').communes).toContain('San Pedro de la Paz');
  });

  it('la 31 y la 32 son «Ruta del Mar»: las separa el número', () => {
    expect(line('31').name).toBe('Ruta del Mar');
    expect(line('32').name).toBe('Ruta del Mar');
    expect(codes(line('31'))).toEqual(['31DF']);
    expect(codes(line('32'))).toEqual(['32EG', '32JK']);
  });

  it('la 50 es una línea con dos letreros: cada fila suelta dice el suyo', () => {
    const fifty = line('50');
    expect(fifty.name).toBe('Campanil y Denavi Sur');
    expect(fifty.operators).toEqual(['Buses Campanil', 'Denavi Sur']);
    // La 50S-Y, nueva en 2026, es de Campanil como la 50S.
    const [sy, su, yp] = fifty.routes;
    expect(codes(fifty)).toEqual(['50S-Y', '50SU', '50YP']);
    expect(routeGroupContext(fifty, sy)).toBe('50 · Buses Campanil');
    expect(routeGroupContext(fifty, su)).toBe('50 · Buses Campanil');
    expect(routeGroupContext(fifty, yp)).toBe('50 · Denavi Sur');
    expect(routeGroupContext(line('10'), line('10').routes[0])).toBe('10 · Vía Láctea');
  });

  it('sin nombre curado usa la empresa del letrero', () => {
    const [group] = groupByLine([{ code: '57YP', name: 'x', operator: 'Denavi Sur', network: 'GTFS Gran Concepción' }]);
    expect(group).toMatchObject({ number: '57', name: 'Denavi Sur', communes: [] });
  });
});

describe('lineOperatorName', () => {
  it('la empresa de la línea, no la del letrero, salvo en la 50', () => {
    expect(lineOperatorName('65DQ', 'Buses Condor')).toBe('Cóndor');
    expect(lineOperatorName('31DF', 'Ruta del Mar')).toBe('Ruta del Mar');
    expect(lineOperatorName('32EG', 'Ruta del Mar')).toBe('Ruta del Mar');
    expect(lineOperatorName('B02', 'Biobus')).toBe('Biobús');
    expect(lineOperatorName('50SU', 'Buses Campanil')).toBe('Buses Campanil');
    expect(lineOperatorName('50YP', 'Denavi Sur')).toBe('Denavi Sur');
    // Interurbanos y líneas fuera de la tabla: el del letrero (o ninguno).
    expect(lineOperatorName('401', undefined)).toBeUndefined();
    expect(lineOperatorName('57YP', 'Denavi Sur')).toBe('Denavi Sur');
  });
});

describe('routeLineName', () => {
  const urban = (code: string, operator: string) => ({ code, type: 'micro' as const, operator, network: 'GTFS Gran Concepción' });
  it('el nombre de la línea bajo el código: la empresa, el corredor o Biotrén', () => {
    expect(routeLineName(urban('24MF', 'San Remo'))).toBe('San Remo');
    // Sin «Buses», también en la 22, la 23 y la 32.
    expect(routeLineName(urban('65DQ', 'Buses Condor'))).toBe('Cóndor');
    expect(routeLineName(urban('18PY', 'Buses Palomares'))).toBe('Palomares');
    expect(routeLineName(urban('22XE', 'Buses San Pedro'))).toBe('San Pedro');
    expect(routeLineName(urban('23AQ', 'San Pedro del Mar'))).toBe('San Pedro del Mar');
    expect(routeLineName(urban('31DF', 'Ruta del Mar'))).toBe('Ruta del Mar');
    expect(routeLineName(urban('32EG', 'Ruta del Mar'))).toBe('Ruta del Mar');
    expect(routeLineName(urban('17AW', 'Expresos Chiguayante'))).toBe('Expresos Chiguayante');
    // La 50 junta dos empresas: la de cada recorrido.
    expect(routeLineName(urban('50YP', 'Denavi Sur'))).toBe('Denavi Sur');
    expect(routeLineName(urban('50SU', 'Buses Campanil'))).toBe('Campanil');
    expect(routeLineName({ code: '201', type: 'micro', operator: 'Transportes Santa Juana', network: 'Interurbano Santa Juana' })).toBe('Santa Juana');
    expect(routeLineName({ code: '302', type: 'micro', operator: 'Operador sin confirmar', network: 'Interurbano Lota' })).toBe('Lota');
    expect(routeLineName({ code: '401', type: 'micro', operator: 'Transportes Tomé', network: 'Interurbano Tomé' })).toBe('Tomé');
    // La 411 es del corredor de Tomé y termina en Dichato.
    expect(routeLineName({ code: '411', type: 'micro', operator: 'Transportes Tomé', network: 'Interurbano Tomé' })).toBe('Tomé – Dichato');
    expect(routeLineName({ code: 'L1', type: 'biotren', operator: 'EFE Sur · Biotrén' })).toBe('Biotrén');
    // Sin empresa conocida, sin nombre (no «Operador sin confirmar» en la insignia).
    expect(routeLineName(urban('99X', 'Operador sin confirmar'))).toBeUndefined();
  });

  it('toda línea del GTFS tiene nombre', () => {
    for (const r of GTFS) expect(routeLineName({ ...r, type: 'micro' }), r.code).toBeTruthy();
  });

  it('cada ajuste a mano corresponde a una línea o empresa que existe', () => {
    const names = new Set(GTFS.map((r) => lineOperatorName(r.code, r.operator) ?? r.operator));
    for (const name of Object.keys(BADGE_NAMES)) expect(names, name).toContain(name);
    for (const code of Object.keys(BADGE_NAME_BY_ROUTE)) expect(GTFS.some((r) => r.code === code), code).toBe(true);
  });
});

describe('routeLiveryName y lineLiveryName', () => {
  const urban = (code: string, operator: string) => ({ code, type: 'micro' as const, operator, network: 'GTFS Gran Concepción' });
  it('el nombre como va en la micro, en sus renglones y sin «Buses»', () => {
    expect(routeLiveryName(urban('22XE', 'Buses San Pedro'))).toEqual(['San', 'Pedro']);
    expect(routeLiveryName(urban('30QE', 'Ruta Las Playas'))).toEqual(['Ruta', 'Las Playas']);
    expect(routeLiveryName(urban('23AQ', 'San Pedro del Mar'))).toEqual(['San Pedro', 'del Mar']);
    expect(routeLiveryName(urban('32EG', 'Ruta del Mar'))).toEqual(['Ruta', 'del Mar']);
    expect(routeLiveryName(urban('65DQ', 'Buses Condor'))).toEqual(['Cóndor']);
    // La 50, la empresa de cada recorrido.
    expect(routeLiveryName(urban('50SU', 'Buses Campanil'))).toEqual(['Campanil']);
    expect(routeLiveryName(urban('50YP', 'Denavi Sur'))).toEqual(['Denavi', 'Sur']);
    expect(routeLiveryName({ code: '201', type: 'micro', operator: 'Transportes Santa Juana', network: 'Interurbano Santa Juana' })).toEqual(['Santa', 'Juana']);
    expect(routeLiveryName({ code: '411', type: 'micro', operator: 'Transportes Tomé', network: 'Interurbano Tomé' })).toEqual(['Tomé –', 'Dichato']);
    expect(routeLiveryName({ code: 'L1', type: 'biotren', operator: 'EFE Sur · Biotrén' })).toEqual(['Biotrén']);
    expect(routeLiveryName(urban('99X', 'Operador sin confirmar'))).toBeUndefined();
  });

  it('cada línea tiene su nombre de micro, sin «Buses», y dice lo mismo que su nombre', () => {
    for (const line of BUS_LINES) {
      const livery = LIVERY_LINES[line.number];
      expect(livery, line.number).toBeDefined();
      expect(livery.join(' '), line.number).not.toMatch(/\bBuses\b/);
      if (!line.operatorPerRoute) expect(livery.join(' '), line.number).toBe(line.name);
    }
    for (const r of GTFS) expect(routeLiveryName({ ...r, type: 'micro' }), r.code).toBeDefined();
  });

  it('la línea entera, con el nombre de su unidad de negocio', () => {
    expect(lineLiveryName(line('22'))).toEqual(['San', 'Pedro']);
    expect(lineLiveryName(line('50'))).toEqual(['Campanil']);
  });
});

describe('groupByCorridor', () => {
  it('agrupa los interurbanos por corredor, en orden de código, con su operador confirmado', () => {
    const corridors = groupByCorridor(INTERURBAN);
    expect(corridors.map((g) => [g.name, groupDetail(g), codes(g).join(' ')])).toEqual([
      ['Santa Juana', 'Transportes Santa Juana', '201'],
      ['Lota', '', '302 304'],
      ['Tomé', 'Transportes Tomé', '401 401Y 411 421'],
    ]);
    expect(routeGroupContext(corridors[2], corridors[2].routes[0])).toBe('Tomé · Transportes Tomé');
  });
});

describe('matchGroupQuery y searchGroups', () => {
  it('sin búsqueda deja todo', () => {
    expect(searchGroups(LINES, '  ')).toHaveLength(LINES.length);
  });

  it('el número exacto abre la línea entera; el comienzo de un número la deja cerrada', () => {
    expect(summary('14')).toEqual(['14:open']);
    expect(summary('línea 14')).toEqual(['14:open']);
    expect(summary('02')).toEqual(['02:open']);
    expect(summary('2')).toEqual(['02:open', '20:closed', '21:closed', '22:closed', '23:closed', '24:closed']);
    expect(matchGroupQuery(line('B0'), 'b0')).toBe('open');
    expect(summary('1')).toEqual(['10', '11', '12', '13', '14', '16', '17', '18'].map((n) => `${n}:closed`));
  });

  it('la empresa abre la línea entera, con o sin tildes ni espacios', () => {
    expect(summary('via lactea')).toEqual(['10:open']);
    expect(summary('Vía Láctea')).toEqual(['10:open']);
    expect(searchGroups(LINES, 'via lactea')[0].routes).toHaveLength(6);
    expect(summary('condor')).toEqual(['65:open']);
    expect(summary('expreso chiguayante')).toEqual(['17:open']);
    expect(summary('riviera bio bio')).toEqual(['21:open']);
    expect(summary('nueva sotrapel')).toEqual(['12:open']);
    expect(summary('denavi')).toEqual(['50:open']);
    expect(summary('campanil')).toEqual(['50:open']);
    expect(summary('ruta del mar')).toEqual(['31:open', '32:open']);
    expect(summary('biobus')).toEqual(['B0:open']);
  });

  it('una comuna deja cerradas las líneas que la recorren', () => {
    const chiguayante = summary('chiguayante');
    // Las empresas con "Chiguayante" en el nombre, abiertas; las que solo pasan por la comuna, cerradas.
    expect(chiguayante).toContain('14:open');
    expect(chiguayante).toContain('17:open');
    expect(chiguayante).toContain('10:closed');
    expect(chiguayante).toContain('18:closed');
    // La 80L sale de Chiguayante y lo dice su nombre oficial: la 80LZ va suelta.
    expect(chiguayante).toContain('80:80LZ');
    // Los de la 30 que dicen "Penco" en el letrero van sueltos y primero (la
    // 30ZH, nueva en 2026, va a Penco - Lirquén); en las demás ninguno lo dice
    // (la 62 va a Lirquén, la 50 a Cosmito) y van cerradas, después, en orden de número.
    expect(summary('penco')).toEqual(['30:30MB,30NC,30QE,30ZH', '17:closed', '31:closed', '32:closed', '50:closed', '62:closed']);
  });

  it('una comuna muestra sueltos los recorridos cuyo letrero la nombra', () => {
    const hualqui = summary('hualqui');
    expect(hualqui).toContain('80:80BV,80J-Y,80JQ,80KH');
    expect(searchGroups(LINES, 'hualqui').find((g) => g.number === '80')?.match).toBeNull();
  });

  it('un nombre calza desde el comienzo de una palabra, no por un trozo', () => {
    // "Flota" no es Lota: la 43 y la 44 no aparecen.
    expect(summary('lota')).toEqual([]);
    expect(searchGroups(groupByCorridor(INTERURBAN), 'lota').map((g) => [g.name, g.match])).toEqual([['Lota', 'open']]);
    // Dos letras no abren líneas enteras por un trozo de su nombre.
    expect(summary('an').filter((s) => s.endsWith(':open'))).toEqual([]);
  });

  it('lo que empieza como una comuna no abre una empresa que solo empieza igual', () => {
    const hualpen = summary('hualpen');
    expect(hualpen).toContain('02:closed');
    expect(hualpen).toContain('42:closed');
    expect(hualpen.filter((s) => s.endsWith(':open'))).toEqual([]);
    // Con la palabra entera sí.
    expect(summary('hualpencillo')).toContain('42:open');
    expect(summary('chig')).toContain('14:closed');
    expect(summary('san pedro')).toContain('22:open');
  });

  it('un destino o un código deja solo los recorridos que calzan, sueltos', () => {
    // La 70F sale de Centinela (su letrero dice Nonguén): el nombre oficial la nombra.
    expect(summary('centinela')).toEqual(['10:10AN,10JL', '70:70F,70I']);
    expect(summary('10a')).toEqual(['10:10AN']);
    expect(summary('30Q/E')).toEqual(['30:30QE']);
    expect(summary('lirquen')).toEqual(['30:30MB,30NC,30ZH', '31:31DF', '62:62HM']);
    expect(summary('xyz')).toEqual([]);
  });

  it('los corredores calzan por destino u operador', () => {
    const corridors = groupByCorridor(INTERURBAN);
    expect(searchGroups(corridors, 'tome').map((g) => [g.name, g.match])).toEqual([['Tomé', 'open']]);
    expect(searchGroups(corridors, 'transportes santa juana').map((g) => [g.name, g.match])).toEqual([
      ['Santa Juana', 'open'],
    ]);
    expect(searchGroups(corridors, '201 au').map((g) => [g.name, g.match, codes(g).join()])).toEqual([
      ['Santa Juana', null, '201'],
    ]);
  });
});

describe('matchesRouteQuery con los nombres curados (también ⌘K)', () => {
  const byRef = (code: string) => GTFS.find((r) => r.code === code)!;

  it('encuentra por empresa aunque el letrero la escriba distinto', () => {
    expect(matchesRouteQuery(byRef('65DQ'), 'cóndor')).toBe(true);
    expect(matchesRouteQuery(byRef('17AW'), 'expreso chiguayante')).toBe(true);
    expect(matchesRouteQuery(byRef('21QB'), 'riviera bio bio')).toBe(true);
    expect(matchesRouteQuery(byRef('32EG'), 'buses ruta del mar')).toBe(true);
    expect(matchesRouteQuery(byRef('31DF'), 'buses ruta del mar')).toBe(false);
    expect(matchesRouteQuery(byRef('401'), 'transportes tome')).toBe(true);
    expect(matchesRouteQuery(byRef('14HT'), 'línea 14')).toBe(true);
  });

  it('desde el comienzo de una palabra', () => {
    expect(matchesRouteQuery(byRef('43JT'), 'lota')).toBe(false);
    expect(matchesRouteQuery(byRef('43JT'), 'flota')).toBe(true);
    expect(matchesRouteQuery(byRef('43JT'), 'hualpencillo')).toBe(true);
    expect(matchesRouteQuery(byRef('10AN'), 'bloques')).toBe(true);
    expect(matchesRouteQuery(byRef('10AN'), 'loques')).toBe(false);
  });
});

describe('routeMatchScore y rankRoutes (orden de ⌘K)', () => {
  const ranked = (query: string) => rankRoutes(GTFS, query).map((r) => routePillCode(r));

  it('el número de la línea exacto va antes que los códigos que empiezan igual', () => {
    // En el GTFS la 302 y la 304 vienen antes que la 30: sin orden salían primero.
    expect(GTFS.findIndex((r) => r.code === '302')).toBeLessThan(GTFS.findIndex((r) => r.code === '30QE'));
    const thirty = ranked('30');
    expect(thirty.slice(0, 4).sort()).toEqual(['30M/B', '30N/C', '30Q/E', '30R/D']);
    expect(thirty.indexOf('302')).toBeGreaterThan(3);
    expect(thirty.indexOf('304')).toBeGreaterThan(3);
    expect(ranked('línea 30').slice(0, 4).sort()).toEqual(['30M/B', '30N/C', '30Q/E', '30R/D']);
  });

  it('una variante va primero; la empresa, al encontrar su línea', () => {
    expect(ranked('30E')[0]).toBe('30Q/E');
    const lactea = rankRoutes(GTFS, 'via lactea');
    expect(lactea.length).toBeGreaterThan(0);
    expect(lineFamily(lactea[0].code)).toBe('10');
  });

  it('cada nivel: número, código, letrero o destino, empresa', () => {
    const byCode = (code: string) => GTFS.find((r) => r.code === code)!;
    expect(routeMatchScore(byCode('30QE'), '30')).toBe(0);
    expect(routeMatchScore(byCode('302'), '30')).toBe(1);
    expect(routeMatchScore(byCode('302'), 'lota')).toBe(2);
    expect(routeMatchScore(byCode('401'), 'transportes tome')).toBe(3);
    expect(routeMatchScore(byCode('302'), '2')).toBeNull();
    expect(routeMatchScore(byCode('302'), '')).toBe(0);
  });
});

describe('routeMode', () => {
  it('separa los interurbanos de las micros: el GTFS los trae a todos como micro', () => {
    expect(routeMode({ type: 'micro', network: 'Interurbano Santa Juana' })).toBe('interurbano');
    expect(routeMode({ type: 'micro', network: undefined })).toBe('micro');
    expect(routeMode({ type: 'biotren', network: undefined })).toBe('biotren');
    expect(ROUTE_MODE_LABEL.interurbano).toBe('Interurbano');
  });
});
