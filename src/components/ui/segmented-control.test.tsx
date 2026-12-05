// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SegmentedControl } from './segmented-control';

afterEach(cleanup);

const OPTIONS = [
  { value: 'horario', label: 'Horario', meta: '127 estimadas' },
  { value: 'gps', label: 'GPS en vivo' },
  { value: 'off', label: 'Ocultar', name: 'Ocultar micros' },
] as const;
type Mode = (typeof OPTIONS)[number]['value'];

function Harness({ variant }: { variant: 'radio' | 'toggle' }) {
  const [value, setValue] = useState<Mode>('horario');
  return <SegmentedControl label="Micros en el mapa" value={value} options={OPTIONS} onChange={setValue} variant={variant} />;
}

describe('SegmentedControl', () => {
  it('radio: un solo tab stop, flechas que eligen y mueven el foco, meta enlazado a la elegida', () => {
    render(<Harness variant="radio" />);
    const group = screen.getByRole('radiogroup', { name: 'Micros en el mapa' });
    const horario = screen.getByRole('radio', { name: 'Horario' });
    expect(horario.getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(horario.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(horario.getAttribute('aria-describedby')!)?.textContent).toBe('127 estimadas');

    fireEvent.keyDown(group, { key: 'ArrowRight' });
    const gps = screen.getByRole('radio', { name: 'GPS en vivo' });
    expect(gps.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(gps);
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, 0, -1]);

    // Da la vuelta: desde la primera, flecha a la izquierda va a la última, con su nombre propio.
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    fireEvent.keyDown(group, { key: 'ArrowLeft' });
    expect(screen.getByRole('radio', { name: 'Ocultar micros' }).getAttribute('aria-checked')).toBe('true');
  });

  it('toggle: botones con aria-pressed dentro de un group, sin flechas', () => {
    render(<Harness variant="toggle" />);
    const group = screen.getByRole('group', { name: 'Micros en el mapa' });
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Horario' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: 'Horario' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'GPS en vivo' }));
    expect(screen.getByRole('button', { name: 'GPS en vivo' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Horario' }).getAttribute('aria-pressed')).toBe('false');
  });
});
