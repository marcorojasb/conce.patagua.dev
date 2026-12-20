import { describe, expect, it } from 'vitest';
import { STRIP_END, STRIP_START, stripPosition } from '@/components/route-detail/service-day-strip';

describe('stripPosition', () => {
  it('reparte el día de servicio de punta a punta de la tira', () => {
    expect(stripPosition(STRIP_START)).toBe(0);
    expect(stripPosition(STRIP_END)).toBe(100);
    expect(stripPosition((STRIP_START + STRIP_END) / 2)).toBeCloseTo(50, 9);
    // Una hora pasada la medianoche sigue en el día de servicio: va después de las 23:00.
    expect(stripPosition(25 * 60)).toBeGreaterThan(stripPosition(23 * 60));
  });

  it('lo de antes de las 04:00 o después de las 02:00 queda en el borde, no fuera', () => {
    expect(stripPosition(0)).toBe(0);
    expect(stripPosition(3 * 60 + 59)).toBe(0);
    expect(stripPosition(27 * 60)).toBe(100);
  });
});
