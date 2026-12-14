// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CauseChip, DetourStrip, NoNoticeChip, TenthsMeter } from '@/components/detour-parts';

afterEach(cleanup);

/** Lo que oye un lector de pantalla, fila por fila. */
const spoken = () => [...document.querySelectorAll('[data-strip-row]')].map((row) => row.querySelector('.sr-only')?.textContent);
/** Lo que se ve, fila por fila. */
const shown = () => [...document.querySelectorAll('[data-strip-row]')].map((row) => row.querySelector('[aria-hidden]:not(.absolute)')?.textContent);

const STOPS = ['A', 'B', 'C', 'D', 'E', 'F'];

describe('el tramo dibujado de un desvío', () => {
  it('nombra hasta 3 paraderos saltados entre las puntas', () => {
    render(<DetourStrip from="Inicio" to="Fin" skipped={STOPS.slice(0, 3)} plural={false} />);
    expect(spoken()).toEqual(['Deja el recorrido después de Inicio', 'No pasa por A', 'No pasa por B', 'No pasa por C', 'Lo retoma en Fin']);
    expect([...document.querySelectorAll('[data-strip-row]')].map((r) => r.getAttribute('data-strip-row'))).toEqual(['end', 'skipped', 'skipped', 'skipped', 'end']);
  });

  it('con más, o si la lista va aparte, solo cuántos', () => {
    render(<DetourStrip from="Inicio" to="Fin" skipped={STOPS} plural />);
    expect(shown()).toEqual(['Inicio', '6 paraderos', 'Fin']);
    cleanup();
    render(<DetourStrip from="Inicio" to="Fin" skipped={['A']} countOnly plural partial />);
    expect(spoken()).toEqual(['Dejan el recorrido después de Inicio', 'Pasan menos micros por un paradero', 'Lo retoman en Fin']);
  });

  it('el paradero de la ficha va con su nombre aunque los demás vayan contados', () => {
    render(<DetourStrip from="Inicio" to="Fin" skipped={STOPS} here="C" plural />);
    expect(shown()).toEqual(['Inicio', '2 paraderos', 'C aquí', '3 paraderos', 'Fin']);
    expect(spoken()[2]).toBe('No pasan por C, aquí');
    cleanup();
    render(<DetourStrip from="Inicio" to="Fin" skipped={STOPS} here="A" plural />);
    expect(shown()).toEqual(['Inicio', 'A aquí', '5 paraderos', 'Fin']);
    cleanup();
    render(<DetourStrip from="Inicio" to="Fin" skipped={STOPS} here="F" plural />);
    expect(shown()).toEqual(['Inicio', '5 paraderos', 'F aquí', 'Fin']);
    cleanup();
    render(<DetourStrip from="Inicio" to="Fin" skipped={STOPS.slice(0, 2)} here="B" plural />);
    expect(shown()).toEqual(['Inicio', 'A', 'B aquí', 'Fin']);
  });

  it('sin una punta conocida, empieza o termina en los saltados; sin nada, no se dibuja', () => {
    render(<DetourStrip from={null} to="Fin" skipped={['A']} plural={false} />);
    expect(shown()).toEqual(['A', 'Fin']);
    cleanup();
    const { container } = render(<DetourStrip from={null} to={null} skipped={[]} plural={false} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('las etiquetas de un desvío', () => {
  it('juntan la etiqueta y sus datos con «·», sin cortar las horas', () => {
    render(<CauseChip tone="muted" icon={null} label="Lo de siempre" details={['días hábiles', { hours: '07:00–09:00' }, '']} data-x="1" />);
    const chip = document.querySelector('[data-x]')!;
    expect(chip.textContent).toBe('Lo de siempre · días hábiles · 07:00–09:00');
    expect(chip.querySelector('.whitespace-nowrap')?.textContent).toBe('07:00–09:00');
    // Un span: va también dentro de un <summary>.
    expect(chip.tagName).toBe('SPAN');
  });

  it('si no se sabe por qué, dice que puede no haber aviso oficial', () => {
    render(<NoNoticeChip data-gps-new />);
    expect(document.querySelector('[data-gps-new]')?.textContent).toBe('Puede no haber aviso oficial');
  });

  it('cuántas de cada 10 se desvían, en diez marcas que no se leen (la cifra va escrita al lado)', () => {
    render(<TenthsMeter leaving={8} />);
    const meter = document.querySelector('[data-tenths-meter]')!;
    expect(meter.getAttribute('aria-hidden')).toBe('true');
    expect(meter.children).toHaveLength(10);
    expect([...meter.children].filter((mark) => mark.classList.contains('bg-stale'))).toHaveLength(8);
    expect(meter.textContent).toBe('');
  });
});
