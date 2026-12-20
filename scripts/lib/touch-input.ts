// Toques simulados dentro de la página, iguales en Chromium, WebKit y Firefox.
//
// El toque de Playwright no sirve para comparar motores: en Chromium manda la
// secuencia completa de Android, en WebKit de escritorio solo eventos de mouse
// (ni pointerdown) y Firefox no emula teléfonos. Aquí se arma a mano, con la
// secuencia y los tiempos de cada sistema:
//
// - iOS (WebKit): pointerdown/touchstart → pointerup/touchend → mouseover y
//   mousemove emulados → observación de contenido → mousedown/mouseup/click.
//   La observación es el modelo de ContentChangeObserver de WebKit: si el
//   mousemove hace aparecer contenido visible que responde a clics (un menú),
//   el toque se queda en "pasar por encima" y no hay clic; un tooltip sin
//   clics no lo frena (bugs.webkit.org 191712, 195478 y 199457). El navegador
//   tampoco manda mouseout al tocar otro lugar: el "puntero" queda donde se
//   tocó hasta el próximo toque.
// - Android (Chrome, Firefox): la misma secuencia sin la observación.
//
// Un toque que se mueve más de lo que tolera el sistema es un arrastre: sin
// eventos de mouse ni clic. Mantener el dedo (más de 500 ms) tampoco da clic.
//
// Los listeners de clic se registran desde el primer script de la página
// (addInitScript) para saber qué contenido "responde a clics".

/** Dos toques en el mismo lugar a menos de esto (ms) son un doble toque: el segundo clic va con su dblclick. */
export const DOUBLE_TAP_MS = 350;

