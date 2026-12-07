// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepDocumentInPlace } from '@/lib/document-scroll';

let stop: () => void;
let scrolled: { x: number; y: number };

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<input id="a"><input id="b" type="search"><input id="r" type="range"><button id="btn">ok</button>';
  // jsdom no desplaza: la posición se simula como la deja Safari con el teclado.
  scrolled = { x: 0, y: 0 };
  vi.spyOn(window, 'scrollX', 'get').mockImplementation(() => scrolled.x);
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrolled.y);
  vi.spyOn(window, 'scrollTo').mockImplementation(((x: number, y: number) => {
    scrolled = { x, y };
  }) as typeof window.scrollTo);
  stop = keepDocumentInPlace(window);
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const el = (id: string) => document.getElementById(id) as HTMLElement;

describe('documento corrido al cerrar el teclado del iPhone', () => {
  it('al salir del campo vuelve a su lugar', () => {
    el('a').focus();
    scrolled = { x: 0, y: 180 };
    el('a').blur();
    vi.runAllTimers();
    expect(scrolled).toEqual({ x: 0, y: 0 });
  });

  it('de un campo a otro no lo mueve: el teclado sigue abierto', () => {
    el('a').focus();
    scrolled = { x: 0, y: 180 };
    el('b').focus();
    vi.runAllTimers();
    expect(scrolled.y).toBe(180);
  });

  it('del campo a un botón sí vuelve (el teclado se cierra)', () => {
    el('a').focus();
    scrolled = { x: 0, y: 120 };
    el('btn').focus();
    vi.runAllTimers();
    expect(scrolled.y).toBe(0);
  });

  it('un deslizador no abre el teclado: no cuenta como campo', () => {
    el('a').focus();
    scrolled = { x: 0, y: 90 };
    el('r').focus();
    vi.runAllTimers();
    expect(scrolled.y).toBe(0);
  });

  it('en su lugar no llama a scrollTo', () => {
    el('a').focus();
    el('a').blur();
    vi.runAllTimers();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('al quitarlo deja de mirar', () => {
    stop();
    el('a').focus();
    scrolled = { x: 0, y: 60 };
    el('a').blur();
    vi.runAllTimers();
    expect(scrolled.y).toBe(60);
    stop = () => {};
  });
});
