// Pictogramas del sistema gráfico (manual: /wiki/sistema-grafico). Dibujo
// propio en una grilla de 24 × 24, en la línea de ISO 7001 (silueta llena,
// vista frontal de los vehículos) y de los manuales de normas gráficas del
// DTPM y de la DTPR, sin copiar sus archivos: esos pictogramas no tienen
// licencia para terceros. Una sola geometría para el DOM (Pictogram) y para
// el canvas del mapa (Path2D con la misma `d`).
//
// `fill` se pinta con la regla evenodd: ventanas, faroles y letreros son
// huecos por donde se ve el fondo (o la placa). `stroke` se pinta encima con
// 2 unidades de ancho y puntas redondas.

export const PICTOGRAM_GRID = 24;
export const PICTOGRAM_STROKE = 2;

export type PictogramId =
  | 'micro'
  | 'interurbano'
  | 'biotren'
  | 'colectivo'
  | 'bicicleta'
  | 'peaton'
  | 'paradero'
  | 'terminal'
  | 'aeropuerto'
  | 'red'
  | 'tarjeta'
  | 'recarga'
  | 'efectivo'
  | 'electrica'
  | 'en-vivo'
  | 'dato-viejo'
  | 'horario'
  | 'desvio'
  | 'taco'
  | 'no-pasa';

export type PictogramGroup = 'modo' | 'lugar' | 'pago' | 'atributo' | 'dato' | 'aviso';

export interface Pictogram {
  id: PictogramId;
  group: PictogramGroup;
  /** Nombre que lee un lector de pantalla y que rotula la leyenda. */
  label: string;
  /** Dónde y cuándo se usa. */
  use: string;
  /** Norma o símbolo de referencia (inspiración, no copia). */
  reference: string;
  fill?: string;
  stroke?: string;
}

/** Un auto de frente, de 14 × 9,25, con su borde de arriba en `y`: la fila del taco son dos. */
const carAt = (y: number) =>
  `M8.6 ${y}H15.4A1.25 1.25 0 0 1 16.6 ${y + 0.85}L17.6 ${y + 3.6}A1.75 1.75 0 0 1 19 ${y + 5.3}V${y + 8.25}A1 1 0 0 1 18 ${y + 9.25}H6A1 1 0 0 1 5 ${y + 8.25}V${y + 5.3}A1.75 1.75 0 0 1 6.4 ${y + 3.6}L7.4 ${y + 0.85}A1.25 1.25 0 0 1 8.6 ${y}Z` +
  `M9 ${y + 1.4}H15L15.8 ${y + 3.6}H8.2Z` +
  `M9.1 ${y + 6.4}A1.1 1.1 0 1 1 6.9 ${y + 6.4}A1.1 1.1 0 1 1 9.1 ${y + 6.4}Z` +
  `M17.1 ${y + 6.4}A1.1 1.1 0 1 1 14.9 ${y + 6.4}A1.1 1.1 0 1 1 17.1 ${y + 6.4}Z`;

