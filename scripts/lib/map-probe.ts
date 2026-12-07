// Sonda del mapa dentro de la página para los smokes de toques: encuentra
// elementos dibujados (marcadores, líneas, círculos, micros), un lugar vacío,
// y lee el globo, la ficha y la selección. Solo con el servidor de desarrollo
// (toma Leaflet del módulo de Vite).

import type { Page } from 'playwright';
import { DATA } from './ui-contract.ts';

/** Código para addInitScript: instala window.__probe (Leaflet y el mapa se toman en init()). */
export const MAP_PROBE_SCRIPT = `(() => {
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const KEEP_IN_VIEW = ${JSON.stringify(DATA.keepInView)};
  let L = null;
  let map = null;
  let vehicles = null;
  let moving = false;
  /** Dónde quedó dibujada una micro (sin drawnVehicle, versiones anteriores: su posición). */
  function drawnOf(id) {
    if (!vehicles) return null;
    if (typeof vehicles.drawnVehicle === 'function') return vehicles.drawnVehicle(id);
    const v = vehicles.vehicles.find((x) => x.id === id);
    return v ? { vehicle: v, lat: v.lat, lng: v.lng } : null;
  }

  async function init() {
    const entry = performance.getEntriesByType('resource').find((e) => /deps\\/leaflet\\.js/.test(e.name));
    if (!entry) return 'leaflet module not found';
    L = (await import(entry.name)).default;
    const orig = L.Map.prototype.fire;
    L.Map.prototype.fire = function (...a) { map = this; return orig.apply(this, a); };
    document.querySelector('.leaflet-container').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 2, clientY: 2 }));
    L.Map.prototype.fire = orig;
    if (!map) return 'map not found';
    map.eachLayer((l) => { if (Array.isArray(l.vehicles) && typeof l.hitTest === 'function') vehicles = l; });
    map.on('movestart', () => { moving = true; });
    map.on('moveend', () => { moving = false; });
    window.__map = map;
    // Quién cerró el globo: la pila de cada removeLayer del tooltip compartido.
    window.__hides = [];
    const remove = map.removeLayer;
    map.removeLayer = function (layer) {
      if (layer instanceof L.Tooltip && layer.options.className === 'map-tooltip-wrap' && this.hasLayer(layer)) {
        const stack = (new Error().stack || '').split('\\n').slice(1, 9).map((s) => s.trim().replace(/https?:\\/\\/[^/]+/g, '').replace(/\\?[^:)]*/g, '')).join(' < ');
        window.__hides.push({ t: Math.round(performance.now()), stack });
      }
      return remove.call(this, layer);
    };
    return '';
  }

  function rect() { return map.getContainer().getBoundingClientRect(); }
  function toClient(latlng) {
    const p = map.latLngToContainerPoint(latlng);
    const r = rect();
    return { x: r.left + p.x, y: r.top + p.y };
  }
  /**
   * Dónde dejar lo que se va a tocar (coordenadas del contenedor): al 35 % del
   * alto, o en el medio de lo que la ficha abierta deja libre (abajo en el
   * teléfono, a un lado en la tablet).
   */
  function aimPoint() {
    const r = rect();
    const surface = document.querySelector('[data-surface]');
    const s = surface ? surface.getBoundingClientRect() : null;
    if (!s || s.width < 1 || s.height < 1) return { x: r.width / 2, y: r.height * 0.35 };
    const free = [
      [r.left, r.top, Math.min(r.right, s.left), r.bottom],
      [Math.max(r.left, s.right), r.top, r.right, r.bottom],
      [r.left, r.top, r.right, Math.min(r.bottom, s.top)],
      [r.left, Math.max(r.top, s.bottom), r.right, r.bottom],
    ].filter(([x0, y0, x1, y1]) => x1 - x0 > 80 && y1 - y0 > 80);
    if (!free.length) return { x: r.width / 2, y: r.height * 0.35 };
    free.sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
    const [x0, y0, x1, y1] = free[0];
    // Bajo la cabecera y los controles de arriba.
    return { x: (x0 + x1) / 2 - r.left, y: y0 + (y1 - y0) * 0.45 - r.top };
  }
  /**
   * Espera a que el mapa se quede quieto: sin moverse ni hacer zoom y sin una
   * corrida pendiente de keep-in-view.ts (DATA.keepInView), que lo corre
   * después de un toque con la ficha abierta, a veces más de un segundo
   * después. Apuntar antes es apuntar a un lugar que se va a correr: el toque
   * caía en otra cosa (un paradero bajo la micro). Devuelve '' o, si no se
   * aquieta en maxMs, qué lo seguía moviendo.
   */
  async function quiet(maxMs = 8000) {
    const t0 = performance.now();
    for (;;) {
      const kept = document.querySelector(KEEP_IN_VIEW);
      const why = kept ? 'keep-in-view (' + kept.dataset.keepInView + ')' : moving ? 'el mapa se mueve' : map._animatingZoom ? 'zoom animado' : '';
      if (!why) return '';
      if (performance.now() - t0 > maxMs) return why;
      await settle(50);
    }
  }
  async function centerOn(latlng, zoom) {
    await quiet();
    map.stop();
    if (map._animatingZoom) await new Promise((r) => map.once('zoomend', r));
    map.setView(latlng, zoom, { animate: false });
    const size = map.getSize();
    const aim = aimPoint();
    map.panBy([Math.round(size.x / 2 - aim.x), Math.round(size.y / 2 - aim.y)], { animate: false });
    await settle(900);
  }
  function onMapAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return !!el && !!el.closest('.leaflet-container') && !el.closest('.leaflet-control-container') && !el.closest('[data-surface]');
  }
  const listens = (l) => l.listens && (l.listens('click', true) || l.listens('mouseover', true));
  function pointOf(l) {
    if (l.getLatLng) return l.getLatLng();
    const lls = l.getLatLngs().flat(3);
    return lls[Math.floor(lls.length / 2)];
  }
  function drawnPoint(l) {
    if (l instanceof L.Marker && l._icon) {
      const r = l._icon.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    if (l instanceof L.Polyline && l._parts && l._parts.length) {
      // El medio de tramo más cerca de donde centerOn deja las cosas, lejos de
      // los controles de los bordes.
      const a = aimPoint();
      const aim = map.containerPointToLayerPoint([a.x, a.y]);
      // Lejos de paradas y paraderos dibujados encima (tocarlos es tocar otra cosa).
      const dots = [];
      map.eachLayer((o) => { if (o instanceof L.CircleMarker && o._point && o !== l) dots.push(o._point); });
      const clear = (m) => dots.every((d) => d.distanceTo(m) > 16);
      let best = null;
      for (const part of l._parts) {
        for (let i = 0; i + 1 < part.length; i++) {
          const m = L.point((part[i].x + part[i + 1].x) / 2, (part[i].y + part[i + 1].y) / 2);
          if (!clear(m)) continue;
          if (!best || m.distanceTo(aim) < best.distanceTo(aim)) best = m;
        }
      }
      if (best) {
        const p = map.layerPointToContainerPoint(best);
        const r = rect();
        return { x: r.left + p.x, y: r.top + p.y };
      }
    }
    return toClient(pointOf(l));
  }
  function matches(l, spec) {
    if (l.options && l.options.interactive === false) return false;
    if (!listens(l)) return false;
    if (spec.pick === 'marker') {
      if (!(l instanceof L.Marker) || !l._icon) return false;
      return !spec.iconClass || l._icon.classList.contains(spec.iconClass);
    }
    if (spec.pick === 'circle') {
      if (!(l instanceof L.CircleMarker)) return false;
      return !spec.colors || spec.colors.includes(String(l.options.color).toLowerCase()) || spec.colors.includes(String(l.options.fillColor).toLowerCase());
    }
    if (spec.pick === 'line') {
      if (!(l instanceof L.Polyline) || l instanceof L.Polygon) return false;
      const color = String(l.options.color).toLowerCase();
      if (spec.colors && !spec.colors.includes(color)) return false;
      if (spec.notColors && spec.notColors.includes(color)) return false;
      if (spec.dashed !== undefined && !!l.options.dashArray !== spec.dashed) return false;
      return true;
    }
    return false;
  }

  /** Un elemento del tipo pedido cerca del centro, centrado y con su punto en pantalla. */
  async function findTarget(spec) {
    if (spec.pick === 'point') {
      await centerOn(spec.at, spec.zoom);
      return { ...toClient(spec.at), lat: spec.at[0], lng: spec.at[1], what: 'punto fijo' };
    }
    if (spec.pick === 'vehicle') {
      if (!vehicles) return null;
      // Con awayFrom, lejos de ese punto: su globo (sobre la micro) no debe tapar lo que se toca después.
      const away = spec.awayFrom ? map.project(spec.awayFrom, spec.zoom) : null;
      const list = vehicles.vehicles.filter((v) => {
        if (spec.routeId && v.routeId !== spec.routeId) return false;
        if (!away) return true;
        const d = map.project([v.lat, v.lng], spec.zoom).subtract(away);
        return Math.abs(d.y) > 90 || Math.abs(d.x) > 170;
      });
      const center = map.getCenter();
      list.sort((a, b) => center.distanceTo([a.lat, a.lng]) - center.distanceTo([b.lat, b.lng]));
      for (const v of list.slice(0, 8)) {
        await centerOn([v.lat, v.lng], spec.zoom);
        const d = drawnOf(v.id);
        if (!d) continue;
        const p = toClient([d.lat, d.lng]);
        if (!onMapAt(p.x, p.y)) continue;
        return { ...p, lat: d.lat, lng: d.lng, vehicleId: v.id, what: 'micro ' + v.code + ' ' + (v.tooltip.destination ?? '') };
      }
      return null;
    }
    // Los paraderos GTFS aparecen desde el zoom 14: se buscan con el zoom pedido.
    if (map.getZoom() !== spec.zoom) { map.setZoom(spec.zoom, { animate: false }); await settle(700); }
    const candidates = [];
    map.eachLayer((l) => { if (matches(l, spec)) candidates.push(l); });
    const center = spec.near ? L.latLng(spec.near) : map.getCenter();
    candidates.sort((a, b) => center.distanceTo(pointOf(a)) - center.distanceTo(pointOf(b)));
    for (const l of candidates.slice(0, 30)) {
      await centerOn(pointOf(l), spec.zoom);
      if (!map.hasLayer(l)) continue;
      const p = drawnPoint(l);
      if (!onMapAt(p.x, p.y)) continue;
      const ll = map.containerPointToLatLng([p.x - rect().left, p.y - rect().top]);
      return { ...p, lat: ll.lat, lng: ll.lng, what: (spec.pick) + ' ' + ll.lat.toFixed(5) + ',' + ll.lng.toFixed(5) };
    }
    return null;
  }

  /** Dónde está ahora la micro (avanza): punto en pantalla, o null si ya no se dibuja. */
  function vehiclePoint(id) {
    const d = drawnOf(id);
    return d ? toClient([d.lat, d.lng]) : null;
  }
  function pointFor(lat, lng) { return toClient([lat, lng]); }

  /** Hay un parque dibujado en ese punto (su canvas no recibe eventos: se mira el píxel). */
  function parkAt(x, y) {
    const c = document.querySelector('canvas.greenspace-canvas');
    if (!c) return false;
    const r = c.getBoundingClientRect();
    if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return false;
    const px = Math.floor(((x - r.left) * c.width) / r.width);
    const py = Math.floor(((y - r.top) * c.height) / r.height);
    try {
      return c.getContext('2d').getImageData(px, py, 1, 1).data[3] > 0;
    } catch {
      return false;
    }
  }

  /** Un punto del mapa sin nada tocable cerca (ni marcador, ni capa del canvas, ni micro, ni parque), en la mitad de arriba. */
  function emptyPoint() {
    const r = rect();
    const top = r.top + 70, bottom = r.top + r.height * 0.45;
    for (let y = top; y < bottom; y += 23) {
      for (let x = r.left + 40; x < r.right - 70; x += 23) {
        const el = document.elementFromPoint(x, y);
        if (!el || !el.closest('.leaflet-container') || el.closest('.leaflet-marker-pane, .leaflet-control-container, .leaflet-tooltip-pane, [data-surface]')) continue;
        const lp = map.containerPointToLayerPoint([x - r.left, y - r.top]);
        let near = false;
        map.eachLayer((l) => {
          if (near || !l._containsPoint || (l.options && l.options.interactive === false) || !listens(l)) return;
          // 30 px alrededor, más que la tolerancia del dedo.
          for (const dx of [-30, 0, 30]) for (const dy of [-30, 0, 30]) if (!near && l._containsPoint(lp.add([dx, dy]))) near = true;
        });
        if (near) continue;
        if (vehicles && vehicles.hitTest(L.point(x - r.left, y - r.top), true)) continue;
        let marker = false;
        for (const dx of [-30, 0, 30]) for (const dy of [-30, 0, 30]) {
          const e2 = document.elementFromPoint(x + dx, y + dy);
          if (e2 && e2.closest('.leaflet-marker-pane')) marker = true;
        }
        if (marker) continue;
        let park = false;
        for (const dx of [-30, 0, 30]) for (const dy of [-30, 0, 30]) if (!park && parkAt(x + dx, y + dy)) park = true;
        if (park) continue;
        return { x, y };
      }
    }
    return null;
  }

  /** Un punto de la página fuera del mapa (cabecera o panel), donde se va el mouse al salir. */
  function outsidePoint() {
    const r = rect();
    const tries = [[r.left + r.width / 2, r.top - 8], [r.left - 8, r.top + r.height / 2], [r.right + 8, r.top + r.height / 2], [r.left + r.width / 2, r.bottom + 8]];
    for (const [x, y] of tries) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const el = document.elementFromPoint(x, y);
      if (el && !el.closest('.leaflet-container')) return { x, y };
    }
    return null;
  }

  /** Qué hay arriba en ese punto: 'mapa', 'globo', 'ficha' u otra cosa. */
  function topAt(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return 'fuera de la pantalla';
    if (el.closest('.leaflet-tooltip-pane')) return 'globo';
    if (el.closest('[data-surface]')) return 'ficha';
    if (el.closest('.leaflet-container')) return 'mapa';
    return el.tagName.toLowerCase();
  }

  function globe() {
    const el = document.querySelector('.leaflet-tooltip.map-tooltip-wrap');
    if (!el || !el.isConnected) return { visible: false };
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const visible = s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.5 && r.width > 0;
    // Por filas (map-tooltip.ts): la principal y, de corrido, la del medio y la última.
    const read = (n) => (n?.textContent ?? '').replace(/\\s+/g, ' ').trim();
    const primary = read(el.querySelector('.map-tooltip-primary'));
    const secondary = [...el.querySelectorAll('.map-tooltip-middle, .map-tooltip-secondary')].map(read).filter(Boolean).join(' · ');
    const source = el.querySelector('.map-tooltip')?.dataset.source ?? '';
    return { visible, primary, secondary, source, tappable: el.classList.contains('is-tappable'), x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function sheet() {
    const el = document.querySelector('[data-surface]');
    if (!el) return null;
    return { title: el.getAttribute('data-surface'), snap: el.getAttribute('data-snap') };
  }
  function selection() {
    const p = new URLSearchParams(location.search);
    const out = {};
    for (const k of ['route', 'dir', 'stop', 'paradero', 'terminal', 'poi', 'corredor', 'proyecto', 'rural', 'panel']) if (p.get(k) !== null) out[k] = p.get(k);
    return out;
  }
  function center() { const c = map.getCenter(); return { lat: c.lat, lng: c.lng, zoom: map.getZoom() }; }

  function hides(since) { return (window.__hides || []).filter((h) => h.t >= since); }
  function now() { return Math.round(performance.now()); }
  /** Deja lat,lng en la fracción (fx, fy) del contenedor, sin animación. */
  async function placeAt(lat, lng, zoom, fx, fy) {
    await quiet();
    map.stop();
    if (map._animatingZoom) await new Promise((r) => map.once('zoomend', r));
    const size = map.getSize();
    const p = map.project([lat, lng], zoom).subtract([size.x * (fx - 0.5), size.y * (fy - 0.5)]);
    map.setView(map.unproject(p, zoom), zoom, { animate: false });
    await settle(700);
  }
  /** Qué tapa un punto de la pantalla (null: el mapa, a la vista). */
  function hiddenBy(el) {
    if (!el) return 'fuera de la pantalla';
    if (el.closest('.leaflet-tooltip-pane')) return null;
    if (el.closest('[data-surface]')) return 'la ficha';
    if (el.closest('[data-map-overlay]')) return 'la columna de arriba';
    if (el.closest('[data-map-rail], .leaflet-control-container')) return 'los botones del mapa';
    if (!el.closest('.leaflet-container')) return el.tagName.toLowerCase();
    return null;
  }
  /** El globo (sus esquinas y su centro) y la micro: qué los tapa, si algo. */
  function inView(vehicleId) {
    const out = { globeVisible: false, globe: null, vehicle: null };
    const el = document.querySelector('.leaflet-tooltip.map-tooltip-wrap');
    if (globe().visible && el) {
      out.globeVisible = true;
      const r = el.getBoundingClientRect();
      const points = [[r.left + 8, r.top + 8], [r.right - 8, r.top + 8], [r.left + 8, r.bottom - 8], [r.right - 8, r.bottom - 8], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
      for (const [x, y] of points) {
        const at = document.elementFromPoint(x, y);
        if (at && at.closest('.leaflet-tooltip-pane')) continue;
        out.globe = hiddenBy(at) ?? 'otra capa del mapa';
        break;
      }
    }
    const p = vehiclePoint(vehicleId);
    out.vehicle = p ? hiddenBy(document.elementFromPoint(p.x, p.y)) : 'no se dibuja';
    return out;
  }

  window.__probe = { hides, now, init, quiet, findTarget, vehiclePoint, pointFor, emptyPoint, outsidePoint, topAt, globe, sheet, selection, center, placeAt, inView, centerOn: (lat, lng, zoom) => centerOn([lat, lng], zoom) };
})();`;

