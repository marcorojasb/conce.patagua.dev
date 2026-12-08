import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as routes from '@/data/routes';
import { holidayNoteOf, holidayServiceOf, stopHolidayNoteOf } from '@/data/holiday-service';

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
    expect(holidayNoteOf(route('L2'), 'martes')).toBe('Hoy es festivo: la L2 no corre (EFE Sur no hace servicio en feriados).');
    expect(holidayNoteOf(route('L1'), 'martes')).toMatch(/solo salen los Tren Laja–Talcahuano, como el domingo/);
    expect(holidayNoteOf(route('302'), 'martes')).toBe(
      'Hoy es festivo y ninguna fuente dice cómo corre la 302 en festivo: se muestra su horario de un martes.',
    );
  });

  it('la de un paradero junta las líneas en una oración', () => {
    expect(stopHolidayNoteOf([route('30QE')], 'martes')).toBeNull();
    expect(stopHolidayNoteOf([route('L1'), route('L2')], 'martes')).toBe(
      'Hoy es festivo: la L2 no corre; en la L1 solo salen los Tren Laja–Talcahuano, como el domingo.',
    );
    expect(stopHolidayNoteOf([route('30QE'), route('302'), route('304')], 'martes')).toBe(
      'Hoy es festivo: no hay dato de cómo corre la 302 y la 304: va su horario de un martes.',
    );
  });
});
