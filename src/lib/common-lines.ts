// Líneas juntas: cuánto se espera cuando varias líneas hacen el mismo tramo y
// con cuáles conviene quedarse.
//
// Quien llega al paradero sin mirar la hora y se sube a la primera que pase de
// varias líneas espera menos que con una sola, pero no tanto como si las
// micros pasaran al azar: en Concepción pasan bastante parejas (la variación
// de sus intervalos, c², es 0,16 en la mediana de línea y franja; 0 sería un
// reloj y 1 el azar). Cada línea va como un proceso de renovación
// independiente, con su intervalo medio m y su variación c², que salen de la
// espera media w de /travel-times (w = m(1 + c²)/2), con la receta de dos
// momentos de Tijms (A First Course in Stochastic Models, 2003). Medido con las
// pasadas del GPS (consulta «esperas» del recolector, 6 al 10 dic 2026, 9.142
// grupos de días hábiles), la espera de la primera que pase según este modelo
// queda en 0,95 de la real (mediana; 0,73–1,13 del p10 al p90) con los datos
// que tiene el planificador. Contarla como si pasaran al azar, 1/Σ(1/w), daba
// 0,70 (0,52–0,93): con 6 líneas o más, un tercio menos que la real.
//
// Con cuáles quedarse es la estrategia óptima de Spiess y Florian (1989; el
// problema de las líneas comunes de Chriqui y Robillard, 1975): se ordenan de
// la que menos tarda arriba a la que más, y se suma la siguiente mientras
// tarde menos que lo que cuesta en promedio esperar a las que ya van y viajar
// en ellas. Una línea que tarda más que eso no conviene aunque pase seguido:
// es mejor dejarla pasar y esperar a una rápida.
//
// El recolector usa estas mismas cuentas para medirlas (lib/wait-check.ts de
// conce-velocidad): si cambian aquí, cambian allá.

/**
 * Lo más parejo que se cree un intervalo (c², la varianza sobre la media al
 * cuadrado): con pasadas a ±15 s, más parejo no se distingue.
 */
export const MIN_C2 = 0.05;

/**
 * El intervalo de una línea, ajustado por su media `m` (s) y su variación c²:
 * si es más parejo que al azar (c² ≤ 1), una mezcla de Erlang(k−1) y Erlang(k)
 * con la misma tasa; si es más disparejo, dos exponenciales de medias
 * equilibradas. Con c² = 1 es el azar (exponencial).
 */
export interface HeadwayFit {
  m: number;
  c2: number;
  /** Erlang: k ≥ 1, prob. `p` de Erlang(k−1), tasa `mu`. 0 si son dos exponenciales. */
  k: number;
  p: number;
  mu: number;
  /** Dos exponenciales: pesos `p1` y 1 − p1, tasas `mu1` y `mu2`. */
  p1: number;
  mu1: number;
  mu2: number;
}

export function fitHeadway(m: number, c2: number): HeadwayFit {
  const v = Math.max(MIN_C2, c2);
  if (v > 1) {
    const p1 = (1 + Math.sqrt((v - 1) / (v + 1))) / 2;
    return { m, c2: v, k: 0, p: 0, mu: 0, p1, mu1: (2 * p1) / m, mu2: (2 * (1 - p1)) / m };
  }
  const k = Math.max(1, Math.ceil(1 / v - 1e-9));
  if (k === 1) return { m, c2: 1, k: 1, p: 0, mu: 1 / m, p1: 0, mu1: 0, mu2: 0 };
  const p = Math.max(0, Math.min(1, (k * v - Math.sqrt(Math.max(0, k * (1 + v) - k * k * v))) / (1 + v)));
  return { m, c2: v, k, p, mu: (k - p) / m, p1: 0, mu1: 0, mu2: 0 };
}

/** El ajuste con la espera media `w` de quien llega al azar y el intervalo medio `m`: w = m(1 + c²)/2. */
export function fitFromWait(w: number, m: number): HeadwayFit {
  return fitHeadway(m, (2 * w) / m - 1);
}

/** La espera media de quien llega al azar a una sola línea. */
export const meanWait = (fit: HeadwayFit) => (fit.m * (1 + fit.c2)) / 2;

