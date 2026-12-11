import { afterEach, describe, expect, it } from 'vitest';
import { clearRecents, getRecents, MAX_RECENTS, rememberRecent, subscribeRecents } from '@/lib/recent-items';

afterEach(() => clearRecents());

describe('recientes del buscador', () => {
  it('el último abierto va primero, sin repetirse', () => {
    rememberRecent({ kind: 'route', id: '30QE' });
    rememberRecent({ kind: 'stop', id: 'gtfs-stop-37477' });
    rememberRecent({ kind: 'route', id: '30QE' });
    expect(getRecents()).toEqual([
      { kind: 'route', id: '30QE' },
      { kind: 'stop', id: 'gtfs-stop-37477' },
    ]);
  });

  it(`recuerda ${MAX_RECENTS}: el más viejo sale`, () => {
    for (let i = 0; i <= MAX_RECENTS; i++) rememberRecent({ kind: 'stop', id: `s${i}` });
    expect(getRecents()).toHaveLength(MAX_RECENTS);
    expect(getRecents()[0].id).toBe(`s${MAX_RECENTS}`);
    expect(getRecents().some((r) => r.id === 's0')).toBe(false);
  });

  it('avisa solo cuando cambia', () => {
    let calls = 0;
    const off = subscribeRecents(() => calls++);
    rememberRecent({ kind: 'route', id: '10AN' });
    rememberRecent({ kind: 'route', id: '10AN' });
    off();
    expect(calls).toBe(1);
  });

  it('un paradero y un recorrido con el mismo id son dos', () => {
    rememberRecent({ kind: 'route', id: 'x' });
    rememberRecent({ kind: 'stop', id: 'x' });
    expect(getRecents()).toHaveLength(2);
  });
});
