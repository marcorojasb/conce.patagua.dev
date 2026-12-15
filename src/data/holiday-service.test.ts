import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { holidayNoteOf, holidayServiceOf, stopHolidayGroupsOf } from '@/data/holiday-service';

describe('cómo corre cada línea en un festivo', () => {
  beforeAll(async () => {
    await vi.waitFor(() => expect(routes.microRoutesReady).toBe(true), { timeout: 10_000 });
  });
  const route = (code: string) => routes.findRoute(code)!.route;

  it('Transapp como el domingo, el Biotrén según EFE y la 302/304 sin dato', () => {
    expect(holidayServiceOf(route('30QE'))).toBe('sunday');
    expect(holidayServiceOf(route('201'))).toBe('sunday');
    expect(holidayServiceOf(route('L1'))).toBe('sunday');
    expect(holidayServiceOf(route('L2'))).toBe('none');
    expect(holidayServiceOf(route('302'))).toBe('unknown');
    expect(holidayServiceOf(route('304'))).toBe('unknown');
  });

  it('la ficha de la línea lo dice solo donde la etiqueta «festivo» no basta', () => {
    expect(holidayNoteOf(route('30QE'), 'martes')).toBeNull();
    expect(holidayNoteOf(route('L2'), 'martes')).toBe('Festivo: no corre, EFE Sur no hace servicio en feriados.');
    expect(holidayNoteOf(route('L1'), 'martes')).toBe('Festivo: como el domingo, solo los Tren Laja–Talcahuano.');
    expect(holidayNoteOf(route('302'), 'martes')).toBe('Festivo sin dato de la fuente: va su horario de un martes.');
  });

  it('la de un paradero junta las líneas por lo que les pasa', () => {
    const groups = (codes: string[]) =>
      stopHolidayGroupsOf(codes.map(route), 'martes').map((g) => [g.routes.map((r) => r.code), g.text]);
    expect(groups(['30QE'])).toEqual([]);
    expect(groups(['L1', 'L2'])).toEqual([
      [['L2'], 'no corre'],
      [['L1'], 'solo Tren Laja–Talcahuano, como el domingo'],
    ]);
    expect(groups(['30QE', '302', '304'])).toEqual([[['302', '304'], 'sin dato: horario de un martes']]);
  });
});
