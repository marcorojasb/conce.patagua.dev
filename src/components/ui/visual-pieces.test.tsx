// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { barWidths, CompareBars } from './compare-bars';
import { FigureRow } from './figure-row';
import { ScheduleGrid } from './schedule-grid';
import { StageSteps } from './stage-steps';
import { StopStrip } from './stop-strip';
import { Timeline } from './timeline';
import { WeekDays } from './week-days';

// Piezas de «Mostrar antes que escribir» (AGENTS.md): lo que dibujan también
// queda dicho para el lector de pantalla.

afterEach(cleanup);

describe('barWidths', () => {
  it('mide desde cero contra la mayor, con un trazo mínimo visible', () => {
    expect(barWidths([21, 1])).toEqual([100, 5]);
    expect(barWidths([4, 56])).toEqual([7, 100]);
    expect(barWidths([1, 200])).toEqual([3, 100]);
    expect(barWidths([0, 10])).toEqual([0, 100]);
  });

  it('con un tope común, varias comparaciones quedan en la misma escala', () => {
    expect(barWidths([10, 20], 40)).toEqual([25, 50]);
    expect(barWidths([0, 0])).toEqual([0, 0]);
  });
});

describe('CompareBars', () => {
  it('escribe cada rótulo y cifra; la barra es de adorno', () => {
    const { container } = render(
      <CompareBars
        bars={[
          { key: 'hoy', label: 'hoy', value: 21, display: '21 min', tone: 'stale', emphasis: true },
          { key: 'comun', label: 'lo común', value: 1, display: '1 min' },
        ]}
      />,
    );
    expect(container.textContent).toBe('hoy21 minlo común1 min');
    const bars = container.querySelectorAll('[aria-hidden] > span');
    expect([...bars].map((b) => (b as HTMLElement).style.width)).toEqual(['100%', '5%']);
  });
});

describe('Timeline', () => {
  it('es una lista ordenada y dice qué está hecho y qué falta', () => {
    render(
      <Timeline
        events={[
          { key: 'bases', when: '20 ago 2025', title: 'Bases', state: 'done' },
          { key: 'inicio', when: 'sin fecha', title: 'Inicio', state: 'next' },
        ]}
      />,
    );
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['20 ago 2025Bases(hecho)', 'sin fechaInicio(pendiente)']);
  });
});

describe('StageSteps', () => {
  it('cada etapa dice su estado en palabras', () => {
    render(
      <StageSteps
        stages={[
          { key: 'a', label: 'Licitación', detail: 'adjudicada', state: 'done' },
          { key: 'b', label: 'Ingeniería', detail: 'hasta 2028', state: 'now' },
          { key: 'c', label: 'Obras', state: 'next' },
        ]}
      />,
    );
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Licitaciónadjudicada(hecha)',
      'Ingenieríahasta 2028(en curso)',
      'Obras(por venir)',
    ]);
  });
});

describe('StopStrip', () => {
  it('con columnas es una tabla con una fila por parada y su cifra', () => {
    render(
      <StopStrip
        label="Tarifa adulto máxima"
        color="#7a4a10"
        columns={['a Coronel', 'a Santa Juana']}
        stops={[
          { key: 'lota', name: 'Lota' },
          { key: 'quetra', name: 'Quetra', cells: ['$500', '$1.000'] },
          { key: 'sj', name: 'Santa Juana' },
        ]}
      />,
    );
    const table = screen.getByRole('table', { name: 'Tarifa adulto máxima' });
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Parada', 'a Coronel', 'a Santa Juana']);
    const quetra = within(table).getByRole('row', { name: /Quetra/ });
    expect(within(quetra).getAllByRole('cell').map((td) => td.textContent)).toEqual(['', '$500', '$1.000']);
  });

  it('sin columnas es una lista de paradas', () => {
    render(<StopStrip label="Estaciones" color="#0b5cad" stops={[{ key: 'a', name: 'Coronel' }, { key: 'b', name: 'Lota', planned: true }]} />);
    expect(within(screen.getByRole('list', { name: 'Estaciones' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Coronel', 'Lota']);
  });
});

describe('ScheduleGrid', () => {
  it('una fila por tipo de día, la de hoy marcada', () => {
    render(
      <ScheduleGrid
        label="Salidas"
        columns={['desde Lota', 'desde Santa Juana']}
        rows={[
          { key: 'lv', label: 'L a V', cells: [['06:40', '13:00'], ['08:30']], today: true },
          { key: 'dom', label: 'Dom', cells: [['14:00'], []] },
        ]}
      />,
    );
    const rows = within(screen.getByRole('table', { name: 'Salidas' })).getAllByRole('row');
    expect(rows.map((tr) => tr.textContent)).toEqual(['Díadesde Lotadesde Santa Juana', 'L a Vhoy06:4013:0008:30', 'Dom14:00·']);
    expect(rows[1].hasAttribute('data-today')).toBe(true);
    expect(rows[2].hasAttribute('data-today')).toBe(false);
  });
});

describe('FigureRow', () => {
  it('cada cifra con su rótulo, en una lista de definiciones que el lector de pantalla lee rótulo y cifra', () => {
    const { container } = render(
      <FigureRow
        figures={[
          { key: 'micros', value: '43', label: 'micros por otra calle' },
          { key: 'pasaron', value: '0', label: 'pasaron por aquí', tone: 'stale' },
        ]}
      />,
    );
    const figures = [...container.querySelectorAll('[data-figure]')];
    expect(figures.map((f) => [f.querySelector('dt')?.textContent, f.querySelector('dd')?.textContent])).toEqual([
      ['micros por otra calle', '43'],
      ['pasaron por aquí', '0'],
    ]);
    expect(figures[1].querySelector('dd')?.className).toContain('text-stale');
  });
});

describe('WeekDays', () => {
  it('el lector de pantalla lee los días dichos, no las letras; hoy va marcado', () => {
    const { container } = render(<WeekDays days={[1, 4, 5]} label="martes, viernes y sábado" today={4} />);
    const strip = screen.getByRole('img', { name: 'martes, viernes y sábado' });
    expect(strip.getAttribute('data-week-days')).toBe('145');
    const letters = [...container.querySelectorAll('[aria-hidden]')];
    expect(letters.map((l) => l.textContent).join('')).toBe('LMMJVSD');
    expect(letters.map((l) => (l.hasAttribute('data-on') ? 1 : 0)).join('')).toBe('0100110');
    expect(letters[4].className).toContain('shadow-');
    expect(letters[1].className).not.toContain('shadow-');
  });
});
