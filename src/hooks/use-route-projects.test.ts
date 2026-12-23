// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { FUTURE_PROJECT_BY_ID } from '@/data/future-projects';
import { useProjectRoutes, useRouteProjects } from '@/hooks/use-route-projects';

const load = vi.hoisted(() => ({ calls: 0 }));

vi.mock('@/data/future-projects', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/data/future-projects')>();
  return {
    ...actual,
    loadFutureProjectGeometry: () => {
      load.calls += 1;
      return actual.loadFutureProjectGeometry();
    },
  };
});

beforeAll(async () => {
  await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
});

beforeEach(() => {
  load.calls = 0;
});

const route = (code: string) => routes.findRoute(code)!.route;

describe('useRouteProjects', () => {
  it('la ficha de la 30QE no pide la geometría de los proyectos', async () => {
    const { result } = renderHook(() => useRouteProjects(route('30QE')));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current).toEqual([]);
    expect(load.calls).toBe(0);
  });

  it('la de la L2 la pide y encuentra la extensión a Lota', async () => {
    const { result } = renderHook(() => useRouteProjects(route('L2')));
    await waitFor(() => expect(result.current.map((link) => link.projectId)).toEqual(['biotren-extension-coronel-lota']));
    expect(load.calls).toBeGreaterThan(0);
  });
});

describe('useProjectRoutes', () => {
  it('el corredor de la Ruta 160 trae sus líneas de hoy', async () => {
    const project = FUTURE_PROJECT_BY_ID.get('corredor-ruta-160')!;
    const { result } = renderHook(() => useProjectRoutes(project));
    await waitFor(() => expect(result.current.length).toBeGreaterThan(0));
    expect(result.current.map((link) => routes.ROUTES_BY_ID.get(link.routeId)!.code).slice(0, 2)).toEqual(['302', '304']);
  });
});
