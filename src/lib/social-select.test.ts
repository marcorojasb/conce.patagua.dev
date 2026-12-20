import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { resolveAnomalies } from '@/lib/anomalies';
import { resolveGpsDetours, type GpsDetourSection } from '@/lib/gps-detours';
import {
  DETOUR_CONFIRM_MS,
  SOCIAL_MAX_AGE_MS,
  emptySocialLog,
  pickSocialPosts,
  recordSocialPicks,
  type SocialInput,
  type SocialLog,
} from '@/lib/social-select';
import { parseAnomalies } from '@/realtime/anomalies';
import { anomaliesFixture } from '@/realtime/anomalies.fixtures';
import { parseGpsDetours } from '@/realtime/gps-detours';
import { gpsDetoursFixture } from '@/realtime/gps-detours.fixtures';

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

const NOW = Date.parse('2026-12-11T09:00:00-03:00');
const MIN = 60_000;

/** Un desvío de ejemplo que sigue, con el aviso del recolector hace `minutes` minutos. */
function section(minutes: number, extra: Partial<GpsDetourSection> = {}): GpsDetourSection {
  const base = resolveGpsDetours(parseGpsDetours(gpsDetoursFixture(NOW))!, routes.ROUTES, NOW).find((s) => s.endedAt == null && s.repeats.length === 0)!;
  return { ...base, kind: 'calle', detectedAt: NOW - minutes * MIN, since: NOW - (minutes + 20) * MIN, endedAt: null, repeats: [], habit: null, ...extra };
}

const tacos = (now = NOW) => resolveAnomalies(parseAnomalies(anomaliesFixture(now))!, routes.ROUTES).tacos;

const input = (over: Partial<SocialInput> = {}): SocialInput => ({
  now: NOW,
  sections: [],
  detoursAt: NOW - 2 * MIN,
  tacos: [],
  tacosAt: null,
  outage: false,
  ...over,
});

/** Un registro en que la lista trae estos desvíos desde hace `minutes` minutos. */
const listedFor = (minutes: number, ...sections: GpsDetourSection[]): SocialLog => ({
  ...emptySocialLog(),
  listed: Object.fromEntries(sections.map((s) => [s.id, NOW - minutes * MIN])),
});

/** El selector lista por lista (una cada 15 min desde NOW, cada una recién hecha): qué salió en cada una. */
function run(lists: GpsDetourSection[][], log = emptySocialLog()) {
  const out: string[][] = [];
  lists.forEach((sections, i) => {
    const step = input({ now: NOW + i * 15 * MIN, sections, detoursAt: NOW + i * 15 * MIN - MIN });
    const picks = pickSocialPosts(step, log);
    log = recordSocialPicks(log, picks, step);
    out.push(picks.map((p) => p.kind));
  });
  return { out, log };
}

