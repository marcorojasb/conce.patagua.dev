// Lista de micros del Gran Concepción, una por una: las patentes que la
// fuente en vivo muestra en la calle (las mismas que el visor pone en cada
// llegada) y la ficha de cada una en la consulta pública por patente del
// Registro Nacional de Servicios de Transporte Público de Pasajeros del MTT
// (https://apps.mtt.cl/consultaweb/). Sale src/data/fleet-registry.generated.ts,
// que lee el artículo «Micros de alto estándar» del wiki.
//
//   npm run sync:fleet-registry                 # 3 vueltas, 5 min entre una y otra
//   npm run sync:fleet-registry -- --rounds 12  # más vueltas: más micros
//   npm run sync:fleet-registry -- --lookups 0  # solo mirar la calle
//
// Cada vuelta pide a /api/route-vehicles de producción las micros de todos los
// recorridos (16 servicios por llamada, como el visor, una llamada cada 17 s:
// el tope de la intermediaria es de 60 servicios por minuto). Después consulta el
// registro solo por las patentes nuevas (o las consultadas hace más de
// --recheck-days días), una cada --pause segundos. Una micro que no se ve hace
// más de --keep-days días sale de la lista. El archivo se rehace solo si
// cambió algo más que la fecha.
//
// Nunca se guarda el «Nombre del Responsable del Servicio» que muestra la
// consulta: puede ser una persona natural.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GTFS_BUS_ROUTES } from '../src/data/gtfs-bus-routes.generated.ts';
import { routeCodeKey, routeOfVariant } from '../src/lib/route-code-key.ts';
import { visorServiceNames } from '../src/realtime/source-names.ts';
import {
  PLATE,
  busOfRow,
  formFields,
  mergeSighting,
  parseRntPage,
  renderRegistry,
  rowsOfGenerated,
  type RegistryBus,
} from './lib/fleet-registry.ts';
import { curlGet } from './lib/overpass.ts';
import { writeGeneratedFiles } from './lib/write-generated.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'src/data/fleet-registry.generated.ts');
const RNT_URL = 'https://apps.mtt.cl/consultaweb/';
const UA = 'conce.patagua.dev fleet-registry (+https://conce.patagua.dev/wiki/micros-alto-estandar)';
const PAIRS_PER_CALL = 16;

function option(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = Number(process.argv[i + 1]);
  if (!Number.isFinite(value) || value < 0) throw new Error(`--${name} pide un número`);
  return value;
}

function textOption(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : (process.argv[i + 1] ?? fallback);
}

const ROUNDS = option('rounds', 3);
const EVERY_S = option('every', 300);
const LOOKUPS = option('lookups', 600);
const PAUSE_S = option('pause', 1.5);
const CALL_PAUSE_S = option('call-pause', 17);
const RECHECK_DAYS = option('recheck-days', 180);
const KEEP_DAYS = option('keep-days', 120);
const BASE = textOption('base', 'https://conce.patagua.dev');

const sleep = (s: number) => new Promise((done) => setTimeout(done, s * 1000));

/** Día de hoy en Chile (ISO). */
function chileDay(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(date);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

/** Servicio de la fuente ("02A:I", "201AUI:I") → recorrido del visor (`route.code`, que es el `ref` del GTFS: "02AD", "201"). */
function servicePairs(): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const route of GTFS_BUS_ROUTES) {
    for (const direction of route.directions ?? []) {
      for (const name of visorServiceNames(route.ref, direction)) {
        const pair = `${name}:${direction.directionId === 0 ? 'I' : 'R'}`;
        if (!pairs.has(pair)) pairs.set(pair, route.ref);
      }
    }
  }
  return pairs;
}

interface VehiclesBody {
  services?: Record<string, { vehicles?: Array<{ plate?: unknown; resourceId?: unknown }> | null }>;
}

async function sweep(pairs: Map<string, string>, buses: Map<string, RegistryBus>): Promise<number> {
  const keys = [...pairs.keys()];
  const today = chileDay();
  let seen = 0;
  for (let i = 0; i < keys.length; i += PAIRS_PER_CALL) {
    const batch = keys.slice(i, i + PAIRS_PER_CALL);
    let body: VehiclesBody;
    try {
      body = JSON.parse(await curlGet(`${BASE}/api/route-vehicles?services=${batch.join(',')}`)) as VehiclesBody;
    } catch (error) {
      console.warn(`  route-vehicles falló (${(error as Error).message}); sigue con la tanda siguiente`);
      await sleep(CALL_PAUSE_S);
      continue;
    }
    for (const [service, value] of Object.entries(body.services ?? {})) {
      const route = pairs.get(service);
      if (!route) continue;
      for (const vehicle of value.vehicles ?? []) {
        const plate = typeof vehicle.plate === 'string' ? vehicle.plate.toUpperCase().replace(/[\s.-]+/g, '') : '';
        if (!PLATE.test(plate)) continue;
        seen++;
        const previous = buses.get(plate);
        const sighting = mergeSighting(previous, {
          routes: [route],
          universal: vehicle.resourceId === 31,
          firstSeen: today,
          lastSeen: today,
        });
        buses.set(plate, { plate, rnt: previous?.rnt ?? null, checked: previous?.checked ?? null, ...sighting });
      }
    }
    await sleep(CALL_PAUSE_S);
  }
  return seen;
}

