// Contrato de la interfaz que leen los smokes (smoke-services-browser.ts y
// smoke-visual.ts): nombres accesibles de la parte fija del visor (mapa,
// barra, fichas, controles) y los data-* que publican los componentes. Un
// renombre en la UI cambia este archivo en el mismo commit y los pasos que lo
// usan siguen iguales. Lo propio de un solo paso (el rótulo de un sentido, el
// texto de una ficha) queda en el paso. Son constantes, no page objects.

export const UI = {
  // Cabecera y barra
  search: 'Buscar recorrido o paradero',
  searchPlaceholder: 'Recorrido, paradero o lugar',
  searchClose: 'Cerrar buscador',
  sidebar: 'Recorridos',
  sidebarToggle: 'Mostrar u ocultar barra lateral',
  addToMap: 'Agregar al mapa',
  remove: 'Quitar',
  /** La estrella de la ficha de una línea o de un paradero (src/components/favorite-button.tsx). */
  favoriteSave: 'Guardar en favoritos',
  favoriteRemove: 'Quitar de favoritos',

  // Mapa
  layers: 'Capas del mapa',
  legendRegion: 'Leyenda del mapa',
  legendToggle: 'Leyenda',
  myLocation: 'Mostrar mi ubicación',
  mapCredits: 'Créditos del mapa',
  welcome: 'Cómo empezar',
  layerStops: 'Paraderos',
  layerFuture: 'Tramos futuros',
  layerRural: 'Buses rurales subsidiados',
  layerCoverage: 'Distancia al paradero',
  layerGreen: 'Áreas verdes',
  layerTraffic: 'Tráfico',
  layerSpeeds: 'Velocidad de las micros',
  layerFerias: 'Ferias libres',

  // «Ahora en el mapa» (la barra de las micros, una región con este nombre)
  microsMode: 'Ahora en el mapa',
  microsScope: 'Qué micros mostrar',
  microsStatus: 'Estado de las micros',
  scopeMine: 'Mis líneas',
  scopeNetwork: 'Toda la red',
  hideMicros: 'Ocultar micros',

  // Fichas
  close: 'Cerrar',
  expandPanel: 'Expandir panel',
  collapsePanel: 'Reducir panel',
  tabInfo: 'Info',
  tabRoute: 'Recorrido',
  tabSchedule: 'Horarios',
  direction: 'Sentido',
  directionBoth: 'Ambos',
  weekday: 'Día de la semana',
  retryLive: 'Reintentar ahora',

  // Planificador y lugares
  pickOrigin: 'Elegir origen',
  startHere: 'Salir desde aquí',
  goHere: 'Ir hasta aquí',
  backToPlanner: 'Volver a Planificador',
  followStop: 'Seguir',
  followingStop: 'Siguiendo',
  /** El paso de una micro en el pase («30Q a Higueras 13–16 min: ver el recorrido»): abre su recorrido. */
  plannerRouteSheet: ': ver el recorrido',
  cancel: 'Cancelar',

  // Tarjeta BusApp
  useCard: 'Usar esta tarjeta',
  checkBalance: 'Consultar saldo',
  rememberCard: 'Recordar en este equipo',

  // Wiki
  /** La lista del índice, su panel en el teléfono y los botones de la cabecera que lo abren o lo ocultan (src/wiki/wiki-index.tsx). */
  wikiIndex: 'Índice del wiki',
  wikiIndexClose: 'Cerrar índice',
  wikiSearch: 'Buscar en el wiki',
  wikiInfobox: 'Ficha',
} as const;

/** Diálogos de herramientas: el título visible lleva más texto que el nombre. */
export const UI_DIALOG = {
  planner: /Planificador/,
  dataQuality: /Calidad de datos/,
} as const;