describe('qué desvíos salen en redes', () => {
  it(`uno nuevo sale cuando la lista lo trae sin faltar ${DETOUR_CONFIRM_MS / MIN} min, y una sola vez`, () => {
    const s = section(5);
    const { out, log } = run([[s], [s], [s], [s]]);
    expect(out).toEqual([[], [], ['desvio'], []]);
    expect(log.detours[s.id]).toEqual({ postedAt: NOW + 30 * MIN, endedAt: null });
    expect(log.listed).toEqual({});
  });

  it('uno que falta en una lista empieza de nuevo, y uno que se asoma una vez, aunque su aviso sea de hace horas, no sale', () => {
    const s = section(5);
    expect(run([[s], [], [s], [s]]).out).toEqual([[], [], [], []]);
    expect(run([[s], [], [s], [s], [s]]).out.at(-1)).toEqual(['desvio']);
    const old = section(4 * 60);
    expect(run([[old], []]).out).toEqual([[], []]);
  });

  it('uno de una sola línea no sale', () => {
    const linea = section(5, { kind: 'linea' });
    expect(run([[linea], [linea], [linea], [linea]]).out).toEqual([[], [], [], []]);
  });

  it('sin una lista al día no se olvida desde cuándo estaba', () => {
    const s = section(5);
    const log = listedFor(20, s);
    const stale = input({ sections: [], detoursAt: NOW - SOCIAL_MAX_AGE_MS - MIN });
    expect(recordSocialPicks(log, [], stale).listed).toEqual({ [s.id]: NOW - 20 * MIN });
    expect(recordSocialPicks(log, [], input({ detoursAt: null })).listed).toEqual({ [s.id]: NOW - 20 * MIN });
  });

  it('lo de siempre no es novedad: ni uno que se repite ni uno habitual a esta hora; sí uno que a esta hora es novedad aunque se repita', () => {
    const repeats = [NOW - 24 * 60 * MIN];
    const repite = section(45, { repeats });
    expect(pickSocialPosts(input({ sections: [repite] }), listedFor(45, repite))).toEqual([]);
    const habitual = section(45, { habit: { dayType: 0, hours: [7, 9] } });
    expect(pickSocialPosts(input({ sections: [habitual] }), listedFor(45, habitual))).toEqual([]);
    const novedad = section(45, { repeats, habit: { dayType: 0, hours: null } });
    expect(pickSocialPosts(input({ sections: [novedad] }), listedFor(45, novedad))).toEqual([{ kind: 'desvio', section: novedad }]);
  });

  it('el fin sale solo de uno publicado, una vez; uno que terminó sin haber salido no dice nada', () => {
    const ended = section(90, { endedAt: NOW - 5 * MIN });
    expect(pickSocialPosts(input({ sections: [ended] }), listedFor(90, ended))).toEqual([]);
    const log: SocialLog = { ...emptySocialLog(), detours: { [ended.id]: { postedAt: NOW - 60 * MIN, endedAt: null } } };
    const picks = pickSocialPosts(input({ sections: [ended] }), log);
    expect(picks).toEqual([{ kind: 'desvio-fin', section: ended, endedAt: NOW - 5 * MIN }]);
    const after = recordSocialPicks(log, picks, input({ sections: [ended] }));
    expect(after.detours[ended.id]).toEqual({ postedAt: NOW - 60 * MIN, endedAt: NOW - 5 * MIN });
    expect(pickSocialPosts(input({ sections: [ended] }), after)).toEqual([]);
  });

  it(`uno publicado que la lista deja de traer sin fin queda para revisar tras ${DETOUR_CONFIRM_MS / MIN} min sin volver, una vez; si vuelve terminado, sale su fin`, () => {
    const s = section(5);
    const posted: SocialLog = { ...emptySocialLog(), detours: { [s.id]: { postedAt: NOW - 60 * MIN, endedAt: null } } };
    const { out, log } = run([[], [], [], []], posted);
    expect(out).toEqual([[], [], ['desvio-fuera'], []]);
    expect(log.detours[s.id]).toEqual({ postedAt: NOW - 60 * MIN, endedAt: null, lostAt: NOW + 30 * MIN });
    expect(log.missing).toEqual({});
    // Si vuelve antes, la cuenta empieza de nuevo.
    expect(run([[], [s], [], []], posted).out).toEqual([[], [], [], []]);
    expect(run([[], [], [], [], [{ ...s, endedAt: NOW + 50 * MIN }]], posted).out).toEqual([[], [], ['desvio-fuera'], [], ['desvio-fin']]);
  });

  it(`con datos de más de ${SOCIAL_MAX_AGE_MS / MIN} min no sale nada, tampoco el fin`, () => {
    const s = section(60);
    const old = input({ sections: [s], detoursAt: NOW - SOCIAL_MAX_AGE_MS - MIN });
    expect(pickSocialPosts(old, listedFor(60, s))).toEqual([]);
    const log: SocialLog = { ...emptySocialLog(), detours: { [s.id]: { postedAt: NOW - 30 * MIN, endedAt: null } } };
    expect(pickSocialPosts({ ...old, sections: [{ ...s, endedAt: NOW - 20 * MIN }] }, log)).toEqual([]);
    expect(pickSocialPosts(input({ sections: [s], detoursAt: null }), listedFor(60, s))).toEqual([]);
  });
});

