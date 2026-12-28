// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OFFICIAL_NOTICE_PAGE, parseOfficialNotices, resetOfficialNotices, useOfficialNotices, X_POST_PAGE } from '@/realtime/official-notices';
import { INCENDIO_MONDAY, INCENDIO_X_NOTICE, officialNoticesFixture, PODA_NOTICE, xNoticesFixture } from '@/realtime/official-notices.fixtures';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetOfficialNotices();
});

describe('parseOfficialNotices', () => {
  it('lee los avisos como los deja el Worker', () => {
    const [poda] = parseOfficialNotices(officialNoticesFixture())!;
    expect(poda).toMatchObject({
      id: PODA_NOTICE.id,
      url: PODA_NOTICE.url,
      kind: 'Trabajos',
      comuna: 'Concepción',
      streets: ['Abdón Cifuentes', 'Jerónimo de Quiroga'],
      closes: true,
      from: '2026-12-12T12:00:00.000Z',
      to: '2026-12-12T19:00:00.000Z',
      placed: 'mapa',
    });
    expect(poda.points).toHaveLength(2);
    expect(parseOfficialNotices({ fetchedAt: null, notices: [] })).toEqual([]);
    expect(parseOfficialNotices({ error: 'unconfigured' })).toBeNull();
    expect(parseOfficialNotices(null)).toBeNull();
  });

  it('el enlace es siempre a su ficha en Transporte Informa Biobío, armado con el id', () => {
    const [notice] = parseOfficialNotices({ notices: [{ ...PODA_NOTICE, url: 'https://otro.example/phishing' }] })!;
    expect(notice.url).toBe(`${OFFICIAL_NOTICE_PAGE}${PODA_NOTICE.id}/`);
    // Un id que no es el final de una dirección de la ficha no pasa.
    expect(parseOfficialNotices({ notices: [{ ...PODA_NOTICE, id: '../../otra-cosa' }] })).toEqual([]);
    expect(parseOfficialNotices({ notices: [{ ...PODA_NOTICE, id: 'x'.repeat(241) }] })).toEqual([]);
  });

  it('los de X: el enlace a su post, armado con la cuenta y el id; si corta una calle y si su fin es el estimado', () => {
    const [incendio, choque] = parseOfficialNotices(xNoticesFixture(Date.parse(INCENDIO_MONDAY)))!;
    expect(incendio).toMatchObject({
      id: 'x-2135011983346880786',
      source: 'x',
      url: 'https://x.com/TTIBiobio/status/2135011983346880786',
      kind: 'Emergencia',
      closes: true,
      blocks: true,
      estimatedEnd: true,
      placed: 'calles',
    });
    expect(choque).toMatchObject({ source: 'x', blocks: false, estimatedEnd: true });
    // La dirección nunca es la que llega; sin cuenta válida o con otro id, fuera.
    const [post] = parseOfficialNotices({ notices: [{ ...INCENDIO_X_NOTICE, url: 'https://otro.example/' }] })!;
    expect(post.url).toBe(`${X_POST_PAGE}TTIBiobio/status/2135011983346880786`);
    expect(parseOfficialNotices({ notices: [{ ...INCENDIO_X_NOTICE, author: 'evil.example/x' }] })).toEqual([]);
    expect(parseOfficialNotices({ notices: [{ ...INCENDIO_X_NOTICE, author: null }] })).toEqual([]);
    expect(parseOfficialNotices({ notices: [{ ...INCENDIO_X_NOTICE, id: 'x-123' }] })).toEqual([]);
    expect(parseOfficialNotices({ notices: [{ ...INCENDIO_X_NOTICE, id: 'incendio-en-chiguayante' }] })).toEqual([]);
    expect(parseOfficialNotices({ notices: [{ ...INCENDIO_X_NOTICE, source: 'otra' }] })).toEqual([]);
    // Uno de Transporte Informa del Worker de antes (sin las marcas): corta la calle si corta el tránsito, con su fin dicho.
    const { source: _s, author: _a, blocks: _b, estimatedEnd: _e, ...old } = PODA_NOTICE;
    expect(parseOfficialNotices({ notices: [old] })![0]).toMatchObject({ source: 'transporte-informa', blocks: true, estimatedEnd: false });
    expect(parseOfficialNotices({ notices: [{ ...old, closes: false }] })![0]).toMatchObject({ blocks: false });
  });

  it('deja fuera lo que no calza y no repite un aviso', () => {
    const list = parseOfficialNotices({
      notices: [
        PODA_NOTICE,
        PODA_NOTICE,
        { ...PODA_NOTICE, id: 'sin-titulo', title: '  ' },
        { ...PODA_NOTICE, id: 'sin-fecha', publishedAt: 'ayer' },
        { ...PODA_NOTICE, id: 'sin-corte', closes: 'sí' },
        // Las horas, las dos o ninguna, y en orden.
        { ...PODA_NOTICE, id: 'al-reves', from: PODA_NOTICE.to, to: PODA_NOTICE.from },
        { ...PODA_NOTICE, id: 'solo-desde', to: null },
        // Puntos fuera del mundo y una línea de un punto no se dibujan.
        { ...PODA_NOTICE, id: 'mal-ubicado', points: [[-36.79, -73.04], [200, 0], 'x'], lines: [[[-36.79, -73.04]]], placed: 'calles' },
        { ...PODA_NOTICE, id: 'sin-lugar', points: [], lines: [] },
      ],
    })!;
    expect(list.map((n) => n.id)).toEqual([PODA_NOTICE.id, 'al-reves', 'solo-desde', 'mal-ubicado', 'sin-lugar']);
    const byId = new Map(list.map((n) => [n.id, n]));
    expect(byId.get('al-reves')).toMatchObject({ from: null, to: null });
    expect(byId.get('solo-desde')).toMatchObject({ from: null, to: null });
    expect(byId.get('mal-ubicado')).toMatchObject({ points: [[-36.79, -73.04]], lines: [], placed: 'calles' });
    expect(byId.get('sin-lugar')).toMatchObject({ placed: null });
  });
});

describe('useOfficialNotices', () => {
  const answer = (body: unknown, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

  it('solo se piden si hay algo con qué cruzarlos', async () => {
    const fetch = answer(officialNoticesFixture());
    vi.stubGlobal('fetch', fetch);
    const { result, rerender } = renderHook(({ enabled }) => useOfficialNotices(enabled), { initialProps: { enabled: false } });
    expect(result.current).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await waitFor(() => expect(result.current.map((n) => n.id)).toEqual([PODA_NOTICE.id]));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]).toEqual(['/api/official-notices', expect.anything()]);
  });

  it('si falla, no hay avisos', async () => {
    const fetch = answer({ error: 'unconfigured' }, 503);
    vi.stubGlobal('fetch', fetch);
    const { result } = renderHook(() => useOfficialNotices());
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(result.current).toEqual([]);
  });
});
