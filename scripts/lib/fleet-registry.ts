// Ficha de cada micro en el Registro Nacional de Servicios de Transporte
// Público de Pasajeros (RNSTPP) del MTT, como la muestra su consulta pública
// por patente (https://apps.mtt.cl/consultaweb/): año, marca y modelo (de las
// plantas de revisión técnica), desde cuándo está inscrita y el folio del
// servicio con su flota. Funciones puras para scripts/sync-fleet-registry.ts.
//
// Nunca se guarda el «Nombre del Responsable del Servicio»: puede ser una
// persona natural.

export interface RntRecord {
  /** Fecha de entrada al registro, ISO (YYYY-MM-DD). */
  rntSince: string | null;
  serviceType: string | null;
  status: string | null;
  region: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  folio: string | null;
  folioFleet: number | null;
}

const LABELS: Record<string, keyof RntRecord> = {
  'Fecha de Entrada RNT': 'rntSince',
  'Tipo de Servicio': 'serviceType',
  'Estado de Vehículo': 'status',
  'Región': 'region',
  'Año de fabricación': 'year',
  'Marca(**)': 'make',
  'Modelo(**)': 'model',
  'Folio Servicio': 'folio',
  'Flota Asociada al Servicio': 'folioFleet',
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };

function decode(text: string): string {
  return text
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name])
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** "19-05-2026" → "2026-05-19". */
function isoDate(value: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

/** Celdas de texto de la respuesta, en orden. */
function cellsOf(html: string): string[] {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .split(/<[^>]+>/)
    .map(decode)
    .filter(Boolean);
}

/** Campos del registro tal como los escribe la consulta, por su nombre en RntRecord. */
export type RntFields = Partial<Record<keyof RntRecord, string>>;

/** Lee la respuesta de la consulta por patente; null si la patente no está en el registro. */
export function parseRntPage(html: string): RntRecord | null {
  const cells = cellsOf(html);
  const raw: RntFields = {};
  cells.forEach((cell, i) => {
    const key = LABELS[cell];
    if (!key || key in raw) return;
    const next = cells[i + 1] ?? '';
    raw[key] = next in LABELS || next.startsWith('DATOS DEL') ? '' : next;
  });
  return rntRecordOf(raw);
}

/** Normaliza los campos leídos; null si no traen año ni marca (patente fuera del registro). */
export function rntRecordOf(raw: RntFields): RntRecord | null {
  if (!raw.year && !raw.make) return null;
  const year = Number(raw.year);
  const fleet = Number(raw.folioFleet);
  const text = (value: string | undefined) => (value ? value : null);
  return {
    rntSince: raw.rntSince ? isoDate(raw.rntSince) : null,
    serviceType: text(raw.serviceType),
    status: text(raw.status),
    region: text(raw.region),
    year: Number.isInteger(year) && year > 1950 ? year : null,
    make: raw.make ? normalizeMake(raw.make) : null,
    model: raw.model ? normalizeModel(raw.model) : null,
    folio: text(raw.folio),
    folioFleet: Number.isInteger(fleet) && fleet > 0 ? fleet : null,
  };
}

/** Campos ocultos del formulario (ASP.NET) que la consulta pide de vuelta. */
export function formFields(html: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const name of ['__VIEWSTATE', '__VIEWSTATEGENERATOR', '__EVENTVALIDATION']) {
    const match = new RegExp(`name="${name}"[^>]*value="([^"]*)"`).exec(html) ?? new RegExp(`value="([^"]*)"[^>]*name="${name}"`).exec(html);
    if (!match) throw new Error(`La consulta del registro no trae ${name}: ¿cambió la página?`);
    fields[name] = decode(match[1]);
  }
  return fields;
}

/** Marcas como se escriben ("ZHONG TONG" y "ZHONGTONG" son la misma). */
const MAKE_NAMES: Record<string, string> = {
  ZHONGTONG: 'Zhongtong',
  MERCEDESBENZ: 'Mercedes-Benz',
  KINGLONG: 'King Long',
  GOLDENDRAGON: 'Golden Dragon',
  VOLKSWAGEN: 'Volkswagen',
  VW: 'Volkswagen',
  BYD: 'BYD',
  JAC: 'JAC',
  JMC: 'JMC',
  MAN: 'MAN',
};

export function normalizeMake(raw: string): string {
  const key = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (MAKE_NAMES[key]) return MAKE_NAMES[key];
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());
}

export function normalizeModel(raw: string): string {
  // "LO916" y "LO 916" son el mismo chasis de Mercedes-Benz.
  return raw.trim().replace(/\s+/g, ' ').toUpperCase().replace(/^(LO|OF)-?(\d)/, '$1 $2');
}

/** Lo que se vio de una micro en la fuente en vivo (micros por línea del visor). */
export interface Sighting {
  /** Recorridos del visor (`route.code`) en que se vio. */
  routes: string[];
  /** Alguna vez con `resourceId` 31 (ícono de bus accesible). */
  universal: boolean;
  /** Días (ISO, hora de Chile) en que se vio por primera y última vez. */
  firstSeen: string;
  lastSeen: string;
}

export interface RegistryBus extends Sighting {
  plate: string;
  /** null: la patente no está en el registro (o no se pudo leer). */
  rnt: RntRecord | null;
  /** Día en que se consultó el registro. */
  checked: string | null;
}