/** Atributos que publican los componentes para los smokes. */
export const DATA = {
  surface: '[data-surface]',
  searchButton: '[data-search-button]',
  microsControl: '[data-micros-control]',
  gpsStatus: '[data-gps-status]',
  /** El mapa base vectorial (basemap-gl.ts); en el valor, las capas de área que lleva dentro: «coverage», «greenspace». */
  basemapAreas: '.leaflet-gl-layer[data-area-layers]',
  gpsLine: '[data-gps-line]',
  /** El estado de una fila del detalle por línea («5 con GPS», «no se pudo consultar»), en texto y sin pastilla. */
  gpsLineStatus: '[data-gps-line-status]',
  /** Fila de un recorrido en la barra: «true» si opera ahora, «false» si va con el punto de «Fuera de horario ahora». */
  routeOperating: '[data-operating]',
  /** Paraderos que calzan con lo buscado en la barra (cuántos, en el valor) y su «+N paraderos». */
  sidebarStops: '[data-sidebar-stops]',
  sidebarMoreStops: '[data-sidebar-more-stops]',
  /** El botón de la barra en la cabecera: adónde vuelve el foco al cerrarla en el teléfono. */
  sidebarToggle: '[data-sidebar-toggle]',
  nearbyCard: '[data-nearby-card]',
  stopIsland: '[data-stop-island]',
  /** Isla de «Ir» (trip-guide-island.tsx); la fase en el valor: locating, going, near, arrived, done…; la etapa en data-guide-stage. */
  guideIsland: '[data-guide-island]',
  /** Botón «Ir» del pase del planificador: «on» mientras guía esa opción. */
  plannerGo: '[data-planner-go]',
  /** Un paso del pase mientras «Ir» guía esa opción: «now» o «done». */
  guideStep: '[data-guide-step]',
  plannerTrip: '[data-planner-match]',
  plannerPass: '[data-planner-pass]',
  plannerNext: '[data-planner-next]',
  plannerTotal: '[data-planner-total]',
  plannerTransfer: '[data-planner-transfer]',
  plannerTimesNote: '[data-planner-times-note]',
  /** «Sobre estos datos» al pie del planificador (planner-about.tsx) y su enlace al artículo del wiki. */
  plannerAbout: '[data-about-data]',
  plannerArticle: '[data-planner-article]',
  plannerOpposite: '[data-planner-opposite]',
  /** Barra de tiempo, pasaje de la fila, etiquetas («Recomendada», «Llega antes»…), por qué la recomendada y pasaje del pase. */
  plannerBar: '[data-planner-bar]',
  plannerFare: '[data-planner-fare]',
  plannerLabel: '[data-planner-label]',
  plannerWhy: '[data-planner-why]',
  plannerPassFare: '[data-planner-pass-fare]',
  /** Un paso del pase (data-step: start, walk, board, wait, ride, change, alight, end). */
  plannerStep: '[data-planner-steps] [data-step]',
  /** El viaje abierto dibujado en el mapa (journey-layer.tsx); su caminata en data-planner-journey-walk (recta o calles). */
  plannerJourneyMap: '[data-planner-journey-map]',
  /** «Trazar la caminata por calles» del pase; el estado en el valor (straight, loading, streets, error). */
  plannerWalkTrace: '[data-planner-walk-trace]',
  /** El nombre de A o B: abre la búsqueda de ese punto. */
  plannerPointSearch: (target: 'a' | 'b') => `[data-planner-point-search="${target}"]`,
  pointSearchInput: '[data-point-search-input]',
  pointHit: (kind: 'stop' | 'place' | 'corner') => `[data-point-hit="${kind}"]`,
  /** Los filtros del planificador (cuándo, orden, pasaje, en qué líneas); «Cuándo» va en el valor; día y hora con «Salir a las» o «Llegar a las». */
  plannerWhen: '[data-planner-when]',
  plannerWhenDay: '[data-planner-when-day]',
  plannerWhenTime: '[data-planner-when-time]',
  /** Las líneas que van de A a B pero a esa hora no corren: sus insignias y el chip «no corre a esa hora». */
  plannerNotRunning: '[data-planner-not-running]',
  plannerLive: '[data-planner-live]',
  plannerPassLive: '[data-planner-pass-live]',
  plannerSkipping: '[data-planner-skipping]',
  /** Ir todo a pie (`JourneyPlan.onFoot`): «Todo a pie 18 min ~1,3 km» junto a las opciones o «Mejor todo a pie …» sin ninguna. */
  plannerOnFoot: '[data-planner-on-foot]',
  /** Ficha de lugar: paraderos cerca, recorridos que paran cerca y el pin del lugar en el mapa. */
  placeStops: '[data-place-stops]',
  placeRoutes: '[data-place-routes]',
  selectedPlace: '[data-selected-place]',
  /**
   * La lista de las líneas del paradero debajo de las llegadas en vivo:
   * «Más tarde» (data-stop-schedule="later") o, sin nada en vivo, «Próximas
   * pasadas» ("next"). La ficha del paradero no tiene pestañas.
   */
  stopLines: '[data-stop-schedule]',
  vehicleCanvas: 'canvas.vehicle-canvas',
  /** El mapa que keep-in-view.ts está por correr o corriendo (la sonda del mapa espera a que se vaya). */
  keepInView: '[data-keep-in-view]',
  /**
   * Los desvíos dibujados en el mapa (detour-layer.tsx): cuántos en el valor;
   * calles, paraderos saltados, ferias libres de hoy y avisos oficiales junto
   * a ellos en data-detour-streets, data-detour-stops, data-detour-ferias y
   * data-detour-notices.
   */
  detourMap: '[data-detour-map]',
  /** «Ver en el mapa» de un desvío o de un taco fuera de lo común, en la ficha de avisos y en las de línea y paradero. */
  detourShow: '[data-detour-show]',
  /** Los tacos fuera de lo común dibujados en el mapa (anomaly-layer.tsx): cuántos en el valor. */
  tacoMap: '[data-taco-map]',
  /** Notas de tacos fuera de lo común y sentidos que no pasan de la ficha de una línea y de un paradero (anomaly-notice.tsx). */
  routeAnomaly: '[data-route-anomaly]',
  stopAnomaly: '[data-stop-anomaly]',
  /** De dónde salen esas notas, en «Sobre estos datos» de la ficha de la línea. */
  routeAnomalyAbout: '[data-route-anomaly-about]',
  /** Nota de la ficha de avisos mientras la fuente no manda el GPS de la mayoría de las líneas. */
  gpsOutage: '[data-gps-outage]',
  /** Desvío del GPS junto a una feria libre de hoy (service-notice.tsx): el id de la feria en el valor. */
  gpsFeria: '[data-gps-feria]',
  /**
   * Desvío del GPS con aviso oficial de un corte o un evento (service-notice.tsx):
   * el id del aviso en el valor; fuera del resumen plegable es el enlace a su ficha.
   */
  gpsNotice: '[data-gps-notice]',
  /**
   * El tramo de un desvío dibujado en su aviso (detour-parts.tsx): cuántos
   * paraderos se salta en el valor; una fila por paradero (data-strip-row
   * "end" o "skipped") con lo que oye un lector de pantalla en `.sr-only`.
   */
  detourStrip: '[data-detour-strip]',
  /** Etiqueta del resumen de los desvíos del GPS en la ficha de avisos: «aviso», «feria», «habitual», «repite» o «nuevo» en el valor. */
  gpsCause: '[data-gps-cause]',
  /** Diez marcas junto a «N de cada 10 micros se desvían» (detour-parts.tsx): N en el valor, N marcas en ámbar. */
  tenthsMeter: '[data-tenths-meter]',
  /** Taco fuera de lo común junto a una feria libre de hoy (anomaly-notice.tsx). */
  tacoFeria: '[data-taco-feria]',
  /** Taco fuera de lo común junto a un corte o un evento con aviso oficial (anomaly-notice.tsx): el enlace a su ficha, con su id en el valor. */
  tacoNotice: '[data-taco-notice]',
  /** Pin de una feria libre de hoy en la capa «Ferias libres» (ferias-layer.tsx); la leyenda lleva el mismo. */
  feriaPin: '[data-feria-pin]',
  /** Nota «Ninguna micro con GPS ahora» de la ficha de una línea (gps-alert-note.tsx): sus sentidos en el valor («0 1»). */
  routeNoGps: '[data-route-no-gps]',
  /** De dónde sale esa nota, en «Sobre estos datos» de la ficha. */
  routeNoGpsAbout: '[data-route-no-gps-about]',
} as const;