/**
 * A los `t` segundos: P(H > t), que el intervalo dure más (en `out[0]`), y
 * P(W > t), que quien llega al azar espere más a esta línea (en `out[1]`): la
 * cola del intervalo integrada, sobre m. Con Erlang, las dos salen de las
 * mismas sumas: e^{−x} Σ_{i<n} x^i/i! y e^{−x} Σ_{i<n} (n − i) x^i/i!.
 */
function survivals(fit: HeadwayFit, t: number, out: Float64Array): void {
  if (fit.k === 0) {
    const a = Math.exp(-fit.mu1 * t);
    const b = Math.exp(-fit.mu2 * t);
    out[0] = fit.p1 * a + (1 - fit.p1) * b;
    out[1] = 0.5 * (a + b);
    return;
  }
  const x = fit.mu * t;
  const e = Math.exp(-x);
  if (fit.k === 1) {
    out[0] = out[1] = e;
    return;
  }
  const k = fit.k;
  let term = 1;
  let plain = 0;
  let weighted = 0;
  for (let i = 0; i < k; i++) {
    if (i > 0) term *= x / i;
    plain += term;
    weighted += (k - i) * term;
  }
  // Erlang(k−1): la suma simple sin su último término; la pesada, la de k menos la simple.
  out[0] = e * (plain - fit.p * term);
  out[1] = (e * (weighted - fit.p * plain)) / (fit.mu * fit.m);
}

/**
 * Pasos por intervalo medio de la línea más frecuente al integrar, y desde
 * dónde la cola ya no cuenta: con 400 grupos al azar de 2 a 7 líneas (c² de
 * 0,05 a 3), la espera queda a menos de 0,12 % de la de 256 pasos y las
 * partes a menos de 0,0002, en unos 26 pasos por grupo.
 */
const STEPS_PER_HEADWAY = 8;
const MAX_STEPS = 4096;
const TAIL = 1e-5;

export interface FirstWait {
  /** Espera media (s). */
  wait: number;
  /** Probabilidad de subirse a cada línea, en el mismo orden. */
  shares: number[];
}

/**
 * Quien llega al azar y se sube a la primera que pase de estas líneas
 * (independientes): cuánto espera en promedio, ∫ Π P(Wᵢ > t) dt, y con qué
 * probabilidad se sube a cada una, ∫ gᵢ(t) Π_{j≠i} P(Wⱼ > t) dt con gᵢ(t) =
 * P(Hᵢ > t)/mᵢ. Integradas con la regla de Simpson.
 */
export function firstOf(fits: readonly HeadwayFit[]): FirstWait {
  const n = fits.length;
  if (n === 0) return { wait: Number.NaN, shares: [] };
  if (n === 1) return { wait: meanWait(fits[0]), shares: [1] };
  const h = Math.min(...fits.map((fit) => fit.m)) / STEPS_PER_HEADWAY;
  const headway = new Float64Array(n);
  const residual = new Float64Array(n);
  const before = new Float64Array(n + 1);
  const after = new Float64Array(n + 1);
  const pair = new Float64Array(2);
  let wait = 0;
  const shares = new Array<number>(n).fill(0);
  for (let step = 0; step <= MAX_STEPS; step++) {
    const t = step * h;
    for (let i = 0; i < n; i++) {
      survivals(fits[i], t, pair);
      headway[i] = pair[0];
      residual[i] = pair[1];
    }
    before[0] = 1;
    for (let i = 0; i < n; i++) before[i + 1] = before[i] * residual[i];
    after[n] = 1;
    for (let i = n - 1; i >= 0; i--) after[i] = after[i + 1] * residual[i];
    // Simpson: 1, 4, 2, 4, …, y la última con 1 (se corta en un paso par).
    const last = step === MAX_STEPS || (step % 2 === 0 && step > 0 && before[n] < TAIL);
    const weight = step === 0 || last ? 1 : step % 2 === 1 ? 4 : 2;
    wait += weight * before[n];
    for (let i = 0; i < n; i++) shares[i] += weight * (headway[i] / fits[i].m) * before[i] * after[i + 1];
    if (last) break;
  }
  wait *= h / 3;
  const total = shares.reduce((a, b) => a + b, 0);
  return { wait, shares: shares.map((share) => (total > 0 ? share / total : 1 / n)) };
}

