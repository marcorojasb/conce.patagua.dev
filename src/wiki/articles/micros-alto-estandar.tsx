// Micros de alto estándar («estándar Red») del Gran Concepción: qué trae cada
// tanda según su anuncio, cuántas hay por línea y cuáles vienen. La cuenta por
// línea es la del GPS del recolector propio (/api/fleet, src/realtime/gps-fleet.ts):
// micros distintas vistas en 14 días y cuántas traen el símbolo de acceso
// universal en la fuente en vivo. Si la cuenta en vivo no llega, se muestra la
// del 8-dic-2026 (GPS_SNAPSHOT), con su fecha. Anuncios y fechas, de prensa y
// documentos oficiales citados en cada fila.
//
// La flota micro por micro sale de src/data/fleet-registry.generated.ts
// (`npm run sync:fleet-registry`): las patentes que la fuente en vivo mostró en
// la calle y su ficha en la consulta pública del Registro Nacional de
// Transporte Público del MTT. Las cuentas, en src/lib/fleet-census.ts. El
// acceso universal de cada micro es el ícono de la fuente, nunca uno deducido
// de la marca, el modelo o el año.

import { Fragment, useDeferredValue, useState, type ReactNode } from 'react';
import { AccessSymbol } from '@/components/access-symbol';
import { Input } from '@/components/ui/input';
import { FLEET_REGISTRY, FLEET_REGISTRY_GENERATED_AT, type RegisteredBus } from '@/data/fleet-registry.generated';
import { chileDate } from '@/lib/chile-time';
import { byLine, byMake, matchesBusQuery, median, yearBands } from '@/lib/fleet-census';
import { accessDaysLabel, accessTimePercent, daysWithoutAccess, RECURRENT_ACCESS, routeAccessOf } from '@/lib/universal-access';
import { useGpsFleet, type GpsFleet } from '@/realtime/gps-fleet';
import { readableDate } from '@/wiki/article-context';
import {
  DataTable,
  FactStrip,
  Hatnote,
  Lead,
  Section,
  SourceLink,
  Timeline,
  VerifiedBanner,
} from './_components';

