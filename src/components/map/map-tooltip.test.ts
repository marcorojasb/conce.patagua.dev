// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import L from 'leaflet';
import { bindMapTooltip, hideMapTooltip, initMapTooltip, moveMapTooltip, showMapTooltip } from '@/components/map/map-tooltip';
import type { MapTooltipContent } from '@/components/map/tooltip-content';
import { hitCanvas } from '@/components/map/canvas-hit';

let cleanup: Array<() => void> = [];
afterEach(() => {
  for (const run of cleanup) run();
  cleanup = [];
  vi.useRealTimers();
});

function setup() {
  const container = document.createElement('div');
  document.body.append(container);
  const map = L.map(container).setView([-36.82, -73.05], 13);
  const layer = L.marker([-36.82, -73.05]).addTo(map);
  bindMapTooltip(layer, map, () => ({ primary: 'Paradero Plaza', secondary: 'Paradero · ver llegadas' }));
  cleanup.push(() => {
    map.remove();
    container.remove();
  });
  const pointer = (type: 'pointerdown' | 'pointermove', pointerType: 'touch' | 'mouse') => {
    const e = new Event(type, { bubbles: true });
    Object.defineProperty(e, 'pointerType', { value: pointerType });
    container.dispatchEvent(e);
  };
  const at = { latlng: L.latLng(-36.82, -73.05) };
  return {
    map,
    layer,
    pointer,
    /** Lo que el navegador emula en un toque: pointerdown, mouseover (si no estaba encima), clic. */
    tap(hovered: boolean) {
      pointer('pointerdown', 'touch');
      if (!hovered) layer.fire('mouseover', at);
      map.fire('preclick', at);
      layer.fire('click', at);
    },
    globe: () => container.querySelector('.map-tooltip-wrap')?.textContent ?? null,
  };
}

describe('globo compartido con el dedo', () => {
  it('el mouseout que emula Chrome en Android justo después del clic no lo cierra', () => {
    const { layer, tap, globe } = setup();
    tap(false);
    layer.fire('mouseout');
    expect(globe()).toContain('Paradero Plaza');
  });

  it('un segundo toque sobre lo mismo (sin mouseover nuevo) lo deja abierto', () => {
    const { tap, globe } = setup();
    tap(false);
    tap(true);
    expect(globe()).toContain('Paradero Plaza');
  });

  it('tocar otro lugar del mapa lo cierra', () => {
    const { map, pointer, tap, globe } = setup();
    tap(false);
    pointer('pointerdown', 'touch');
    map.fire('preclick', { latlng: L.latLng(-36.83, -73.06) });
    expect(globe()).toBeNull();
  });

  it('un toque mientras el zoom se anima no lo cierra; ya quieto, sí', () => {
    const { map, pointer, tap, globe } = setup();
    tap(false);
    const elsewhere = { latlng: L.latLng(-36.83, -73.06) };
    map.fire('zoomanim', { center: map.getCenter(), zoom: 14, noUpdate: false });
    pointer('pointerdown', 'touch');
    map.fire('preclick', elsewhere);
    expect(globe()).toContain('Paradero Plaza');
    map.fire('zoomend');
    pointer('pointerdown', 'touch');
    map.fire('preclick', elsewhere);
    expect(globe()).toBeNull();
  });

  it('se puede tocar, y repite el clic de lo señalado', () => {
    const { map, layer, tap } = setup();
    const clicks = vi.fn();
    layer.on('click', clicks);
    tap(false);
    const el = map.getContainer().querySelector('.map-tooltip-wrap')!;
    expect(el.classList.contains('is-tappable')).toBe(true);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicks).toHaveBeenCalledTimes(2);
  });
});

describe('globo compartido con el dedo, sin nada que hacer', () => {
  it('se puede tocar igual: el toque no lo atraviesa hacia el mapa', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const map = L.map(container).setView([-36.82, -73.05], 13);
    cleanup.push(() => {
      map.remove();
      container.remove();
    });
    initMapTooltip(map);
    const down = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(down, 'pointerType', { value: 'touch' });
    container.dispatchEvent(down);
    showMapTooltip(map, [-36.82, -73.05], { primary: 'Parque Ecuador', secondary: 'Parque · 9,1 ha' });
    const preclicks = vi.fn();
    map.on('preclick', preclicks);
    const el = container.querySelector('.map-tooltip-wrap')!;
    expect(el.classList.contains('is-tappable')).toBe(true);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(preclicks).not.toHaveBeenCalled();
    expect(container.querySelector('.map-tooltip-wrap')?.textContent).toContain('Parque Ecuador');
  });
});