/** Código para addInitScript: instala window.__touch. */
export const TOUCH_INPUT_SCRIPT = `(() => {
  const clickable = new WeakSet();
  const realAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if ((type === 'click' || type === 'mousedown' || type === 'mouseup') && this instanceof Element) clickable.add(this);
    return realAdd.call(this, type, listener, options);
  };
  // Para el navegador los punteros simulados no existen: capturarlos falla. Los
  // pointermove van igual al elemento donde empezó el toque, como capturados.
  const simulated = new Set();
  for (const name of ['setPointerCapture', 'releasePointerCapture']) {
    const real = Element.prototype[name];
    Element.prototype[name] = function (id) {
      if (simulated.has(id)) return;
      return real.call(this, id);
    };
  }
  const IOS_TAP_SLOP = 10;
  const LONG_PRESS_MS = 500;
  let hovered = null;
  let lastClick = null;
  let pointerId = 100;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function respondsToClick(el) {
    if (clickable.has(el) || el.matches('a[href], button, input, select, textarea, [onclick]')) return true;
    for (const d of el.querySelectorAll('*')) if (clickable.has(d) || d.matches('a[href], button, input, select, textarea, [onclick]')) return true;
    return false;
  }
  function visible(el) {
    if (!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0;
  }
  function touchEvent(type, target, x, y, id, ended) {
    if (typeof Touch !== 'function' || typeof TouchEvent !== 'function') return;
    let touch;
    try {
      touch = new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x + scrollX, pageY: y + scrollY, radiusX: 10, radiusY: 10, force: 1 });
    } catch { return; }
    const list = ended ? [] : [touch];
    target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: list, targetTouches: list, changedTouches: [touch] }));
  }
  function pointer(type, target, x, y, id, buttons) {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: true,
      clientX: x, clientY: y, screenX: x, screenY: y, button: type === 'pointermove' ? -1 : 0, buttons, width: 20, height: 20, pressure: buttons ? 0.5 : 0,
    }));
  }
  function mouse(type, target, x, y, extra) {
    const init = { bubbles: type !== 'mouseenter' && type !== 'mouseleave', cancelable: true, composed: true, clientX: x, clientY: y, screenX: x, screenY: y, view: window, button: 0, buttons: type === 'mousedown' ? 1 : 0, detail: type === 'click' || type === 'mousedown' || type === 'mouseup' ? 1 : 0, ...extra };
    target.dispatchEvent(new MouseEvent(type, init));
  }
  function moveMouse(target, x, y) {
    if (hovered !== target) {
      const prev = hovered;
      if (prev && prev.isConnected) mouse('mouseout', prev, x, y, { relatedTarget: target });
      hovered = target;
      mouse('mouseover', target, x, y, { relatedTarget: prev });
    }
    mouse('mousemove', target, x, y);
  }

  async function tap(x, y, opts = {}) {
    const os = opts.os ?? 'ios';
    const to = opts.to ?? [x, y];
    const holdMs = opts.holdMs ?? 60;
    const id = ++pointerId;
    simulated.add(id);
    const start = document.elementFromPoint(x, y);
    if (!start) return { clicked: false, reason: 'nothing at point' };
    pointer('pointerdown', start, x, y, id, 1);
    touchEvent('touchstart', start, x, y, id, false);
    const steps = Math.max(1, Math.round(Math.hypot(to[0] - x, to[1] - y) / 4));
    for (let i = 1; i <= steps && (to[0] !== x || to[1] !== y); i++) {
      await sleep(16);
      const px = x + ((to[0] - x) * i) / steps;
      const py = y + ((to[1] - y) * i) / steps;
      pointer('pointermove', start, px, py, id, 1);
      touchEvent('touchmove', start, px, py, id, false);
    }
    await sleep(holdMs);
    pointer('pointerup', start, to[0], to[1], id, 0);
    touchEvent('touchend', start, to[0], to[1], id, true);
    const moved = Math.abs(to[0] - x) + Math.abs(to[1] - y);
    if (moved > IOS_TAP_SLOP) return { clicked: false, reason: 'drag' };
    if (holdMs >= LONG_PRESS_MS) return { clicked: false, reason: 'long press' };
    await sleep(os === 'ios' ? 0 : 5);
    const [cx, cy] = to;
    const target = document.elementFromPoint(cx, cy) ?? start;
    const added = [];
    const observer = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n instanceof Element) added.push(n);
      for (const r of records) if (r.type === 'attributes' && r.target instanceof Element) added.push(r.target);
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    moveMouse(target, cx, cy);
    if (os === 'ios') {
      // Lo que cambia en el mousemove y en los cuadros que siguen (32 ms).
      for (const r of observer.takeRecords()) for (const n of r.addedNodes) if (n instanceof Element) added.push(n);
      await sleep(32);
      for (const r of observer.takeRecords()) for (const n of r.addedNodes) if (n instanceof Element) added.push(n);
      observer.disconnect();
      const menu = added.find((el) => visible(el) && respondsToClick(el) && !el.contains(target));
      if (menu) return { clicked: false, reason: 'hover menu: ' + (menu.className || menu.tagName) };
    } else {
      observer.disconnect();
    }
    const clickTarget = document.elementFromPoint(cx, cy) ?? target;
    mouse('mousedown', clickTarget, cx, cy);
    mouse('mouseup', clickTarget, cx, cy);
    mouse('click', clickTarget, cx, cy);
    // Doble toque (sin zoom de página, como el mapa con touch-action: none):
    // el segundo clic va con un dblclick.
    const now = performance.now();
    if (lastClick && now - lastClick.t < ${DOUBLE_TAP_MS} && Math.abs(lastClick.x - cx) + Math.abs(lastClick.y - cy) < 30) {
      mouse('dblclick', clickTarget, cx, cy, { detail: 2 });
      lastClick = null;
    } else {
      lastClick = { t: now, x: cx, y: cy };
    }
    return { clicked: true, reason: '' };
  }
  window.__touch = { tap, reset: () => { hovered = null; } };
})();`;

export interface TapOptions {
  os?: 'ios' | 'android';
  /** Donde termina el dedo (arrastre corto o largo). */
  to?: [number, number];
  /** Cuánto se mantiene el dedo antes de soltar. */
  holdMs?: number;
}

export interface TapResult {
  clicked: boolean;
  reason: string;
}
