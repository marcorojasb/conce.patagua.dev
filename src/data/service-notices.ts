// Avisos de servicio: desvíos y cortes que cambian por dónde pasan las micros
// por unas horas o días. Curados a mano, cada uno con su fuente oficial (o la
// prensa que la cita) y lo que el GPS comprobó: una línea entra a `lines` y un
// paradero a `skippedStops` solo si el GPS la vio desviarse ese día (pasadas
// por el paradero en el recolector de velocidad y micros en vivo de
// /api/route-vehicles), no porque el anuncio la nombre. Lo anunciado que el
// GPS no mostró va en `announcedDetours` sin líneas.
//
// El visor muestra un aviso entre `start` y `hideAfter` (src/lib/service-notices.ts):
// en el mapa, en la ficha de cada línea desviada y en la de cada paradero
// por donde no pasa. Fuera de esa ventana no se ve, así que un aviso vencido
// puede quedarse aquí como registro.

/** Un desvío comprobado: las líneas (por su servicio en la fuente en vivo) y los paraderos por donde hoy no pasan. */
export interface ServiceDetour {
  /** Qué micros: «Hacia el centro por Lientur». */
  label: string;
  /** Por dónde van: «Por Freire y Paicaví, en vez de Lientur y O'Higgins». */
  via: string;
  /** Servicios de la fuente en vivo («14U», «70I»), como en src/data/airport.ts: el visor les busca línea y sentido. */
  lines: readonly string[];
  /** Paraderos del GTFS (id del visor) por donde esas líneas hoy no pasan. */
  skippedStops: readonly string[];
  /** Lo que comprobó el GPS, en una frase. */
  evidence: string;
}

/** Un desvío del anuncio oficial que el GPS no mostró (o no se pudo comprobar): va sin líneas. */
export interface AnnouncedDetour {
  label: string;
  via: string;
}

export interface ServiceNoticeSource {
  label: string;
  url: string;
}

export interface ServiceNotice {
  id: string;
  /** Título corto, para la tarjeta del mapa y las fichas. */
  title: string;
  /** Por qué: «Peregrinación al cerro La Virgen por la Inmaculada Concepción». */
  reason: string;
  /** Lo que cambia para quien viaja, en una frase corta (la tarjeta del mapa). */
  summary: string;
  /** Inicio y fin anunciados (ISO con la zona de Chile). */
  start: string;
  end: string;
  /** El fin es «al menos»: el anuncio dice «hasta, al menos, las 21:00». */
  endAtLeast?: boolean;
  /** Hasta cuándo se muestra (un rato después del fin anunciado, por si se alarga). */
  hideAfter: string;
  /** Calles cortadas, como las anunció la autoridad. */
  closures: readonly string[];
  detours: readonly ServiceDetour[];
  announcedDetours: readonly AnnouncedDetour[];
  /** Cuándo se comprobó con el GPS (ISO). */
  checkedAt: string;
  sources: readonly ServiceNoticeSource[];
}

export const SERVICE_NOTICES: readonly ServiceNotice[] = [
  {
    id: 'cerro-la-virgen-2026',
    title: 'Desvíos por el cerro La Virgen',
    reason: 'Peregrinación al cerro La Virgen por el día de la Inmaculada Concepción',
    summary: '28 líneas que bajan por Lientur hacia el centro van por Freire y Paicaví.',
    start: '2026-12-07T20:00:00-03:00',
    end: '2026-12-08T21:00:00-03:00',
    endAtLeast: true,
    hideAfter: '2026-12-08T23:00:00-03:00',
    closures: [
      'Barros Arana, entre Janequeo y Lientur',
      "Lautaro, Galvarino, Ainavillo y Lientur, entre Freire y O'Higgins",
      'Urrutia Manzano, Mac-Iver y Nonguén, desde Roosevelt hasta el final',
      'Roosevelt, entre Barros Arana y Galvarino: solo hacia el centro',
    ],
    detours: [
      {
        label: 'Hacia el centro por Lientur',
        via: "Por Freire y Paicaví, en vez de Lientur, Barros Arana y O'Higgins",
        // Pasadas por Lientur esq. Barros Arana y O'Higgins esq. Janequeo el
        // 8-12-2026 hasta las 10:00: 0 micros de cada una (el lunes 7, de 9 a
        // 51 por línea). En vivo a las 10:20, sus micros iban por Freire hacia
        // Paicaví, a ~250 m de su trazado. La 30Z (fuera del GTFS) también.
        lines: [
          '14U', '17C', '17W', '17X', '18Y', '21B', '22C', '22D', '24F', '30Q', '30R', '31D', '32E', '32J',
          '43T', '50P', '56O', '62M', '62N', '63B', '63H', '70I', '70J', '70K', '72J', '72K', '90J', '90X',
        ],
        skippedStops: ['gtfs-stop-39600', 'gtfs-stop-37496', 'gtfs-stop-45064'],
        evidence:
          "Hasta las 10:00 de hoy ninguna micro de estas líneas pasó por Lientur esq. Barros Arana ni por O'Higgins esq. Janequeo (el lunes, de 9 a 51 por línea); en vivo bajaban por Freire hacia Paicaví.",
      },
    ],
    announcedDetours: [
      { label: 'Hacia el nororiente por Chacabuco', via: 'Por Chacabuco hasta Janequeo, y luego Maipú' },
      { label: 'Hacia el nororiente por San Martín', via: 'Por San Martín hasta Janequeo, y luego Maipú' },
    ],
    checkedAt: '2026-12-08T10:20:00-03:00',
    sources: [
      {
        label: 'Municipalidad de Concepción, en BioBioChile',
        url: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/12/07/municipio-de-concepcion-anuncia-cortes-de-transito-por-peregrinacion-al-cerro-la-virgen.shtml',
      },
      {
        label: 'Diario Concepción',
        url: 'https://www.diarioconcepcion.cl/ciudad/2026/12/07/inmaculada-concepcion-cortes-transito.html',
      },
    ],
  },
];
