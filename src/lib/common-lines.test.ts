import { describe, expect, it } from 'vitest';
import { FirstOfSteps, MIN_C2, attractiveCount, firstOf, fitFromWait, fitHeadway, meanWait } from '@/lib/common-lines';

/** Media y c² de un intervalo ajustado, con la regla del trapecio sobre P(H > t). */
function moments(fit: ReturnType<typeof fitHeadway>): { mean: number; c2: number } {
  // E[H] = ∫ P(H > t) dt y E[H²] = 2 ∫ t P(H > t) dt; P(H > t) se lee de la espera de una sola línea.
  const survival = (t: number) => {
    if (fit.k === 0) return fit.p1 * Math.exp(-fit.mu1 * t) + (1 - fit.p1) * Math.exp(-fit.mu2 * t);
    let term = 1;
    let sum = 0;
    for (let i = 0; i < fit.k; i++) {
      if (i > 0) term *= (fit.mu * t) / i;
      sum += term;
    }
    return Math.exp(-fit.mu * t) * (sum - fit.p * term);
  };
  const step = fit.m / 2000;
  let mean = 0;
  let second = 0;
  for (let t = step / 2; t < fit.m * 60; t += step) {
    const s = survival(t);
    mean += s * step;
    second += 2 * t * s * step;
  }
  return { mean, c2: second / (mean * mean) - 1 };
}

/** Lo que cuesta subirse a la primera que pase de estas líneas: la espera con su peso y lo que tarda la que se toma. */
function cost(rides: number[], fits: ReturnType<typeof fitHeadway>[], weight: number): number {
  const { wait, shares } = firstOf(fits);
  return weight * wait + shares.reduce((sum, share, i) => sum + share * rides[i], 0);
}