/**
 * firstOf sumando las líneas de a una, para la estrategia, que prueba las
 * primeras 2, 3, … de un tramo: cada línea se evalúa una vez en cada paso, y
 * lo de las que ya van se multiplica por la que llega. La grilla es la de
 * firstOf con esas mismas líneas (se rehace si llega una que pasa más seguido
 * que todas), así que da lo mismo que firstOf salvo el redondeo.
 */
interface SurvivalTable {
  fit: HeadwayFit;
  h: number;
  steps: number;
  values: Float64Array;
}

export class FirstOfSteps {
  private readonly fits: HeadwayFit[] = [];
  private h = 0;
  /** El último paso que cuenta. */
  private end = 0;
  /** En cada paso: Π P(Wᵢ > t) de todas. */
  private product = new Float64Array(64);
  /** Por línea, en cada paso: gᵢ(t) Π_{j≠i} P(Wⱼ > t). */
  private alone: Float64Array[] = [];
  private readonly pair = new Float64Array(2);
  // Lo de cada paso al rehacer la grilla: P(Hᵢ > t), P(Wᵢ > t) y sus productos de un lado y del otro.
  private headway = new Float64Array(8);
  private residual = new Float64Array(8);
  private before = new Float64Array(9);
  private after = new Float64Array(9);
  /**
   * Por línea, P(H > t) y P(W > t) en los pasos de la última grilla en que se
   * usó (en `values`, de a dos por paso): la línea que pasa más seguido en un
   * eje fija la grilla de muchos grupos, y así cada línea se evalúa una vez
   * por paso y no una por grupo.
   */
  private readonly tables = new Map<HeadwayFit, SurvivalTable>();
  private rows: SurvivalTable[] = [];
  /** La espera media (s) y la parte de cada línea, en el orden en que llegaron. */
  wait = Number.NaN;
  shares = new Float64Array(8);

  get size(): number {
    return this.fits.length;
  }

  /** Empieza de nuevo con estas líneas. */
  start(fits: readonly HeadwayFit[]): void {
    this.fits.length = 0;
    for (const fit of fits) this.fits.push(fit);
    this.rebuild();
  }

  /** Suma una línea a las que van. */
  add(fit: HeadwayFit): void {
    const n = this.fits.length;
    this.fits.push(fit);
    if (n < 2 || fit.m < this.h * STEPS_PER_HEADWAY) {
      this.rebuild();
      return;
    }
    const { product } = this;
    const mine = this.lane(n);
    const row = this.table(fit, this.h);
    let end = this.end;
    for (let step = 0; step <= end; step++) {
      if (step >= row.steps) this.extend(row);
      const residual = row.values[2 * step + 1];
      mine[step] = (row.values[2 * step] / fit.m) * product[step];
      for (let i = 0; i < n; i++) this.alone[i][step] *= residual;
      product[step] *= residual;
      if (step % 2 === 0 && step > 0 && product[step] < TAIL) end = step;
    }
    this.end = end;
    this.sum();
  }

  /** La tabla de `fit` en la grilla `h` (la de otra grilla se rehace). */
  private table(fit: HeadwayFit, h: number): SurvivalTable {
    let row = this.tables.get(fit);
    if (!row) this.tables.set(fit, (row = { fit, h, steps: 0, values: new Float64Array(32) }));
    else if (row.h !== h) {
      row.h = h;
      row.steps = 0;
    }
    return row;
  }

  /** Un paso más en la tabla. */
  private extend(row: SurvivalTable): void {
    const step = row.steps++;
    if (2 * step + 2 > row.values.length) {
      const grown = new Float64Array(2 * row.values.length);
      grown.set(row.values);
      row.values = grown;
    }
    survivals(row.fit, step * row.h, this.pair);
    row.values[2 * step] = this.pair[0];
    row.values[2 * step + 1] = this.pair[1];
  }

  /** Lo de la línea `i`, del largo de `product` (lo que ya tenía se queda). */
  private lane(i: number): Float64Array {
    const lane = this.alone[i];
    if (lane && lane.length >= this.product.length) return lane;
    const grown = new Float64Array(this.product.length);
    if (lane) grown.set(lane);
    this.alone[i] = grown;
    return grown;
  }