function curl(args: string[], timeoutSec = 30): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn('curl', ['-sS', '-f', '-L', '-m', String(timeoutSec), '-H', `User-Agent: ${UA}`, ...args]);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (b: Buffer) => { stdout += b.toString('utf8'); });
    child.stderr.on('data', (b: Buffer) => { stderr += b.toString('utf8'); });
    child.on('close', (code) => (code === 0 ? done(stdout) : fail(new Error(`curl ${code}: ${stderr.trim()}`))));
    child.on('error', fail);
  });
}

/** Consulta una patente: primero la página (cookies y campos del formulario), después el formulario. */
async function lookup(plate: string, jar: string): Promise<RegistryBus['rnt']> {
  const page = await curl(['-c', jar, '-b', jar, RNT_URL]);
  const fields = { ...formFields(page), __EVENTTARGET: '', __EVENTARGUMENT: '', 'ctl00$MainContent$ppu': plate, 'ctl00$MainContent$btn_buscar': 'Buscar' };
  const form = Object.entries(fields).flatMap(([name, value]) => ['--data-urlencode', `${name}=${value}`]);
  return parseRntPage(await curl(['-c', jar, '-b', jar, ...form, RNT_URL]));
}

async function main() {
  const buses = new Map<string, RegistryBus>();
  if (existsSync(OUT)) {
    for (const row of rowsOfGenerated(readFileSync(OUT, 'utf8'))) buses.set(row[0], busOfRow(row));
  }
  // Un recorrido que el GTFS traía suelto y el sync juntó con otro (80H y 80K
  // son la 80KH): sus micros pasan al recorrido que lleva ese letrero.
  const routes = GTFS_BUS_ROUTES.map((route) => ({ ...route, code: route.ref }));
  const codes = new Set(routes.map((route) => route.code));
  for (const bus of buses.values()) {
    bus.routes = [...new Set(bus.routes.map((code) => (codes.has(code) ? code : (routeOfVariant(routes, routeCodeKey(code))?.route.code ?? code))))].sort();
  }
  const before = buses.size;
  const pairs = servicePairs();
  console.log(`${before} micros en la lista; ${pairs.size} servicios de la fuente por vuelta`);

  for (let round = 1; round <= ROUNDS; round++) {
    const started = Date.now();
    const seen = await sweep(pairs, buses);
    console.log(`vuelta ${round}/${ROUNDS}: ${seen} micros en la calle, ${buses.size} en la lista`);
    if (round < ROUNDS) await sleep(Math.max(0, EVERY_S - (Date.now() - started) / 1000));
  }

  const today = chileDay();
  for (const [plate, bus] of buses) {
    if (daysBetween(bus.lastSeen, today) > KEEP_DAYS) buses.delete(plate);
  }

  const due = [...buses.values()]
    .filter((bus) => !bus.checked || daysBetween(bus.checked, today) > RECHECK_DAYS)
    .sort((a, b) => (a.checked ?? '').localeCompare(b.checked ?? '') || a.plate.localeCompare(b.plate))
    .slice(0, LOOKUPS);
  if (due.length > 0) {
    const dir = mkdtempSync(join(tmpdir(), 'rnt-'));
    const jar = join(dir, 'cookies');
    let found = 0;
    let failed = 0;
    try {
      for (const [i, bus] of due.entries()) {
        try {
          bus.rnt = await lookup(bus.plate, jar);
          bus.checked = today;
          if (bus.rnt) found++;
        } catch (error) {
          failed++;
          console.warn(`  ${bus.plate}: ${(error as Error).message}`);
          if (failed >= 10 && failed > i / 2) throw new Error('La consulta del registro falla seguido; se corta aquí', { cause: error });
          await sleep(10);
        }
        if ((i + 1) % 50 === 0) console.log(`  registro: ${i + 1} de ${due.length}`);
        await sleep(PAUSE_S);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
      console.log(`registro: ${due.length - failed} consultadas, ${found} con ficha, ${failed} fallidas`);
    }
  }

  const list = [...buses.values()];
  const withRecord = list.filter((bus) => bus.rnt).length;
  const [written] = writeGeneratedFiles([{ path: OUT, content: renderRegistry(list, new Date().toISOString()) }]);
  console.log(
    `${list.length} micros (${list.length - before >= 0 ? '+' : ''}${list.length - before}), ${withRecord} con ficha del registro, ` +
      `${list.filter((bus) => bus.universal).length} con acceso universal; ${written ? 'archivo rehecho' : 'sin cambios'}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