export function mergeSighting(previous: Sighting | undefined, next: Sighting): Sighting {
  if (!previous) return { ...next, routes: [...new Set(next.routes)].sort() };
  return {
    routes: [...new Set([...previous.routes, ...next.routes])].sort(),
    universal: previous.universal || next.universal,
    firstSeen: previous.firstSeen < next.firstSeen ? previous.firstSeen : next.firstSeen,
    lastSeen: previous.lastSeen > next.lastSeen ? previous.lastSeen : next.lastSeen,
  };
}

/** Patente de la fuente en vivo: 4 letras y 2 números (o el formato viejo, 2 y 4). */
export const PLATE = /^(?:[B-DF-HJ-LPR-TV-Z]{4}\d{2}|[A-Z]{2}\d{4})$/;

type Row = [
  plate: string,
  routes: string,
  universal: 0 | 1,
  firstSeen: string,
  lastSeen: string,
  checked: string,
  year: number,
  make: string,
  model: string,
  rntSince: string,
  folio: string,
  folioFleet: number,
];

function rowOf(bus: RegistryBus): Row {
  const r = bus.rnt;
  return [
    bus.plate,
    bus.routes.join(' '),
    bus.universal ? 1 : 0,
    bus.firstSeen,
    bus.lastSeen,
    bus.checked ?? '',
    r?.year ?? 0,
    r?.make ?? '',
    r?.model ?? '',
    r?.rntSince ?? '',
    r?.folio ?? '',
    r?.folioFleet ?? 0,
  ];
}

/** Lee una fila del archivo generado (lo inverso de rowOf). */
export function busOfRow(row: Row): RegistryBus {
  const [plate, routes, universal, firstSeen, lastSeen, checked, year, make, model, rntSince, folio, folioFleet] = row;
  const found = Boolean(make || model || year);
  return {
    plate,
    routes: routes ? routes.split(' ') : [],
    universal: universal === 1,
    firstSeen,
    lastSeen,
    checked: checked || null,
    rnt: found
      ? {
          rntSince: rntSince || null,
          serviceType: null,
          status: null,
          region: null,
          year: year || null,
          // Normalizar al leer: una regla nueva corrige también lo ya guardado.
          make: make ? normalizeMake(make) : null,
          model: model ? normalizeModel(model) : null,
          folio: folio || null,
          folioFleet: folioFleet || null,
        }
      : null,
  };
}

export function renderRegistry(buses: RegistryBus[], generatedAt: string): string {
  const rows = [...buses].sort((a, b) => a.plate.localeCompare(b.plate)).map(rowOf);
  return `// AUTO-GENERATED by scripts/sync-fleet-registry.ts on ${generatedAt}.
// Micros que la fuente en vivo mostró en la calle (micros por línea del visor)
// y su ficha en la consulta pública por patente del Registro Nacional de
// Servicios de Transporte Público de Pasajeros del MTT
// (https://apps.mtt.cl/consultaweb/): año, marca y modelo (de las plantas de
// revisión técnica), entrada al registro y folio del servicio con su flota.
// Sin el nombre del responsable del servicio. Re-generate: \`npm run sync:fleet-registry\`.

export interface RegisteredBus {
  plate: string;
  /** Recorridos del visor (\`route.code\`) en que se vio. */
  routes: string[];
  /** La fuente la mostró alguna vez con el ícono de bus accesible. */
  universal: boolean;
  firstSeen: string;
  lastSeen: string;
  /** Día en que se consultó el registro; null si todavía no. */
  checked: string | null;
  /** null si la patente no está en el registro. */
  year: number | null;
  make: string | null;
  model: string | null;
  /** Entrada al registro (ISO). */
  rntSince: string | null;
  folio: string | null;
  /** Flota inscrita en ese folio. */
  folioFleet: number | null;
}

export const FLEET_REGISTRY_GENERATED_AT = '${generatedAt}';

// [patente, recorridos, acceso universal, visto primero, visto último, consultado, año, marca, modelo, en el registro desde, folio, flota del folio]
type Row = [string, string, 0 | 1, string, string, string, number, string, string, string, string, number];

const ROWS: Row[] = [
${rows.map((row) => `  ${JSON.stringify(row)},`).join('\n')}
];

export const FLEET_REGISTRY: RegisteredBus[] = ROWS.map(
  ([plate, routes, universal, firstSeen, lastSeen, checked, year, make, model, rntSince, folio, folioFleet]) => ({
    plate,
    routes: routes ? routes.split(' ') : [],
    universal: universal === 1,
    firstSeen,
    lastSeen,
    checked: checked || null,
    year: year || null,
    make: make || null,
    model: model || null,
    rntSince: rntSince || null,
    folio: folio || null,
    folioFleet: folioFleet || null,
  }),
);
`;
}

/** Filas del archivo generado, para volver a leerlo sin importar TypeScript. */
export function rowsOfGenerated(source: string): Row[] {
  const start = source.indexOf('const ROWS: Row[] = [');
  if (start < 0) return [];
  const end = source.indexOf('\n];', start);
  const body = source.slice(source.indexOf('[', start + 'const ROWS: Row[] = '.length - 1), end + 2);
  return JSON.parse(body.replace(/,\n\]$/, '\n]')) as Row[];
}