export interface TargetSpec {
  pick: 'marker' | 'circle' | 'line' | 'vehicle' | 'point';
  zoom: number;
  iconClass?: string;
  colors?: string[];
  notColors?: string[];
  dashed?: boolean;
  routeId?: string;
  at?: [number, number];
  near?: [number, number];
  /** Micros: una lejos de este punto (su globo no lo tapa). */
  awayFrom?: [number, number];
}

export interface Target {
  x: number;
  y: number;
  lat: number;
  lng: number;
  what: string;
  vehicleId?: string;
}

export interface Globe {
  visible: boolean;
  primary?: string;
  /** La fila del medio y la última, de corrido («GPS hace 20 s · Patente …»). */
  secondary?: string;
  /** Quién lo abrió: 'vehicle' (una micro) o 'feature' (todo lo demás). */
  source?: string;
  tappable?: boolean;
  x?: number;
  y?: number;
}

export interface Sheet {
  title: string;
  snap: string;
}

export type Selection = Partial<Record<'route' | 'dir' | 'stop' | 'paradero' | 'terminal' | 'poi' | 'corredor' | 'proyecto' | 'rural' | 'panel', string>>;

/** Qué tapa el globo y la micro (null: a la vista). */
export interface InView {
  globeVisible: boolean;
  globe: string | null;
  vehicle: string | null;
}

