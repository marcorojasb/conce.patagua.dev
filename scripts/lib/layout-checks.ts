// Dos faltas de armado que se ven en cualquier pantalla y ningún otro chequeo
// nota: textos que se montan unos sobre otros, y algo más ancho que la pantalla
// que la hace correrse de lado. Las usan smoke:texts (todas las pantallas, con
// lo plegado abierto) y smoke:touch-ui (Safari y Firefox).

import type { Locator, Page } from 'playwright';

/**
 * Los renglones de `area` montados sobre otro: «30R» con «primera pasada del
 * día». También en lo que queda bajo el borde de una hoja o de una lista que se
 * desplaza. Con las filas de la lista (grid-rows-subgrid), un piso de más sin
 * su row-span-* cae encima de la insignia (23-12-2026).
 */
export function stackedTexts(area: Locator): Promise<string[]> {
  return area.first().evaluate((root: HTMLElement) => {
    const style = (el: Element) => getComputedStyle(el);
    /** Hasta `root`: el primer antecesor (o él mismo) que cumple. */
    const nearest = (el: Element | null, matches: (el: Element) => boolean) => {
      for (let n = el; n && n !== root; n = n.parentElement) if (matches(n)) return n;
      return null;
    };
    const lines: { text: string; box: DOMRect; parent: Element; layer: Element | null; scroller: Element | null }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const text = (node.textContent ?? '').trim();
      if (!parent || !text || parent.closest('.sr-only, svg, select, script, style, .leaflet-container, [aria-hidden="true"]')) continue;
      if (!parent.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const scroller = nearest(parent, (el) => /auto|scroll/.test(style(el).overflowY) && el.scrollHeight > el.clientHeight + 1);
      // Lo pegado arriba y las hojas pasan por encima del resto a propósito: solo se compara dentro de la misma capa.
      const layer = nearest(parent, (el) => ['sticky', 'absolute', 'fixed'].includes(style(el).position));
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) {
        if (box.width <= 1) continue;
        const cut = nearest(parent.parentElement, (el) => {
          if (el === scroller || el.contains(scroller) || style(el).overflowY === 'visible') return false;
          const { top, bottom } = el.getBoundingClientRect();
          return box.top + 4 > bottom || box.bottom - 4 < top;
        });
        if (!cut) lines.push({ text: text.slice(0, 24), box, parent, layer, scroller });
      }
    }
    lines.sort((a, b) => a.box.top - b.box.top);
    const over = new Set<string>();
    for (const [i, a] of lines.entries()) {
      for (let j = i + 1; j < lines.length && lines[j].box.top < a.box.bottom; j++) {
        const b = lines[j];
        if (a.layer !== b.layer || a.scroller !== b.scroller || a.parent === b.parent) continue;
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (across > 3 && down > 5) over.add(`«${a.text}» con «${b.text}»`);
      }
    }
    return [...over];
  });
}

/**
 * Lo que se desplaza hacia abajo y además se corre de lado, con lo que se sale:
 * la portada del wiki en el teléfono medía 563 px por una línea de enlaces que
 * no podía cortarse (23-12-2026). Una tabla ancha en su propia caja no cuenta.
 */
export function slidesSideways(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const down = (el: Element) => el === document.documentElement || (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1);
    return [document.documentElement, ...document.querySelectorAll('body *')]
      .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && down(el) && !el.closest('.leaflet-container'))
      .map((el) => {
        const right = el.getBoundingClientRect().left + el.clientWidth;
        const boxed = (child: Element) => {
          for (let n = child.parentElement; n && n !== el; n = n.parentElement) if (getComputedStyle(n).overflowX !== 'visible') return true;
          return false;
        };
        const wide = [...el.querySelectorAll('*')].filter((child) => child.getBoundingClientRect().right > right + 1 && !boxed(child)).at(-1);
        return `${el.scrollWidth} px en ${el.clientWidth} por «${(wide?.textContent ?? '').trim().slice(0, 40)}»`;
      });
  });
}