describe('líneas juntas', () => {
  it('el ajuste de cada línea da su intervalo medio y su variación', () => {
    for (const c2 of [MIN_C2, 0.16, 0.37, 0.5, 1, 1.8, 3]) {
      const fit = fitHeadway(600, c2);
      const { mean, c2: measured } = moments(fit);
      expect(mean).toBeCloseTo(600, 0);
      expect(measured).toBeCloseTo(c2, 2);
    }
    // Más parejo que MIN_C2 no se distingue.
    expect(fitHeadway(600, 0.01).c2).toBe(MIN_C2);
  });

  it('con una sola línea se espera m(1 + c²)/2, y el ajuste sale de la espera medida', () => {
    expect(firstOf([fitHeadway(600, 0.2)]).wait).toBeCloseTo(360, 6);
    const fit = fitFromWait(240, 420);
    expect(fit.c2).toBeCloseTo(2 * (240 / 420) - 1, 9);
    expect(meanWait(fit)).toBeCloseTo(240, 9);
  });

  it('con micros al azar, la espera de todas es 1/Σλ y la parte de cada una, su λ sobre Σλ', () => {
    const { wait, shares } = firstOf([fitHeadway(300, 1), fitHeadway(600, 1)]);
    expect(wait).toBeCloseTo(200, 0);
    expect(shares[0]).toBeCloseTo(2 / 3, 3);
    expect(shares[1]).toBeCloseTo(1 / 3, 3);
  });

  it('con micros parejas, juntar líneas acorta la espera menos que si pasaran al azar', () => {
    // Dos líneas cada 600 s casi como un reloj: de 0 a 600 s cada una, la primera en ~600/3.
    const regular = fitHeadway(600, MIN_C2);
    const { wait, shares } = firstOf([regular, regular]);
    expect(wait).toBeGreaterThan(200);
    expect(wait).toBeLessThan(215);
    expect(shares[0]).toBeCloseTo(0.5, 6);
    // Contada al azar con la espera de cada una (1/Σ(1/w)), la mitad de una: 157,5 s.
    expect(1 / (2 / meanWait(regular))).toBeCloseTo(157.5, 6);
  });

  it('la estrategia: se suma la siguiente mientras tarde menos que lo que cuesta esperar a las que van', () => {
    const fits = [fitHeadway(600, 0.16), fitHeadway(600, 0.16), fitHeadway(300, 0.16), fitHeadway(900, 0.16)];
    const rides = [600, 700, 1300, 2000];
    const k = attractiveCount(rides.length, rides, (size) => cost(rides.slice(0, size), fits.slice(0, size), 1.75));
    // Con las dos primeras cuesta menos de 1.300 s: la tercera, aunque pasa más seguido, no conviene.
    expect(k).toBe(2);
    expect(cost(rides.slice(0, 2), fits.slice(0, 2), 1.75)).toBeLessThan(rides[2]);
    // Y si las rápidas pasan poco, sí.
    const rare = [fitHeadway(2400, 0.16), fitHeadway(2400, 0.16), fitHeadway(300, 0.16), fitHeadway(900, 0.16)];
    expect(attractiveCount(rides.length, rides, (size) => cost(rides.slice(0, size), rare.slice(0, size), 1.75))).toBeGreaterThan(2);
  });

  it('con micros parejas o al azar, la estrategia es la mejor de todas las combinaciones', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 40; round++) {
      const n = 2 + Math.floor(rand() * 4);
      const rides = Array.from({ length: n }, () => 300 + rand() * 1500).sort((a, b) => a - b);
      const means = Array.from({ length: n }, () => 120 + rand() * 1500);
      for (const c2 of [1, 0.16]) {
        const fits = means.map((m) => fitHeadway(m, c2));
        const k = attractiveCount(n, rides, (size) => cost(rides.slice(0, size), fits.slice(0, size), 1.75));
        const chosen = cost(rides.slice(0, k), fits.slice(0, k), 1.75);
        let best = Infinity;
        for (let mask = 1; mask < 1 << n; mask++) {
          const pick = [...Array(n).keys()].filter((i) => mask & (1 << i));
          best = Math.min(best, cost(pick.map((i) => rides[i]), pick.map((i) => fits[i]), 1.75));
        }
        expect(chosen).toBeLessThanOrEqual(best + 1e-6 * best);
      }
    }
  });

  it('con micros que se apelotonan, mira también las que tardan más que lo mejor hasta ahí', () => {
    // La rápida pasa cada 10 min, pero dispareja (c² = 2): se la espera 15 min en promedio. La lenta pasa cada 5 min, pareja.
    const fits = [fitHeadway(600, 2), fitHeadway(300, 0.16)];
    const rides = [300, 1900];
    const costs = [1, 2].map((size) => cost(rides.slice(0, size), fits.slice(0, size), 1.75));
    expect(costs[0]).toBeCloseTo(1.75 * 900 + 300, 6);
    // Tarda más arriba que lo que cuesta esperar a la rápida, y aun así sumarla cuesta menos.
    expect(rides[1]).toBeGreaterThan(costs[0]);
    expect(costs[1]).toBeLessThan(costs[0]);
    const each = (size: number) => costs[size - 1];
    expect(attractiveCount(2, rides, each)).toBe(1);
    expect(attractiveCount(2, rides, each, true)).toBe(2);
  });
});

describe('líneas juntas de a una', () => {
  it('sumar las líneas de a una da lo mismo que contarlas todas juntas', () => {
    let seed = 5;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const steps = new FirstOfSteps();
    for (let round = 0; round < 60; round++) {
      const n = 2 + Math.floor(rand() * 12);
      const fits = Array.from({ length: n }, () => fitHeadway(90 + rand() * 2400, rand() < 0.15 ? 1 + rand() * 2 : MIN_C2 + rand() * 0.9));
      const from = 1 + Math.floor(rand() * Math.min(3, n - 1));
      steps.start(fits.slice(0, from));
      for (let k = from; k <= n; k++) {
        if (k > from) steps.add(fits[k - 1]);
        const { wait, shares } = firstOf(fits.slice(0, k));
        expect(steps.size).toBe(k);
        expect(Math.abs(steps.wait / wait - 1)).toBeLessThan(1e-12);
        for (let i = 0; i < k; i++) expect(Math.abs(steps.shares[i] - shares[i])).toBeLessThan(1e-12);
      }
    }
  });
});