  private rebuild(): void {
    const { fits } = this;
    const n = fits.length;
    if (n < 2) {
      this.wait = n === 1 ? meanWait(fits[0]) : Number.NaN;
      if (n === 1) this.shares[0] = 1;
      this.end = 0;
      this.h = 0;
      return;
    }
    let least = Infinity;
    for (const fit of fits) least = Math.min(least, fit.m);
    const h = least / STEPS_PER_HEADWAY;
    this.h = h;
    if (this.headway.length < n) {
      this.headway = new Float64Array(2 * n);
      this.residual = new Float64Array(2 * n);
      this.before = new Float64Array(2 * n + 1);
      this.after = new Float64Array(2 * n + 1);
    }
    const { headway, residual, before, after } = this;
    const rows = this.rows;
    rows.length = 0;
    for (const fit of fits) rows.push(this.table(fit, h));
    for (let step = 0; step <= MAX_STEPS; step++) {
      if (step >= this.product.length) {
        const grown = new Float64Array(Math.min(MAX_STEPS + 1, this.product.length * 2));
        grown.set(this.product);
        this.product = grown;
      }
      for (let i = 0; i < n; i++) {
        const row = rows[i];
        if (step >= row.steps) this.extend(row);
        headway[i] = row.values[2 * step];
        residual[i] = row.values[2 * step + 1];
      }
      before[0] = 1;
      for (let i = 0; i < n; i++) before[i + 1] = before[i] * residual[i];
      after[n] = 1;
      for (let i = n - 1; i >= 0; i--) after[i] = after[i + 1] * residual[i];
      this.product[step] = before[n];
      for (let i = 0; i < n; i++) this.lane(i)[step] = (headway[i] / fits[i].m) * before[i] * after[i + 1];
      if (step === MAX_STEPS || (step % 2 === 0 && step > 0 && before[n] < TAIL)) {
        this.end = step;
        break;
      }
    }
    this.sum();
  }

  /** Simpson hasta `end`, como firstOf. */
  private sum(): void {
    const n = this.fits.length;
    const { end, product } = this;
    if (this.shares.length < n) this.shares = new Float64Array(2 * n);
    const weight = (step: number) => (step === 0 || step === end ? 1 : step % 2 === 1 ? 4 : 2);
    let wait = 0;
    for (let step = 0; step <= end; step++) wait += weight(step) * product[step];
    this.wait = (wait * this.h) / 3;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const lane = this.alone[i];
      let share = 0;
      for (let step = 0; step <= end; step++) share += weight(step) * lane[step];
      this.shares[i] = share;
      total += share;
    }
    for (let i = 0; i < n; i++) this.shares[i] = total > 0 ? this.shares[i] / total : 1 / n;
  }
}

/**
 * Cuántas de las `n` líneas de un tramo conviene tomar, ordenadas de la que
 * menos tarda arriba a la que más (`rides`, s): la estrategia óptima. `cost(k)`
 * es lo que cuesta en promedio subirse a la primera que pase de las k primeras
 * (la espera, con su peso, más lo que tarda la que se toma); se pide en orden,
 * k = 1, 2, …, y cada una una vez. Quedan las primeras k que cuestan menos, y
 * se mira la siguiente mientras tarde menos que lo mejor hasta ahí: con
 * micros parejas o al azar, una que tarda más que eso nunca conviene. Con
 * micros al azar así sale la mejor de todas las combinaciones (Chriqui y
 * Robillard, 1975), y con 1.600 grupos al azar de micros parejas (c² de 0,05
 * a 1) también. Si alguna pasa más dispareja que al azar (`irregular`, c² > 1:
 * micros que se apelotonan), esperar a las rápidas puede salir muy largo y una
 * lenta sí puede convenir: se miran todas. `rides` puede traer otras antes:
 * las del tramo empiezan en `first`.
 */
export function attractiveCount(n: number, rides: ArrayLike<number>, cost: (k: number) => number, irregular = false, first = 0): number {
  let best = cost(1);
  let chosen = 1;
  for (let k = 1; k < n && (irregular || rides[first + k] < best); k++) {
    const next = cost(k + 1);
    if (next < best) {
      best = next;
      chosen = k + 1;
    }
  }
  return chosen;
}