describe('globo de una micro que cambia con un dedo apoyado encima', () => {
  function micro() {
    const container = document.createElement('div');
    document.body.append(container);
    const map = L.map(container).setView([-36.82, -73.05], 13);
    cleanup.push(() => {
      map.remove();
      container.remove();
    });
    initMapTooltip(map);
    const content = (age: number): MapTooltipContent => ({ primary: '201 a Concepción', middle: { text: `GPS hace ${age} s` } });
    showMapTooltip(map, [-36.82, -73.05], content(40), 'vehicle', { key: 'bus-1' });
    const touch = (type: 'touchstart' | 'touchend', target: EventTarget) => {
      const e = new Event(type, { bubbles: true });
      Object.defineProperty(e, 'touches', { value: type === 'touchstart' ? [{}] : [] });
      target.dispatchEvent(e);
    };
    const globe = () => container.querySelector('.map-tooltip')!;
    return { map, container, content, touch, globe };
  }

  // Los touchmove van al nodo donde empezó el toque: fuera del documento no
  // llegan al mapa y el arrastre que empezó sobre el globo se cortaba.
  it('no rehace sus nodos hasta que el dedo se levanta', () => {
    const { map, content, touch, globe } = micro();
    const touched = globe().querySelector('.map-tooltip-middle-text')!;
    touch('touchstart', touched);
    moveMapTooltip(map, 'bus-1', [-36.821, -73.05], content(41));
    expect(touched.isConnected).toBe(true);
    expect(globe().textContent).toContain('GPS hace 40 s');
    touch('touchend', touched);
    expect(globe().textContent).toContain('GPS hace 41 s');
  });

  it('un toque fuera del globo no lo detiene, y cerrarlo con el dedo encima no lo deja trabado', () => {
    const { map, container, content, touch, globe } = micro();
    touch('touchstart', container);
    moveMapTooltip(map, 'bus-1', [-36.821, -73.05], content(41));
    expect(globe().textContent).toContain('GPS hace 41 s');
    touch('touchstart', globe().firstElementChild!);
    hideMapTooltip(map);
    showMapTooltip(map, [-36.82, -73.05], content(42), 'vehicle', { key: 'bus-1' });
    expect(globe().textContent).toContain('GPS hace 42 s');
  });
});