describe('qué tacos salen en redes', () => {
  it('apenas lo dice el detector, una vez por trecho y día; el fin cuando una evaluación al día ya no lo trae', () => {
    const [paicavi, mayo] = tacos();
    const at = NOW - 2 * MIN;
    const picks = pickSocialPosts(input({ tacos: [paicavi, mayo], tacosAt: at }), emptySocialLog());
    // De lo más antiguo a lo más nuevo: el de Paicaví empezó antes.
    expect(picks.map((p) => (p.kind === 'taco' ? p.taco.id : p.kind))).toEqual([paicavi.id, mayo.id]);
    let log = recordSocialPicks(emptySocialLog(), picks, input({ tacos: [paicavi, mayo], tacosAt: at }));
    expect(pickSocialPosts(input({ tacos: [paicavi, mayo], tacosAt: at }), log)).toEqual([]);
    // La siguiente evaluación ya no trae el de Paicaví.
    const next = input({ now: NOW + 5 * MIN, tacos: [mayo], tacosAt: NOW + 3 * MIN });
    const fin = pickSocialPosts(next, log);
    expect(fin).toEqual([{ kind: 'taco-fin', id: paicavi.id, endedAt: NOW + 3 * MIN }]);
    log = recordSocialPicks(log, fin, next);
    // Si vuelve el mismo día, no sale otra vez; al otro día, sí.
    expect(pickSocialPosts(input({ now: NOW + 60 * MIN, tacos: [paicavi], tacosAt: NOW + 58 * MIN }), log).filter((p) => p.kind === 'taco')).toEqual([]);
    const tomorrow = NOW + 24 * 60 * MIN;
    expect(pickSocialPosts(input({ now: tomorrow, tacos: [paicavi], tacosAt: tomorrow - MIN }), log).filter((p) => p.kind === 'taco')).toHaveLength(1);
  });

  it('con la fuente sin GPS no sale un taco ni se da por terminado uno publicado', () => {
    const [paicavi] = tacos();
    const at = NOW - 2 * MIN;
    expect(pickSocialPosts(input({ tacos: [paicavi], tacosAt: at, outage: true }), emptySocialLog())).toEqual([]);
    const log: SocialLog = { ...emptySocialLog(), tacos: { [paicavi.id]: { day: '2026-12-11', postedAt: NOW - 30 * MIN, endedAt: null } } };
    expect(pickSocialPosts(input({ tacos: [], tacosAt: at, outage: true }), log)).toEqual([]);
  });

  it('sin una evaluación al día no sale nada ni se da por terminado ninguno', () => {
    const [paicavi] = tacos();
    expect(pickSocialPosts(input({ tacos: [paicavi], tacosAt: NOW - SOCIAL_MAX_AGE_MS - MIN }), emptySocialLog())).toEqual([]);
    const log: SocialLog = { ...emptySocialLog(), tacos: { [paicavi.id]: { day: '2026-12-11', postedAt: NOW - 30 * MIN, endedAt: null } } };
    expect(pickSocialPosts(input({ tacos: [], tacosAt: null }), log)).toEqual([]);
  });
});

it('primero los fines y después lo nuevo', () => {
  const ended = section(90, { endedAt: NOW - 5 * MIN });
  const fresh = { ...section(40), id: 'otro' };
  const log: SocialLog = { ...listedFor(40, fresh), detours: { [ended.id]: { postedAt: NOW - 60 * MIN, endedAt: null } } };
  expect(pickSocialPosts(input({ sections: [fresh, ended] }), log).map((p) => p.kind)).toEqual(['desvio-fin', 'desvio']);
});