type Probe = {
  hides(since: number): { t: number; stack: string }[];
  now(): number;
  init(): Promise<string>;
  /** '' cuando el mapa quedó quieto; si no se aquietó en maxMs, qué lo movía. */
  quiet(maxMs?: number): Promise<string>;
  findTarget(spec: TargetSpec): Promise<Target | null>;
  vehiclePoint(id: string): { x: number; y: number } | null;
  pointFor(lat: number, lng: number): { x: number; y: number };
  emptyPoint(): { x: number; y: number } | null;
  outsidePoint(): { x: number; y: number } | null;
  topAt(x: number, y: number): string;
  globe(): Globe;
  sheet(): Sheet | null;
  selection(): Selection;
  center(): { lat: number; lng: number; zoom: number };
  centerOn(lat: number, lng: number, zoom: number): Promise<void>;
  placeAt(lat: number, lng: number, zoom: number, fx: number, fy: number): Promise<void>;
  inView(vehicleId: string): InView;
};

/** Llama una función de la sonda (MAP_PROBE_SCRIPT) dentro de la página. */
export const probe = <K extends keyof Probe>(page: Page, name: K, ...a: Parameters<Probe[K]>) =>
  page.evaluate(
    ([n, rest]) => {
      const p = (window as never as { __probe: Record<string, (...x: unknown[]) => unknown> }).__probe;
      return p[n as string](...(rest as unknown[]));
    },
    [name, a] as const,
  ) as Promise<Awaited<ReturnType<Probe[K]>>>;