describe('globo de una micro pedida desde la ficha del paradero', () => {
  function fromSheet() {
    const container = document.createElement('div');
    document.body.append(container);
    const map = L.map(container).setView([-36.82, -73.05], 13);
    cleanup.push(() => {
      map.remove();
      container.remove();
    });
    initMapTooltip(map);
    const pointer = () => {
      const e = new Event('pointerdown', { bubbles: true });
      Object.defineProperty(e, 'pointerType', { value: 'touch' });
      container.dispatchEvent(e);
    };
    const globe = () => container.querySelector('.map-tooltip-wrap')?.textContent ?? null;
    return { map, pointer, globe };
  }
  const bus = (code: string): MapTooltipContent => ({ primary: `${code} a Lomas-Mall`, middle: { text: 'GPS hace 10 s' } });

  // El toque fue en la ficha, no en el mapa: sin `touch` el globo seguiría las
  // reglas del mouse y el clic de ese toque no lo dejaría abierto.
  it('con el dedo queda abierto hasta tocar otro lugar del mapa, y avisa al cerrarse', () => {
    const { map, pointer, globe } = fromSheet();
    const closed = vi.fn();
    showMapTooltip(map, [-36.82, -73.05], bus('44A'), 'vehicle', { key: '44A:I#RTZZ74', touch: true, onClose: closed });
    expect(document.querySelector('.map-tooltip-wrap')!.classList.contains('is-tappable')).toBe(true);
    // Volver a abrir el globo de la misma micro (tocándola en el mapa) no lo cuenta como cierre.
    showMapTooltip(map, [-36.82, -73.05], bus('44A'), 'vehicle', { key: '44A:I#RTZZ74' });
    expect(closed).not.toHaveBeenCalled();
    pointer();
    map.fire('preclick', { latlng: L.latLng(-36.83, -73.06) });
    expect(globe()).toBeNull();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('pasar a otra micro también cierra el de la pedida', () => {
    const { map, globe } = fromSheet();
    const closed = vi.fn();
    showMapTooltip(map, [-36.82, -73.05], bus('44A'), 'vehicle', { key: '44A:I#RTZZ74', touch: false, onClose: closed });
    showMapTooltip(map, [-36.82, -73.05], bus('401'), 'vehicle', { key: '401:R#ABCD12' });
    expect(closed).toHaveBeenCalledTimes(1);
    expect(globe()).toContain('401');
    hideMapTooltip(map);
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe('globo compartido con el mouse', () => {
  it('se abre al pasar y se cierra al salir', () => {
    const { layer, globe } = setup();
    layer.fire('mouseover', { latlng: L.latLng(-36.82, -73.05) });
    expect(globe()).toContain('Paradero Plaza');
    expect(document.querySelector('.map-tooltip-wrap')!.classList.contains('is-tappable')).toBe(false);
    layer.fire('mouseout');
    expect(globe()).toBeNull();
  });

  it('un mouse que se mueve después de un toque vuelve a cerrar al salir', () => {
    const { layer, pointer, tap, globe } = setup();
    tap(false);
    pointer('pointermove', 'mouse');
    layer.fire('mouseout');
    expect(globe()).toBeNull();
  });
});

describe('canvas compartido: hover de Leaflet cada 32 ms', () => {
  interface HoverInternals {
    _handleMouseHover(e: MouseEvent, p: L.Point): void;
    _handleMouseOut(e: MouseEvent): void;
  }
  function fakeRenderer() {
    const proto = Object.getPrototypeOf(hitCanvas({})) as HoverInternals;
    const moves: MouseEvent[] = [];
    const self = Object.assign(Object.create(proto) as HoverInternals, {
      _map: {},
      _drawFirst: null,
      _hoveredLayer: null,
      _mouseHoverThrottled: false,
      _container: document.createElement('canvas'),
      _fireEvent: () => {},
      _onMouseMove: (e: MouseEvent) => moves.push(e),
    });
    return { self, moves };
  }

  it('el último movimiento descartado se atiende al terminar la espera', () => {
    vi.useFakeTimers();
    const { self, moves } = fakeRenderer();
    const first = new MouseEvent('mousemove', { clientX: 1 });
    const last = new MouseEvent('mousemove', { clientX: 9 });
    self._handleMouseHover(first, L.point(1, 0));
    self._handleMouseHover(new MouseEvent('mousemove', { clientX: 5 }), L.point(5, 0));
    self._handleMouseHover(last, L.point(9, 0));
    expect(moves).toEqual([]);
    vi.advanceTimersByTime(32);
    expect(moves).toEqual([last]);
  });

  it('si el puntero salió del canvas, no se atiende nada pendiente', () => {
    vi.useFakeTimers();
    const { self, moves } = fakeRenderer();
    self._handleMouseHover(new MouseEvent('mousemove'), L.point(1, 0));
    self._handleMouseHover(new MouseEvent('mousemove'), L.point(2, 0));
    self._handleMouseOut(new MouseEvent('mouseout'));
    vi.advanceTimersByTime(32);
    expect(moves).toEqual([]);
  });
});

describe('contenido del globo, por filas', () => {
  function show(content: MapTooltipContent) {
    const container = document.createElement('div');
    document.body.append(container);
    const map = L.map(container).setView([-36.82, -73.05], 13);
    cleanup.push(() => {
      map.remove();
      container.remove();
    });
    showMapTooltip(map, [-36.82, -73.05], content);
    return container.querySelector<HTMLElement>('.map-tooltip')!;
  }
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? null;

  it('micro: insignia y «a destino» arriba, el estado con su pictograma y los detalles al final', () => {
    const el = show({
      mark: { kind: 'route', code: '201', color: '#0f766e' },
      primary: 'Concepción',
      to: true,
      universalAccess: true,
      middle: { text: 'GPS hace 50 s', tone: 'live', note: 'estimada ~1,1 km más adelante' },
      secondary: 'Patente TLWX98',
    });
    const rows = [...el.children];
    expect(rows.map((r) => r.className)).toEqual(['map-tooltip-primary', 'map-tooltip-middle', 'map-tooltip-secondary']);
    // Se lee de corrido, con espacios, aunque la fila flexible no los dibuje.
    expect(text(rows[0])).toBe('201 a Concepción');
    expect(rows[0].querySelector('.map-tooltip-badge')?.textContent).toBe('201');
    expect(rows[0].querySelector('.to-word')?.textContent).toBe('a');
    expect(rows[0].querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Acceso universal');
    expect((rows[1] as HTMLElement).dataset.tone).toBe('live');
    expect(text(rows[1])).toBe('GPS hace 50 s · estimada ~1,1 km más adelante');
    expect(text(rows[2])).toBe('Patente TLWX98');
  });

  it('paradero: las insignias de sus líneas en una fila y «+N» pasadas seis', () => {
    const lines = ['10A', '11Q', '30Q', '62H', '70F', '72K', '80B', '90X'].map((code) => ({ code, color: '#0f766e' }));
    const el = show({ mark: { kind: 'pictogram', id: 'paradero' }, primary: 'Av. Collao esq Chiloé', lines, secondary: 'Paradero · ver llegadas' });
    const rows = [...el.children];
    expect(rows.map((r) => r.className)).toEqual(['map-tooltip-primary', 'map-tooltip-lines', 'map-tooltip-secondary']);
    expect(rows[1].querySelectorAll('.map-tooltip-badge')).toHaveLength(6);
    expect(text(rows[1])).toBe('10A 11Q 30Q 62H 70F 72K +2');
  });

  it('los nombres van como texto, nunca como HTML', () => {
    const el = show({ primary: '<img src=x onerror=alert(1)>', secondary: '<b>Paradero</b>' });
    expect(el.querySelector('img, b')).toBeNull();
    expect(text(el.querySelector('.map-tooltip-primary'))).toBe('<img src=x onerror=alert(1)>');
  });

  it('sin fila del medio ni secundaria, solo la principal', () => {
    const el = show({ mark: { kind: 'pictogram', id: 'paradero' }, primary: 'Av. Los Carrera esq Av. Paicavi' });
    expect(el.children).toHaveLength(1);
    expect(el.querySelector('svg.map-tooltip-pictogram')).not.toBeNull();
    expect(text(el)).toBe('Av. Los Carrera esq Av. Paicavi');
  });
});
