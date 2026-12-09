import { describe, expect, it } from 'vitest';
import { stopIdFromLink, stopLinkRef } from './stop-link';

describe('paradero en un enlace', () => {
  it('va con su código del GTFS y vuelve al id', () => {
    for (const code of ['37477', 'PV12', 'F-1', 'R-1']) {
      expect(stopLinkRef(`gtfs-stop-${code}`)).toBe(code);
      expect(stopIdFromLink(code)).toBe(`gtfs-stop-${code}`);
    }
  });

  it('los enlaces viejos y las estaciones del Biotrén pasan tal cual', () => {
    expect(stopIdFromLink('gtfs-stop-37477')).toBe('gtfs-stop-37477');
    expect(stopLinkRef('osm-4455930417')).toBe('osm-4455930417');
    expect(stopIdFromLink('osm-4455930417')).toBe('osm-4455930417');
  });
});