export const PICTOGRAMS: Record<PictogramId, Pictogram> = {
  micro: {
    id: 'micro',
    group: 'modo',
    label: 'Micro',
    use: 'Micro urbana: modo de una línea, llegadas, filtros y leyenda.',
    reference: 'ISO 7001 PI TF 006 (bus, vista frontal)',
    fill:
      'M7 2H17A3 3 0 0 1 20 5V17A1.5 1.5 0 0 1 18.5 18.5V20.5A1 1 0 0 1 17.5 21.5H16.5A1 1 0 0 1 15.5 20.5V18.5H8.5V20.5A1 1 0 0 1 7.5 21.5H6.5A1 1 0 0 1 5.5 20.5V18.5A1.5 1.5 0 0 1 4 17V5A3 3 0 0 1 7 2Z' +
      'M7 3.5H17V5.5H7Z' +
      'M7 7H17A1 1 0 0 1 18 8V12.5A1 1 0 0 1 17 13.5H7A1 1 0 0 1 6 12.5V8A1 1 0 0 1 7 7Z' +
      'M8.75 16A1.25 1.25 0 1 1 6.25 16A1.25 1.25 0 1 1 8.75 16Z' +
      'M17.75 16A1.25 1.25 0 1 1 15.25 16A1.25 1.25 0 1 1 17.75 16Z',
  },
  interurbano: {
    id: 'interurbano',
    group: 'modo',
    label: 'Bus interurbano',
    use: 'Buses interurbanos y rurales (201, 401, 302, corredores y buses rurales): filtros, fichas y leyenda.',
    reference: 'ISO 7001 PI TF 006 en versión bus de carretera: espejos «orejas» y parabrisas de una pieza',
    // Más angosto que la micro para dejar lugar a los espejos, sin el letrero
    // de arriba y con el parabrisas alto: se distingue de la micro a 16 px.
    fill:
      'M8 2H16A2.5 2.5 0 0 1 18.5 4.5V17A1.5 1.5 0 0 1 17.5 18.4V20.5A1 1 0 0 1 16.5 21.5H15.5A1 1 0 0 1 14.5 20.5V18.5H9.5V20.5A1 1 0 0 1 8.5 21.5H7.5A1 1 0 0 1 6.5 20.5V18.4A1.5 1.5 0 0 1 5.5 17V4.5A2.5 2.5 0 0 1 8 2Z' +
      'M8 3.5H16A1 1 0 0 1 17 4.5V12A1 1 0 0 1 16 13H8A1 1 0 0 1 7 12V4.5A1 1 0 0 1 8 3.5Z' +
      'M9.35 15.75A1.1 1.1 0 1 1 7.15 15.75A1.1 1.1 0 1 1 9.35 15.75Z' +
      'M16.85 15.75A1.1 1.1 0 1 1 14.65 15.75A1.1 1.1 0 1 1 16.85 15.75Z' +
      'M10.75 15.25H13.25V16.25H10.75Z' +
      'M2.25 8.5H3.75A0.75 0.75 0 0 1 4.5 9.25V11.75A0.75 0.75 0 0 1 3.75 12.5H2.25A0.75 0.75 0 0 1 1.5 11.75V9.25A0.75 0.75 0 0 1 2.25 8.5Z' +
      'M20.25 8.5H21.75A0.75 0.75 0 0 1 22.5 9.25V11.75A0.75 0.75 0 0 1 21.75 12.5H20.25A0.75 0.75 0 0 1 19.5 11.75V9.25A0.75 0.75 0 0 1 20.25 8.5Z',
    stroke: 'M5.5 4.25H4.5A1.5 1.5 0 0 0 3 5.75V8.5M18.5 4.25H19.5A1.5 1.5 0 0 1 21 5.75V8.5',
  },
  biotren: {
    id: 'biotren',
    group: 'modo',
    label: 'Biotrén',
    use: 'Tren de cercanías: modo de L1 y L2, estaciones y filtros.',
    reference: 'ISO 7001 PI TF 002 (tren, vista frontal)',
    fill:
      'M10 2H14A5 5 0 0 1 19 7V15A2 2 0 0 1 17 17H7A2 2 0 0 1 5 15V7A5 5 0 0 1 10 2Z' +
      'M9.5 4.5H14.5A2 2 0 0 1 16.5 6.5V10H7.5V6.5A2 2 0 0 1 9.5 4.5Z' +
      'M9.75 13.5A1.25 1.25 0 1 1 7.25 13.5A1.25 1.25 0 1 1 9.75 13.5Z' +
      'M16.75 13.5A1.25 1.25 0 1 1 14.25 13.5A1.25 1.25 0 1 1 16.75 13.5Z' +
      'M8 18.25H10.25L8.25 22H6Z' +
      'M13.75 18.25H16L18 22H15.75Z',
  },
  colectivo: {
    id: 'colectivo',
    group: 'modo',
    label: 'Taxi colectivo',
    use: 'Colectivo de recorrido fijo (wiki y, cuando haya datos, el mapa).',
    reference: 'ISO 7001 PI TF 008 (taxi, vista frontal)',
    fill:
      'M9.5 2.5H14.5A0.75 0.75 0 0 1 15.25 3.25V5.25H8.75V3.25A0.75 0.75 0 0 1 9.5 2.5Z' +
      'M8.2 6.5H15.8A1 1 0 0 1 16.75 7.2L18.3 11H19A2 2 0 0 1 21 13V16.5A1 1 0 0 1 20 17.5V19.5A1 1 0 0 1 19 20.5H17A1 1 0 0 1 16 19.5V17.5H8V19.5A1 1 0 0 1 7 20.5H5A1 1 0 0 1 4 19.5V17.5A1 1 0 0 1 3 16.5V13A2 2 0 0 1 5 11H5.7L7.25 7.2A1 1 0 0 1 8.2 6.5Z' +
      'M8.85 8H15.15L16.2 10.75H7.8Z' +
      'M7.8 14A1.3 1.3 0 1 1 5.2 14A1.3 1.3 0 1 1 7.8 14Z' +
      'M18.8 14A1.3 1.3 0 1 1 16.2 14A1.3 1.3 0 1 1 18.8 14Z' +
      'M9.5 13.25H14.5V14.75H9.5Z',
  },
  bicicleta: {
    id: 'bicicleta',
    group: 'modo',
    label: 'Bicicleta',
    use: 'Ciclovías.',
    reference: 'ISO 7001 PI TF 010 (bicicleta)',
    stroke:
      'M10.25 16A4.25 4.25 0 1 1 1.75 16A4.25 4.25 0 1 1 10.25 16Z' +
      'M22.25 16A4.25 4.25 0 1 1 13.75 16A4.25 4.25 0 1 1 22.25 16Z' +
      'M6 16L9.25 9.5H16.5L18 16M9.25 9.5L12 16L16.5 9.5M8.25 7.25H11M15.5 6.5L16.5 9.5M14.25 6.5H17',
  },
  peaton: {
    id: 'peaton',
    group: 'modo',
    label: 'A pie',
    use: 'Tramos a pie del planificador y minutos a pie de Cerca de ti.',
    reference: 'ISO 7001 PI PF 044 (peatones)',
    fill: 'M15 4A2 2 0 1 1 11 4A2 2 0 1 1 15 4Z',
    stroke: 'M12.5 8L11.25 14L9 17.5L7.5 21.5M11.25 14L14 16.5L15 21.5M12.5 8L9.25 10.5L8.5 13M12.5 8L14.5 11L17 12',
  },
  paradero: {
    id: 'paradero',
    group: 'lugar',
    label: 'Paradero',
    use: 'Parada de micros: fichas, buscador, Cerca de ti y leyenda.',
    reference: 'Señal de parada de los manuales DTPR (placa con micro sobre poste)',
    fill:
      'M7.5 1.5H16.5A2.5 2.5 0 0 1 19 4V13A2.5 2.5 0 0 1 16.5 15.5H12.9V20.75H14.75A0.75 0.75 0 0 1 14.75 22.25H9.25A0.75 0.75 0 0 1 9.25 20.75H11.1V15.5H7.5A2.5 2.5 0 0 1 5 13V4A2.5 2.5 0 0 1 7.5 1.5Z' +
      'M9.25 3.15H14.75A1.65 1.65 0 0 1 16.4 4.8V11.4A0.8 0.8 0 0 1 15.6 12.2V13.3A0.55 0.55 0 0 1 15.05 13.85H14.45A0.55 0.55 0 0 1 13.9 13.3V12.2H10.1V13.3A0.55 0.55 0 0 1 9.55 13.85H8.95A0.55 0.55 0 0 1 8.4 13.3V12.2A0.8 0.8 0 0 1 7.6 11.4V4.8A1.65 1.65 0 0 1 9.25 3.15Z' +
      'M9.25 5.9H14.75A0.55 0.55 0 0 1 15.3 6.45V8.9A0.55 0.55 0 0 1 14.75 9.45H9.25A0.55 0.55 0 0 1 8.7 8.9V6.45A0.55 0.55 0 0 1 9.25 5.9Z',
  },
  terminal: {
    id: 'terminal',
    group: 'lugar',
    label: 'Terminal de buses',
    use: 'Terminales: capa del mapa y su ficha.',
    reference: 'ISO 7001 PI TF 006 bajo techo (estación de buses)',
    fill:
      'M12 2L22 6.75V8.75H2V6.75Z' +
      'M9 10.75H15A2 2 0 0 1 17 12.75V19A1 1 0 0 1 16.25 20V21.25A0.75 0.75 0 0 1 15.5 22H14.5A0.75 0.75 0 0 1 13.75 21.25V20H10.25V21.25A0.75 0.75 0 0 1 9.5 22H8.5A0.75 0.75 0 0 1 7.75 21.25V20A1 1 0 0 1 7 19V12.75A2 2 0 0 1 9 10.75Z' +
      'M8.5 12.75H15.5V16H8.5Z' +
      'M10 17.75A0.9 0.9 0 1 1 8.2 17.75A0.9 0.9 0 1 1 10 17.75Z' +
      'M15.8 17.75A0.9 0.9 0 1 1 14 17.75A0.9 0.9 0 1 1 15.8 17.75Z',
  },
  aeropuerto: {
    id: 'aeropuerto',
    group: 'lugar',
    label: 'Aeropuerto',
    use: 'Aeropuerto Carriel Sur: su pin, su ficha y su paradero de micros.',
    reference: 'ISO 7001 PI TF 001 (aeropuerto, avión visto desde arriba)',
    fill:
      'M19.64 4.36C20.32 5.05 19.87 6.12 19.1 6.88L15.05 10.93L17.88 20.63L16.51 22L12.08 13.91L8.11 17.88L8.64 21.16L7.57 22.23L5.43 18.57L1.77 16.43L2.84 15.36L6.12 15.89L10.09 11.92L2 7.49L3.37 6.12L13.07 8.95L17.12 4.9C17.88 4.13 18.95 3.68 19.64 4.36Z',
  },
  red: {
    id: 'red',
    group: 'lugar',
    label: 'Toda la red',
    use: 'Todas las líneas a la vez: la puerta «Toda la red» del mapa vacío. El plano de la ciudad con sus líneas en blanco, que se juntan en el centro.',
    reference: 'Planos esquemáticos de red (líneas a 45° y nudo de combinación)',
    fill:
      'M2.5 6.5H7.91L10.11 8.7A3.8 3.8 0 0 1 13.89 8.7L19.79 2.79A3 3 0 0 0 18.5 2.5H5.5A3 3 0 0 0 2.5 5.5Z' +
      'M21.21 4.21L15.3 10.11A3.8 3.8 0 0 1 15.3 13.89L21.21 19.79A3 3 0 0 0 21.5 18.5V5.5A3 3 0 0 0 21.21 4.21Z' +
      'M19.79 21.21L13.89 15.3A3.8 3.8 0 0 1 10.11 15.3L8.5 16.91V21.5H18.5A3 3 0 0 0 19.79 21.21Z' +
      'M2.5 8.5H7.09L8.7 10.11A3.8 3.8 0 0 0 8.7 13.89L6.5 16.09V21.5H5.5A3 3 0 0 1 2.5 18.5Z' +
      'M14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12Z',
  },
  tarjeta: {
    id: 'tarjeta',
    group: 'pago',
    label: 'Tarjeta',
    use: 'Pago electrónico con tarjeta BusApp: tarifas y herramienta de saldo.',
    reference: 'ISO 7001 PI PF 010 (venta de pasajes), en versión tarjeta',
    fill:
      'M4.5 4.5H19.5A2.5 2.5 0 0 1 22 7V17A2.5 2.5 0 0 1 19.5 19.5H4.5A2.5 2.5 0 0 1 2 17V7A2.5 2.5 0 0 1 4.5 4.5Z' +
      'M5.75 8H9.75A0.75 0.75 0 0 1 10.5 8.75V11.25A0.75 0.75 0 0 1 9.75 12H5.75A0.75 0.75 0 0 1 5 11.25V8.75A0.75 0.75 0 0 1 5.75 8Z' +
      'M5 15H13V16.5H5Z' +
      'M15 15H19V16.5H15Z',
  },
  recarga: {
    id: 'recarga',
    group: 'pago',
    label: 'Punto de recarga',
    use: 'Comercios y centros de atención de BusApp: capa del mapa y su ficha.',
    reference: 'Tarjeta con signo más (sin norma propia)',
    fill:
      'M4 3.5H17A2 2 0 0 1 19 5.5V10.32A6.5 6.5 0 0 0 10.5 17H4A2 2 0 0 1 2 15V5.5A2 2 0 0 1 4 3.5Z' +
      'M5.25 6.5H8.75A0.75 0.75 0 0 1 9.5 7.25V9.25A0.75 0.75 0 0 1 8.75 10H5.25A0.75 0.75 0 0 1 4.5 9.25V7.25A0.75 0.75 0 0 1 5.25 6.5Z' +
      'M22.5 17A5 5 0 1 1 12.5 17A5 5 0 1 1 22.5 17Z' +
      'M16.6 14H18.4V16.1H20.5V17.9H18.4V20H16.6V17.9H14.5V16.1H16.6Z',
  },
  efectivo: {
    id: 'efectivo',
    group: 'pago',
    label: 'Efectivo',
    use: 'Pago en efectivo (marcha blanca de BusApp): tarifas.',
    reference: 'Billete (sin norma propia)',
    fill:
      'M3.5 6H20.5A1.5 1.5 0 0 1 22 7.5V16.5A1.5 1.5 0 0 1 20.5 18H3.5A1.5 1.5 0 0 1 2 16.5V7.5A1.5 1.5 0 0 1 3.5 6Z' +
      'M6 8A2 2 0 0 1 4 10V14A2 2 0 0 1 6 16H18A2 2 0 0 1 20 14V10A2 2 0 0 1 18 8Z' +
      'M14.75 12A2.75 2.75 0 1 1 9.25 12A2.75 2.75 0 1 1 14.75 12Z',
  },
  electrica: {
    id: 'electrica',
    group: 'atributo',
    label: 'Micro eléctrica',
    use: 'Micro eléctrica según la fuente en vivo: esquina de la micro en el mapa, llegadas del paradero, tooltip y leyenda.',
    reference: 'Rayo de los atributos del bus del manual DTPM 2024',
    fill: 'M14 1.5L4.5 13.5H11L9.75 22.5L19.5 10.25H13Z',
  },
  'en-vivo': {
    id: 'en-vivo',
    group: 'dato',
    label: 'En vivo',
    use: 'Dato del GPS al día (menos de 2 min): llegadas, micros con GPS y Seguir un paradero.',
    reference: 'Ondas de transmisión (sin norma propia)',
    fill: 'M14.25 12A2.25 2.25 0 1 1 9.75 12A2.25 2.25 0 1 1 14.25 12Z',
    stroke: 'M8.1 8.1A5.5 5.5 0 0 0 8.1 15.9M15.9 8.1A5.5 5.5 0 0 1 15.9 15.9M5 5A9.9 9.9 0 0 0 5 19M19 5A9.9 9.9 0 0 1 19 19',
  },
  'dato-viejo': {
    id: 'dato-viejo',
    group: 'dato',
    label: 'Dato viejo',
    use: 'Último dato del GPS con más de 2 min: la señal se cortó.',
    reference: 'En vivo sin la onda exterior y con el centro hueco',
    stroke: 'M13.25 12A1.25 1.25 0 1 1 10.75 12A1.25 1.25 0 1 1 13.25 12ZM8.1 8.1A5.5 5.5 0 0 0 8.1 15.9M15.9 8.1A5.5 5.5 0 0 1 15.9 15.9',
  },
  horario: {
    id: 'horario',
    group: 'dato',
    label: 'Según horario',
    use: 'Estimación según el programa o el itinerario, nunca GPS.',
    reference: 'Reloj (sin norma propia)',
    stroke: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 6.75V12L15.5 14.25',
  },
  desvio: {
    id: 'desvio',
    group: 'aviso',
    label: 'Desvío',
    use: 'Micros que dejan su recorrido y se saltan paraderos: ficha de avisos, notas de línea y de paradero.',
    reference: 'Flecha de desvío de las señales de obras (sin norma propia)',
    // Los dos puntos son los paraderos por donde siguen de largo.
    fill: 'M6.75 8A1.75 1.75 0 1 1 3.25 8A1.75 1.75 0 1 1 6.75 8ZM6.75 3.5A1.75 1.75 0 1 1 3.25 3.5A1.75 1.75 0 1 1 6.75 3.5Z',
    stroke: 'M5 21.5V18C5 15.8 6.8 14.5 9 14.5H15C17.2 14.5 19 13.2 19 11V3.25M16 6L19 3L22 6',
  },
  taco: {
    id: 'taco',
    group: 'aviso',
    label: 'Taco',
    use: 'Taco fuera de lo común: ficha de avisos, notas de línea y de paradero.',
    reference: 'Señal de congestión de la Convención de Viena (A, 31), con dos autos',
    fill: carAt(1.75) + carAt(13),
  },
  'no-pasa': {
    id: 'no-pasa',
    group: 'aviso',
    label: 'No pasa',
    use: 'Línea que lleva mucho más que su intervalo común sin pasar: ficha de avisos, notas de línea y de paradero.',
    reference: 'La micro con la equis de lo que falta',
    fill:
      'M5 2H14A3 3 0 0 1 17 5V11.2A6.6 6.6 0 0 0 12.2 18.5H6.5V20.5A1 1 0 0 1 5.5 21.5H4.5A1 1 0 0 1 3.5 20.5V18.5A1.5 1.5 0 0 1 2 17V5A3 3 0 0 1 5 2Z' +
      'M5 3.5H14V5.5H5Z' +
      'M5 7H14A1 1 0 0 1 15 8V11.6A8 8 0 0 0 12.4 13.5H5A1 1 0 0 1 4 12.5V8A1 1 0 0 1 5 7Z' +
      'M6.75 16A1.25 1.25 0 1 1 4.25 16A1.25 1.25 0 1 1 6.75 16Z',
    stroke: 'M15.5 14.5L21.5 20.5M21.5 14.5L15.5 20.5',
  },
};

export const PICTOGRAM_IDS = Object.keys(PICTOGRAMS) as PictogramId[];

/** SVG completo de un pictograma (archivos de public/brand y muestras del manual). */
export function pictogramSvg(id: PictogramId, color = 'currentColor', size = PICTOGRAM_GRID): string {
  const p = PICTOGRAMS[id];
  const parts: string[] = [];
  if (p.fill) parts.push(`<path fill="${color}" fill-rule="evenodd" d="${p.fill}"/>`);
  if (p.stroke) {
    parts.push(
      `<path fill="none" stroke="${color}" stroke-width="${PICTOGRAM_STROKE}" stroke-linecap="round" stroke-linejoin="round" d="${p.stroke}"/>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PICTOGRAM_GRID} ${PICTOGRAM_GRID}" width="${size}" height="${size}">${parts.join('')}</svg>`;
}