const SRC = {
  gore: { href: 'https://gorebiobio.cl/2026/10/28/transporte-publico-del-gran-concepcion-se-moderniza-con-la-llegada-de-15-buses-electricos/', label: 'GORE Biobío · 28-oct-2026' },
  sala: { href: 'https://www.saladeprensa.cl/estas-son-las-lineas-que-sumaran-buses-estandar-red-para-2027-en-el-gran-concepcion/', label: 'Sala de Prensa · 5-dic-2026' },
  biobio: { href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2025/09/29/alto-estandar-y-con-acceso-universal-29-nuevas-micros-para-el-transporte-publico-en-gran-concepcion.shtml', label: 'BioBioChile · 29-sep-2025' },
  subtrans: { href: 'https://www.subtrans.gob.cl/29-buses-de-alto-estandar-entran-en-servicio-en-4-comunas-del-gran-concepcion/', label: 'Subtrans · 29-sep-2025' },
  udecOct: { href: 'https://www.radioudec.cl/continua-la-llegada-de-buses-electricos-al-gran-concepcion-18-nuevas-maquinas-entraran-al-transporte-publico-en-2026/', label: 'Radio UdeC · 17-oct-2025' },
  udecNov: { href: 'https://www.radioudec.cl/operadores-proyectan-la-llegada-de-33-buses-electricos-para-el-gran-concepcion-durante-2026/', label: 'Radio UdeC · 27-nov-2025' },
  dtprFicha: { href: 'https://dtpr.gob.cl/wp-content/uploads/2026/06/Ficha-Biobio-2026-vdef.pdf', label: 'DTPR · jun-2026' },
  sabes: { href: 'https://sabes.cl/2026/12/05/confirman-fecha-para-nuevo-recorrido-de-micros-en-concepcion/', label: 'Sabes · 5-dic-2026' },
  sabes15: { href: 'https://sabes.cl/2026/12/15/como-funcionara-el-nuevo-recorrido-de-buses-las-galaxias-en-concepcion', label: 'Sabes · 15-dic-2026' },
  sabes16: { href: 'https://sabes.cl/2026/12/16/cuantos-buses-electricos-hay-en-el-gran-concepcion', label: 'Sabes · 16-dic-2026' },
  dcElectricos: { href: 'https://www.diarioconcepcion.cl/ciudad/2026/12/13/biobio-red-carga-electrica-electromovilidad.html', label: 'Diario Concepción · 13-dic-2026' },
  conceahora: { href: 'https://www.conceahora.cl/2026/09/11/concepcion/gran-concepcion-renovara-su-transporte-publico-con-casi-200-buses-electricos-y-diesel/', label: 'ConceAhora · 11-sep-2026' },
  wikipedia: { href: 'https://es.wikipedia.org/wiki/Per%C3%ADmetro_de_Exclusi%C3%B3n_del_Gran_Concepci%C3%B3n', label: 'Wikipedia' },
  cpi: { href: 'https://cpichile.org/16-nuevos-buses-electricos-se-integraran-al-transporte-publico-del-gran-concepcion/', label: 'GORE Biobío en CPI · 14-mar-2025' },
  santaJuana: { href: 'https://www.24horas.cl/motores-24/entregan-primeros-buses-con-estandar-red-para-el-biobio-conoce-sus-caracteristicas', label: '24 Horas · 19-jul-2024' },
  rnt: { href: 'https://apps.mtt.cl/consultaweb/', label: 'MTT, consulta del Registro Nacional de Transporte Público' },
} as const;

type Src = (typeof SRC)[keyof typeof SRC];

function Cite({ source }: { source: Src }) {
  return <SourceLink href={source.href}>{source.label}</SourceLink>;
}

/** Qué trae cada tanda según su anuncio. «No dicho»: el anuncio no lo menciona, no que falte. */
const EQUIPMENT: Array<{ batch: string; access: string; air: string; usb: string; wifi: string; other: string; paid: ReactNode; source: Src }> = [
  {
    batch: 'Las Galaxias, 15 eléctricas (oct-2026)',
    access: 'Plataforma para sillas',
    air: 'Sí',
    usb: 'Sí',
    wifi: 'No dicho',
    other: 'Calefacción',
    paid: '8 de las 22 compradas, con Renueva tu Micro; el resto, con otros fondos',
    source: SRC.gore,
  },
  { batch: 'Diésel de 2027 (17, 20, 21, 23, 50, 52)', access: 'Piso bajo', air: 'Sí', usb: 'USB-C', wifi: 'No dicho', other: '', paid: 'No dicho', source: SRC.sala },
  {
    batch: '29 diésel del 1-oct-2025 (Ruta del Mar, Hualpencillo, Biobús)',
    access: 'Sin escalones',
    air: 'Sí',
    usb: 'Sí',
    wifi: 'Sí',
    other: 'Cámaras',
    paid: <>28 con Renueva tu Micro, $2.533 millones; 1, la empresa (<Cite source={SRC.subtrans} />)</>,
    source: SRC.biobio,
  },
  {
    batch: 'Ruta Las Playas, 16 eléctricas de 8,7 m (2025)',
    access: 'Rampa',
    air: 'Sí',
    usb: 'Sí',
    wifi: 'Sí',
    other: 'Cámaras; 60 pasajeros y 280 a 300 km de autonomía',
    paid: <>Renueva tu Micro del Gobierno Regional, $1.785 millones (<Cite source={SRC.cpi} />)</>,
    source: SRC.udecOct,
  },
  {
    batch: 'Santa Juana, 6 de los 23 buses de la 201 (jul-2024)',
    access: 'Sí',
    air: 'Sí',
    usb: 'Sí',
    wifi: 'Sí',
    other: 'Chasis Agrale MT9000 de 9 m, caja automática',
    paid: 'Con el contrato de la licitación de la DTPR',
    source: SRC.santaJuana,
  },
  { batch: 'Primera de Buses Palomares (nov-2023)', access: 'Sí', air: 'Sí', usb: 'No dicho', wifi: 'Sí', other: '', paid: 'No dicho', source: SRC.wikipedia },
];

interface LineRow {
  /** Números de línea que suma la fila (la del GPS, «30», «401»). */
  lines: string[];
  operator: string;
  announced: ReactNode;
}

/** Líneas con micros de alto estándar anunciadas, compradas o vistas por el GPS. */
const LINE_ROWS: LineRow[] = [
  { lines: ['22'], operator: 'Buses San Pedro', announced: 'Sin anuncio encontrado' },
  {
    lines: ['30'],
    operator: 'Ruta Las Playas',
    announced: <>16 eléctricas desde 2025 y 4 más anunciadas en nov-2025 (<Cite source={SRC.udecNov} />); las 20 andan en dic-2026 (<Cite source={SRC.sabes16} />)</>,
  },
  { lines: ['42'], operator: 'Buses Hualpencillo', announced: <>Parte de las 29 diésel del 1-oct-2025 (<Cite source={SRC.subtrans} />)</> },
  { lines: ['B02'], operator: 'Biobús', announced: 'Parte de las 29 diésel del 1-oct-2025' },
  { lines: ['201'], operator: 'Santa Juana', announced: <>6 de sus 23 buses, la 201 AU (<Cite source={SRC.dtprFicha} />)</> },
  { lines: ['18'], operator: 'Buses Palomares', announced: <>1 en nov-2023 y 7 más en jul–ago-2024 (<Cite source={SRC.wikipedia} />)</> },
  { lines: ['23'], operator: 'San Pedro del Mar', announced: <>Marcopolo con motor Agrale en 2027 (<Cite source={SRC.sala} />)</> },
  { lines: ['10'], operator: 'Vía Láctea', announced: <>1 eléctrica desde dic-2025 (<Cite source={SRC.udecNov} />)</> },
  { lines: ['31', '32'], operator: 'Ruta del Mar', announced: 'Parte de las 29 diésel del 1-oct-2025' },
  { lines: ['24'], operator: 'San Remo', announced: 'Sin anuncio encontrado' },
  { lines: ['62'], operator: 'Mi Expreso', announced: 'Sin anuncio encontrado' },
  { lines: ['63'], operator: 'Rengo Lientur', announced: 'Sin anuncio encontrado' },
  { lines: ['70'], operator: 'Las Bahías', announced: 'Sin anuncio encontrado' },
  {
    lines: ['80'],
    operator: 'Las Galaxias',
    announced: <>15 eléctricas llegadas el 27-oct-2026, de 22 compradas (<Cite source={SRC.gore} />); 8 andan en dic-2026 (<Cite source={SRC.sabes16} />)</>,
  },
  { lines: ['20'], operator: 'Nueva Llacolén', announced: '8 eléctricas para el primer semestre de 2026, sin confirmar' },
  { lines: ['50'], operator: 'Buses Campanil y Denavi Sur', announced: <>8 nuevas de Buses Campanil para la 50 SU (<Cite source={SRC.sabes} />)</> },
  { lines: ['17'], operator: 'Expresos Chiguayante', announced: 'Al menos 1 Zhongtong diésel en 2027' },
  { lines: ['52'], operator: 'Géminis Sur', announced: '2 Zhongtong diésel en 2027' },
  { lines: ['21'], operator: 'Riviera Biobío', announced: '1 en 2027' },
  { lines: ['401', '411'], operator: 'Tomé', announced: <>Eléctricas en estudio (<Cite source={SRC.conceahora} />)</> },
];

/**
 * Cuenta del GPS del 8-dic-2026 (14 días, datos por micro desde el 6-dic), por
 * línea: [micros vistas, con acceso universal]. Se muestra solo si la cuenta en
 * vivo no llega.
 */
const GPS_SNAPSHOT = {
  date: '2026-12-08',
  days: 14,
  vehicles: 1588,
  universal: 60,
  lines: {
    '22': [50, 14], '30': [94, 11], '42': [34, 10], B02: [14, 7], '201': [23, 6], '18': [15, 3], '23': [66, 3],
    '10': [63, 1], '24': [48, 1], '31': [25, 0], '32': [27, 1], '62': [60, 1], '63': [60, 1], '70': [75, 1],
    '80': [93, 0], '20': [70, 0], '50': [36, 0], '17': [63, 0], '52': [5, 0], '21': [24, 0], '401': [54, 0], '411': [34, 0],
  } as Record<string, [number, number]>,
};

interface Count {
  date: string;
  days: number;
  vehicles: number;
  universal: number;
  live: boolean;
  /** Por línea: [micros vistas, con acceso universal]. */
  lines: Map<string, [number, number]>;
  /** Líneas con alguna de acceso universal. */
  linesWithUniversal: number;
}

function countOf(fleet: GpsFleet | null): Count {
  if (fleet) {
    return {
      date: chileDate(new Date(fleet.generatedAt)),
      days: fleet.days,
      vehicles: fleet.vehicles,
      universal: fleet.universal,
      live: true,
      lines: new Map(fleet.lines.map((l) => [l.line, [l.vehicles, l.universal]])),
      linesWithUniversal: fleet.lines.filter((l) => l.universal > 0).length,
    };
  }
  const lines = new Map(Object.entries(GPS_SNAPSHOT.lines));
  return {
    date: GPS_SNAPSHOT.date,
    days: GPS_SNAPSHOT.days,
    vehicles: GPS_SNAPSHOT.vehicles,
    universal: GPS_SNAPSHOT.universal,
    live: false,
    lines,
    linesWithUniversal: [...lines.values()].filter(([, u]) => u > 0).length,
  };
}

const formatCount = (n: number) => n.toLocaleString('es-CL');

function percent(part: number, whole: number): string {
  return `${(Math.round((1000 * part) / whole) / 10).toLocaleString('es-CL')} %`;
}

/** La fila suma sus líneas; sin dato del GPS (la línea no salió en la ventana), «—». */
function rowCount(row: LineRow, count: Count): [number, number] | null {
  const found = row.lines.map((line) => count.lines.get(line)).filter((c): c is [number, number] => c !== undefined);
  if (found.length === 0) return null;
  return found.reduce<[number, number]>((sum, [v, u]) => [sum[0] + v, sum[1] + u], [0, 0]);
}

/** Lista de micros: las que la fuente mostró en la calle, con su ficha del registro. */
const REGISTRY_DATE = chileDate(new Date(FLEET_REGISTRY_GENERATED_AT));
const RECORDED = FLEET_REGISTRY.filter((bus) => bus.make || bus.year);
/** Desde cuándo una entrada al registro cuenta como renovación reciente. */
const RECENT_SINCE = '2025-01-01';
const RECENT = RECORDED.filter((bus) => bus.rntSince !== null && bus.rntSince >= RECENT_SINCE);
const MEDIAN_YEAR = median(RECORDED.map((bus) => bus.year).filter((y): y is number => y !== null));
const MAKES = byMake(RECORDED);
const BANDS = yearBands(RECORDED);
const LINE_CENSUS = byLine(FLEET_REGISTRY, RECENT_SINCE);
const UNIVERSAL_MODELS = byMake(RECORDED.filter((bus) => bus.universal)).flatMap((row) =>
  row.models.map(([model, n]) => ({ name: `${row.make} ${model}`, n })),
).sort((a, b) => b.n - a.n);
/** Lo que muestra «Buscar una micro» sin nada escrito: las últimas en entrar al registro. */
const NEWEST = [...RECORDED].sort((a, b) => (b.rntSince ?? '').localeCompare(a.rntSince ?? '') || a.plate.localeCompare(b.plate)).slice(0, 15);
const MAX_ROWS = 60;

const makeModel = (bus: Pick<RegisteredBus, 'make' | 'model'>) => [bus.make, bus.model].filter(Boolean).join(' ') || '—';
const share = (part: number, whole: number) => `${Math.round((100 * part) / whole)}\u00a0%`;

function BusSearch() {
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query.trim());
  const found = deferred ? FLEET_REGISTRY.filter((bus) => matchesBusQuery(bus, deferred)) : NEWEST;
  const shown = found.slice(0, MAX_ROWS);
  return (
    <div className="space-y-3">
      <label className="block max-w-sm space-y-1.5">
        <span className="text-[13px] font-medium">Patente, línea o recorrido</span>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="VTRH35, 30 o 30ZH"
          autoComplete="off"
          spellCheck={false}
          inputMode="search"
        />
      </label>
      <p className="text-[13px] text-muted-foreground" aria-live="polite">
        {deferred
          ? found.length === 0
            ? 'Ninguna micro de la lista calza con eso.'
            : `${formatCount(found.length)} ${found.length === 1 ? 'micro' : 'micros'}${found.length > MAX_ROWS ? `; se ven las primeras ${MAX_ROWS}, escribe más para acotar` : ''}.`
          : `Sin nada escrito: las ${NEWEST.length} últimas en entrar al registro.`}
      </p>
      {shown.length > 0 && (
        <DataTable
          columns={['Patente', 'Recorrido', 'Marca y modelo', { label: 'Año', numeric: true }, 'En el registro desde', 'Acceso universal']}
          bodyClassName="divide-y align-top text-[13px]"
        >
          {shown.map((bus) => (
            <tr key={bus.plate}>
              <td className="whitespace-nowrap px-3 py-2">{bus.plate}</td>
              <td className="px-3 py-2 font-condensed text-[14px] font-bold">{bus.routes.join(', ') || '—'}</td>
              <td className="px-3 py-2">{bus.make || bus.year ? makeModel(bus) : bus.checked ? 'No aparece en el registro' : 'Sin consultar todavía'}</td>
              <td className="px-3 py-2 text-right tabular-nums">{bus.year ?? '—'}</td>
              <td className="whitespace-nowrap px-3 py-2">{bus.rntSince ? readableDate(bus.rntSince) : '—'}</td>
              <td className="px-3 py-2">{bus.universal ? <AccessSymbol className="inline-block size-3.5 align-[-2px]" /> : ''}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </div>
  );
}

/**
 * Los recorridos que llevan el símbolo en el visor (src/lib/universal-access.ts):
 * alguna micro con acceso universal más de la mitad de los días que anduvieron
 * con GPS, y al menos 3. Solo con la cuenta al día: sin ella no hay tabla.
 */
function RecurrentRoutes({ fleet }: { fleet: GpsFleet | null }) {
  if (!fleet || fleet.access.size === 0) return null;
  const rows = [...fleet.access.keys()]
    .map((code) => ({ code, access: routeAccessOf(fleet, code)! }))
    .filter(({ access }) => access?.recurrent)
    .sort(
      (a, b) =>
        b.access.withAccess / b.access.days - a.access.withAccess / a.access.days ||
        accessTimePercent(b.access) - accessTimePercent(a.access) ||
        a.code.localeCompare(b.code, 'es', { numeric: true }),
    );
  if (rows.length === 0) return null;
  return (
    <div className="space-y-3" data-recurrent-access-routes>
      <h3 className="pt-2 text-[15px] font-semibold">Recorridos con acceso universal</h3>
      <p>
        {rows.length} recorridos llevan el símbolo <AccessSymbol className="inline-block size-3.5 align-[-2px]" /> en el
        visor: en ellos el GPS vio andar alguna micro con acceso universal más de la mitad de los días que anduvieron
        en {fleet.days} días, y al menos {RECURRENT_ACCESS.minDays}. Una que pasó un día no basta. «Del tiempo» es la
        parte de las horas con GPS en que andaba alguna.
      </p>
      <DataTable
        columns={['Recorrido', { label: 'Días con alguna', numeric: true }, { label: 'Del tiempo', numeric: true }, 'Ninguna']}
        bodyClassName="divide-y align-top text-[13px]"
      >
        {rows.map(({ code, access }) => (
          <tr key={code}>
            <td className="whitespace-nowrap px-3 py-2 font-condensed text-[14px] font-bold">{code}</td>
            <td className="px-3 py-2 text-right tabular-nums">{accessDaysLabel(access)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{accessTimePercent(access)}&nbsp;%</td>
            <td className="px-3 py-2">{daysWithoutAccess(access).join(' ni ') || '—'}</td>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}

export default function MicrosAltoEstandar() {
  const fleet = useGpsFleet();
  const count = countOf(fleet);
  const listed = new Set(LINE_ROWS.flatMap((row) => row.lines));
  // Una línea que el GPS ve con micros accesibles y que la tabla curada no tiene, igual sale.
  const extra: LineRow[] = [...count.lines]
    .filter(([line, [, universal]]) => universal > 0 && !listed.has(line))
    .map(([line]) => ({ lines: [line], operator: '', announced: 'Sin anuncio encontrado' }));
  const rows = [...LINE_ROWS, ...extra];
  const countDate = readableDate(count.date);

  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Hatnote>
        Este artículo trata de la flota nueva. La red de micros urbanas va en <a href="/wiki/micros-urbanas-gran-concepcion">Las micros urbanas del Gran Concepción</a>.
      </Hatnote>
      <VerifiedBanner>
        <strong>Anuncios cotejados con prensa regional y documentos de la DTPR hasta el 28-dic-2026.</strong>{' '}
        La cuenta por línea es la del GPS del visor
        {count.live ? `, al día (${countDate})` : `, del ${countDate}`}.
        Wifi, aire y cargadores no se pueden contar por micro: salen de cada anuncio.
      </VerifiedBanner>

      <Lead
        infobox={
          <FactStrip
            snapshot="2026-12-28"
            items={[
              { label: 'Alto estándar, según la Seremi', value: '«poco más de 80» (sep-2026)' },
              {
                label: `Con acceso universal, según el GPS (${count.days} días)`,
                value: `${formatCount(count.universal)} de ${formatCount(count.vehicles)} micros`,
              },
              { label: 'Líneas con alguna', value: count.linesWithUniversal },
              { label: 'Año de fabricación, la mitad', value: MEDIAN_YEAR ? `${MEDIAN_YEAR} o antes` : '—' },
              { label: 'Entraron al registro desde 2025', value: `${formatCount(RECENT.length)} de ${formatCount(RECORDED.length)} con ficha` },
              { label: 'Próxima tanda', value: '14 eléctricas de Las Galaxias, tras Contraloría' },
              { label: 'Eléctricas en el visor', value: 'por su modelo en el Registro Nacional (desde el 15-dic-2026)' },
            ]}
          />
        }
      >
        <p>
          Una micro de <strong>alto estándar</strong>, o «estándar Red», es la micro nueva que exige el Ministerio:
          piso bajo sin escalones, rampa y espacio para silla de ruedas, aire acondicionado y cargador USB; wifi,
          cámaras y pantalla dependen de la tanda. Según la Seremi hay «poco más de 80» (sep-2026). El GPS
          reconoce <strong>{formatCount(count.universal)} con acceso universal
          de {formatCount(count.vehicles)} micros</strong> que salieron a la calle en {count.days} días
          ({percent(count.universal, count.vehicles)}), en {count.linesWithUniversal} líneas.
        </p>
        <p>
          La diferencia viene de la fuente en vivo, que no marca todas las eléctricas de Ruta Las Playas ni las nuevas
          de Las Galaxias y dejó de decir qué micros son eléctricas; desde el 15-dic-2026 el visor las reconoce por el
          modelo de cada micro en el Registro Nacional. Según ese registro, de {formatCount(RECORDED.length)} micros
          que salieron a la calle, la mitad es de {MEDIAN_YEAR} o antes
          y {formatCount(RECENT.length)} ({share(RECENT.length, RECORDED.length)}) entraron desde 2025. La marca más
          común es {MAKES[0]?.make ?? '—'}.
        </p>
        <p>
          Ninguna micro urbana entra por concurso: las líneas operan bajo
          el <a href="/wiki/perimetro-exclusion-gran-concepcion-2024">Perímetro de Exclusión</a> y las micros nuevas
          las compra cada empresa, casi siempre con Renueva tu Micro, que paga el Gobierno Regional;
          la <a href="/wiki/ruta-201-santa-juana">201 de Santa Juana</a> sí es licitada.
          La <a href="/wiki/recorrido-80tc-las-galaxias">80 TC</a>, anunciada con 8 eléctricas, anda sobre todo con
          las micros de siempre de la línea 80: 8 eléctricas de 80 micros vistas del 17 al 27-dic-2026.
        </p>
        <p>
          Viene mucho más: unas 200 micros nuevas anunciadas desde fines de 2026, 14 eléctricas más de Las Galaxias,
          94 eléctricas de Renueva tu Micro en 2027 y diésel estándar Red en al menos 6 líneas en 2027. En el visor,
          cada micro con acceso universal lleva el símbolo azul en el paradero y en el mapa.
        </p>
        <p>
          Un recorrido lo lleva junto a su insignia en la barra, su ficha, el paradero, el buscador y el planificador
          si el GPS ve andar en él alguna así la mayoría de los días; su ficha dice cuántas de sus micros lo traen y
          la tabla de abajo, en cuántos días y cuánto rato. Las dos líneas del <a href="/wiki/biotren">Biotrén</a> lo
          llevan siempre: todos sus trenes lo tienen.
        </p>
      </Lead>

      <Section title="Qué trae cada tanda y cómo se pagó">
        <p>
          Lo que dice el anuncio de cada tanda. «No dicho» significa que el anuncio no lo menciona,
          no que falte.
        </p>
        <DataTable columns={['Tanda', 'Acceso universal', 'Aire', 'USB', 'Wifi', 'Otros', 'Cómo se pagó']} bodyClassName="divide-y align-top text-[13px]">
          {EQUIPMENT.map((row) => (
            <tr key={row.batch}>
              <td className="px-3 py-2">
                {row.batch} <span className="text-[12px]">(<Cite source={row.source} />)</span>
              </td>
              <td className="px-3 py-2">{row.access}</td>
              <td className="px-3 py-2">{row.air}</td>
              <td className="px-3 py-2">{row.usb}</td>
              <td className="px-3 py-2">{row.wifi}</td>
              <td className="px-3 py-2">{row.other || '—'}</td>
              <td className="px-3 py-2">{row.paid}</td>
            </tr>
          ))}
        </DataTable>
        <p>
          <strong>Ninguna micro urbana entra por concurso.</strong> Desde el 1-ene-2024 las líneas
          urbanas operan bajo el{' '}
          <a href="/wiki/perimetro-exclusion-gran-concepcion-2024">Perímetro de Exclusión</a>,
          que fija la tarifa y exigencias a la flota pero no licita los recorridos: cada empresa compra
          sus micros.
        </p>
        <ul className="ml-5 list-disc space-y-1 marker:text-muted-foreground">
          <li>
            Renueva tu Micro, que financia el Gobierno Regional y ejecuta la Seremi de Transportes, paga parte de la compra y
            el retiro de las viejas (<Cite source={SRC.gore} />, <Cite source={SRC.cpi} />).
          </li>
          <li>
            La 201 de Santa Juana, licitada por la DTPR, es la excepción: sus buses de alto estándar llegaron con el contrato,
            en julio de 2024.
          </li>
          <li>
            La primera licitación de micros urbanas será la de{' '}
            <a href="/wiki/concepcion-coronel-lota">Concepción–Coronel–Lota</a>, con 50 eléctricas y 30
            diésel.
          </li>
        </ul>
      </Section>

      <Section title="Cuántas hay, línea por línea">
        <p>
          Cruzando anuncios y GPS, {rows.length} líneas tienen o tendrán micros de alto estándar. Las
          dos columnas del medio dicen cuántas micros distintas vio el GPS en {count.days} días y
          cuántas de ellas traen el símbolo de acceso universal
          {count.live ? ` (cuenta del ${countDate}, se rehace cada día).` : ` (cuenta del ${countDate}).`}
        </p>
        <DataTable
          columns={['Línea', 'Operador', { label: 'Acceso universal', numeric: true }, { label: 'Micros vistas', numeric: true }, 'Anunciado o comprado']}
          bodyClassName="divide-y align-top text-[13px]"
        >
          {rows.map((row) => {
            const seen = rowCount(row, count);
            return (
              <tr key={row.lines.join()}>
                <td className="whitespace-nowrap px-3 py-2 font-condensed text-[14px] font-bold">
                  {row.lines.map((line, i) => (
                    <Fragment key={line}>
                      {i > 0 && <span className="font-sans text-[13px] font-normal"> y </span>}
                      {line}
                    </Fragment>
                  ))}
                </td>
                <td className="px-3 py-2">{row.operator || '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{seen ? seen[1] : '—'}</td>
                <td className="px-3 py-2 text-right tabular-nums">{seen ? seen[0] : '—'}</td>
                <td className="px-3 py-2">{row.announced}</td>
              </tr>
            );
          })}
        </DataTable>
        <RecurrentRoutes fleet={fleet} />
        <p className="text-[12px] text-muted-foreground">
          Las 29 diésel de octubre de 2025 fueron a tres empresas (<Cite source={SRC.subtrans} />): el GPS
          reconoce las de la 42 y el Biobús y una de Ruta del Mar. La línea 50 la comparten Buses
          Campanil y Denavi Sur: las micros vistas son de las dos. Una micro cuenta en cada línea en
          que se vio, casi siempre una sola. La ficha de cada recorrido en el visor trae su propia
          cuenta.
        </p>
      </Section>

      <Section title="La flota, micro por micro">
        <p>
          El visor muestra la patente de cada micro que viene al paradero. Juntando las patentes que la
          fuente en vivo mostró en la calle hasta el {readableDate(REGISTRY_DATE)} y buscando cada una en
          la consulta pública del Registro Nacional de Transporte Público (<Cite source={SRC.rnt} />)
          sale su ficha: año de fabricación, marca y modelo del chasis, desde cuándo está inscrita y en
          qué servicio. Son {formatCount(FLEET_REGISTRY.length)} micros, {formatCount(RECORDED.length)}{' '}
          con ficha. No es toda la flota: solo la que salió a la calle mientras se miraba.
        </p>
        <DataTable
          columns={['Año de fabricación', { label: 'Micros', numeric: true }, { label: 'Del total', numeric: true }, { label: 'Con acceso universal', numeric: true }]}
          bodyClassName="divide-y align-top text-[13px]"
          fitsPhone
        >
          {BANDS.map((band) => (
            <tr key={band.label}>
              <td className="px-3 py-2">{band.label}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatCount(band.buses)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{RECORDED.length ? share(band.buses, RECORDED.length) : '—'}</td>
              <td className="px-3 py-2 text-right tabular-nums">{band.universal}</td>
            </tr>
          ))}
        </DataTable>
        <DataTable
          columns={['Marca del chasis', 'Hecho en', { label: 'Micros', numeric: true }, { label: 'Con acceso universal', numeric: true }, 'Modelos más comunes', 'Años']}
          bodyClassName="divide-y align-top text-[13px]"
        >
          {MAKES.map((row) => (
            <tr key={row.make}>
              <td className="px-3 py-2 font-medium">{row.make}</td>
              <td className="px-3 py-2">{row.country ?? '—'}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatCount(row.buses)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.universal}</td>
              <td className="px-3 py-2">
                {row.models
                  .slice(0, 3)
                  .map(([model, n]) => `${model} (${n})`)
                  .join(', ')}
                {row.models.length > 3 && `, y ${row.models.length - 3} más`}
              </td>
              <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                {row.firstYear === row.lastYear ? row.firstYear ?? '—' : `${row.firstYear}–${row.lastYear}`}
              </td>
            </tr>
          ))}
        </DataTable>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            Marca y modelo son los del chasis, como los anota la revisión técnica; el registro no dice la
            carrocería, que puede ser de otra empresa y otro país. Los Mercedes-Benz LO, Volkswagen,
            Agrale y Volare que corren aquí se fabrican en Brasil.
          </li>
          <li>
            Acceso universal es el ícono que la fuente en vivo le pone a la micro
            {UNIVERSAL_MODELS.length > 0 &&
              ` (sobre todo ${UNIVERSAL_MODELS.slice(0, 3)
                .map((m) => `${m.name}, ${m.n}`)
                .join('; ')})`}
            . Una micro nueva no siempre lo trae y el visor nunca lo deduce de la marca, el modelo o el año.
          </li>
        </ul>
      </Section>

      <Section title="Flota inscrita y renovación, línea por línea">
        <p>
          Cada micro está inscrita en un servicio del registro (un folio) que dice cuántas micros
          tiene. Sumando los folios de cada línea sale su flota inscrita, para comparar con las micros
          que salieron a la calle. El año es la mediana: la mitad de las micros de la línea es de ese
          año o antes. «Nuevas» son las que entraron al registro desde el 1-ene-2025: la renovación
          reciente.
        </p>
        <DataTable
          columns={[
            'Línea',
            'Operador',
            { label: 'Micros vistas', numeric: true },
            { label: 'Flota inscrita', numeric: true },
            { label: 'Año (mediana)', numeric: true },
            { label: 'Nuevas', numeric: true },
            'Modelo más común',
          ]}
          bodyClassName="divide-y align-top text-[13px]"
        >
          {LINE_CENSUS.map((row) => (
            <tr key={row.key}>
              <td className="whitespace-nowrap px-3 py-2 font-condensed text-[14px] font-bold">{row.label}</td>
              <td className="px-3 py-2">{row.name ?? '—'}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.buses}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.registered ?? '—'}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.medianYear ?? '—'}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.recent || '—'}</td>
              <td className="px-3 py-2">{row.topModel ? `${row.topModel[0]} (${row.topModel[1]})` : '—'}</td>
            </tr>
          ))}
        </DataTable>
        <p className="text-[12px] text-muted-foreground">
          Una micro cuenta en cada línea en que se vio. Un folio va a la línea en que se vio la mayoría
          de sus micros; una línea puede tener más de uno (la 50, con dos empresas). Sin «Flota
          inscrita»: ninguna micro de la línea tiene ficha todavía.
        </p>
      </Section>

      <Section title="Buscar una micro">
        <p>
          Cada micro de la lista, con su ficha del registro. La patente es la que muestra el visor en
          cada llegada.
        </p>
        <BusSearch />
      </Section>

      <Section title="Lo que viene">
        <Timeline
          items={[
            { date: 'Tras Contraloría', event: 'Las otras 14 eléctricas de Las Galaxias, que compró 22.', source: SRC.sabes15 },
            { date: 'Desde fines de 2026', event: 'Cerca de 200 micros nuevas, eléctricas y diésel, con acceso universal; primero las diésel.', source: SRC.conceahora },
            { date: 'Sin fecha', event: 'Más eléctricas para Ruta Las Playas y 8 nuevas de Buses Campanil para la 50 SU.', source: SRC.sabes },
            { date: '2027', event: 'Renueva tu Micro con una línea solo para buses eléctricos: 94 en 2027, según el Gobierno Regional; las empresas deben tener carga en sus terminales para recibir el subsidio.', source: SRC.dcElectricos },
            { date: '2027', event: 'Diésel estándar Red en las líneas 17, 20, 21, 23, 50 y 52 (una sola nota de prensa, sin fuente oficial).', source: SRC.sala },
            {
              date: 'Un año después de adjudicar',
              event: (
                <>
                  Coronel–Lota: 50 eléctricas y 30 diésel. Las cinco ofertas quedaron admisibles el
                  2-dic-2026; evaluación técnica el 18-dic y económica y final hasta el 20-ene-2027 (ver{' '}
                  <a href="/wiki/concepcion-coronel-lota">Concepción–Coronel–Lota</a>).
                </>
              ),
            },
          ]}
        />
      </Section>

      <Section title="Qué ve el GPS y qué no">
        <p>
          El GPS sirve para contar las micros accesibles que de verdad salen a la calle, línea por
          línea, pero no reconoce todas: es un piso, no el total.
        </p>
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <strong>Cómo cuenta.</strong> El recolector del visor sigue cada micro por un código fijo
            hecho con su patente (la patente nunca se guarda). La fuente en vivo, la misma de la app
            Red Regional, marca algunas con el ícono de bus accesible; el visor cuenta por línea y por
            recorrido las que lo traen y no publica códigos de micros.
          </li>
          <li>
            <strong>Lo que se le escapa.</strong> De las eléctricas de Ruta Las Playas solo aparecen
            algunas (en la 30H y la 30Z) y las nuevas de Las Galaxias salen sin el ícono. Desde al
            menos el 7-dic-2026 la fuente ya no dice qué micros son eléctricas.
          </li>
          <li>
            <strong>Cómo reconoce las eléctricas.</strong> Desde el 15-dic-2026 el recolector busca el
            modelo de cada micro en la consulta del Registro Nacional y la marca eléctrica si su modelo
            lo es, como el LCK6850 EVG de Zhongtong (30Z/H) o el XMQ6900G E-Tech de King Long (10J/L).
            El visor pone el rayo en esa micro y junto al recorrido que las tiene la mayoría de los
            días. Una micro con inscripción provisoria aparece cuando la inscripción queda firme.
          </li>
          <li>
            <strong>Lo que no puede saber.</strong> Wifi, aire y cargadores: ninguna fuente pública los
            da micro por micro. La lista completa de la flota inscrita solo se obtiene pidiéndola a la
            Subsecretaría de Transportes: la de este artículo junta, una por una, las micros que salieron
            a la calle.
          </li>
          <li>
            <strong>La lista de micros.</strong> Sale de mirar la fuente en vivo (las micros con GPS de
            cada recorrido, las mismas del mapa) y de buscar cada patente nueva en la consulta del
            registro. Del registro se guardan año, marca, modelo, fecha de entrada y folio con su flota;
            nunca el nombre del responsable del servicio. Una micro que no se ve en 120 días sale de la
            lista. Va al día del {readableDate(REGISTRY_DATE)}.
          </li>
          <li>
            <strong>Ventana corta.</strong> El código por micro existe desde el 6-dic-2026 y una micro
            que no salió en los últimos {count.days} días no cuenta. Con algunas semanas la cifra se
            asienta.
          </li>
        </ul>
      </Section>
    </div>
  );
}
