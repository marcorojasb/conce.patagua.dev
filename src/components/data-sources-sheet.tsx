import { useMemo } from 'react';
import { Database, ExternalLink } from 'lucide-react';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { Notice } from '@/components/ui/notice';
import { SectionLabel } from '@/components/ui/section-label';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { GTFS_CONCEPCION_SOURCE, GTFS_STOPS } from '@/data/gtfs-concepcion.generated';
import { BUSAPP_RECHARGE_POINTS, BUSAPP_SERVICE_CENTERS, BUSAPP_SOURCE } from '@/data/busapp-points.generated';
import { FUTURE_PROJECTS } from '@/data/future-projects';
import { HEALTH_PLACES, HEALTH_SOURCE } from '@/data/health.generated';
import { OFFICIAL_SCHOOLS, SCHOOL_DIRECTORY_SOURCE } from '@/data/school-directory.generated';
import { DTPR_TENDERS_URL, RURAL_SERVICES } from '@/data/rural-services';
import { TERMINALS } from '@/data/terminals.generated';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { NETWORK_COPY_DATE, NETWORK_SINCE } from '@/data/bus-feeds';
import type { DataSourcesSheetProps } from '@/types/ui-contracts';

interface Source {
  title: string;
  detail: string;
  link?: { href: string; label: string };
  license?: string | { name: string; href: string };
  count?: string;
}

// Los conteos se calculan al renderizar, no al importar: `ROUTES` se muta
// in-place cuando aterriza el chunk lazy de micros, así que un const de módulo
// quedaría congelado con los 6 recorridos del primer paint.
function buildSources(): Source[] {
  const microCount = ROUTES.filter((r) => r.type === 'micro').length;
  const biotrenCount = ROUTES.filter((r) => r.type === 'biotren').length;
  const gtfs = GTFS_CONCEPCION_SOURCE;
  const programExpired = new Date().toISOString().slice(0, 10) > (gtfs.program.feedEndDate ?? '');
  const withoutProgram = gtfs.withoutProgram.join(', ');

  return [
    {
      title: 'GTFS de la app Transapp · red vigente (copia fija)',
      detail:
        `Líneas, recorridos, paraderos y horario de servicio de cada sentido por tipo de día (hábil, sábado y domingo o festivo), del GTFS que publica la app Transapp de la DTPR, con la red vigente desde el ${NETWORK_SINCE}. ` +
        `El visor guarda una copia fija (la del ${NETWORK_COPY_DATE}) y la usa tal cual: no la consulta en vivo y se cambia a mano cuando Transapp publica otra. ` +
        'Ese GTFS no trae salidas ni frecuencias, solo el horario de servicio. Trae las líneas que el GTFS de 2025 de la DTPR no tiene (' +
        `${withoutProgram}) y los paraderos donde para hoy cada línea. El visor junta cada ida con su regreso en un recorrido (las nuevas, por sus cabeceras), le suma a la 201 los paraderos de sus buses con acceso universal (201 AU) y deja el destino del GTFS de la DTPR donde el sentido termina en el mismo lugar (Transapp le pone a veces el del otro sentido). Los trazados se simplifican (~3 m).`,
      count: `${microCount.toLocaleString('es-CL')} recorridos · ${GTFS_STOPS.length.toLocaleString('es-CL')} paraderos`,
      license: 'Transapp no declara licencia de datos',
    },
    {
      title: 'GTFS oficial Gran Concepción · DTPR (frecuencia)',
      detail:
        `Programa oficial de buses que publica la División de Transporte Público Regional (DTPR, Ministerio de Transportes) en dtpr.gob.cl, versión «${gtfs.program.feedVersion}», calendario declarado del ${formatIsoDate(gtfs.program.feedStartDate ?? '')} al ${formatIsoDate(gtfs.program.feedEndDate ?? '')}` +
        (programExpired ? ' (ya venció: es la última publicación oficial).' : '.') +
        ' Es la red de 2025: el visor toma de ahí solo cada cuánto sale cada sentido y cuánto dura el viaje a cada hora, y reparte esas salidas en el horario de servicio de Transapp (la duración, ajustada al largo del recorrido nuevo). Es un programa a intervalo fijo, no un itinerario, así que el visor muestra su frecuencia y su ventana y no cuenta salidas. Las líneas que no estaban en 2025 quedan sin frecuencia. La 302 y la 304 (Lota), que Transapp no trae, salen enteras de aquí. Un proceso diario revisa el archivo y, si cambió, abre una solicitud de cambios que se publica al aprobarla.',
      link: { href: gtfs.program.url, label: 'granconcepcion.zip (dtpr.gob.cl)' },
      license: 'La DTPR no declara licencia de datos · información pública del Estado',
    },
    {
      title: 'GPS en vivo · fuente de la app Transapp (no oficial)',
      detail:
        'Dos consultas, ambas por la intermediaria del visor y nunca desde tu navegador directo a la fuente: al abrir un paradero, sus llegadas (/api/stop-arrivals: línea, sentido, minutos, posición GPS, patente y distancia en línea recta, no por la ruta) y el GPS de todas las líneas que pasan por él (/api/route-vehicles), para sumar las micros que vienen y la lista de la app no trae; y con "Micros en el mapa: GPS en vivo", la posición de las micros de todas tus líneas (/api/route-vehicles, en consultas de hasta 45 sentidos, cada 30 s mientras la pestaña está a la vista). No es un feed oficial ni documentado: puede caerse o responder vacío, y hay líneas que a ratos no transmiten; el mapa lo dice ("sin GPS ahora") y nunca lo rellena con estimaciones. Biotrén y 302/304 no se siguen. La intermediaria guarda 25 s cada paradero y 20 s cada sentido; no tiene tope propio de consultas y solo deja de consultar la fuente un rato si ella las rechaza. Una llegada vale 10 min mostrando su edad; una posición en el mapa, 5 min, y desde los 2 min se marca como vieja. En la ficha del paradero, los minutos y la distancia de cada micro que el GPS ve venir los calcula el visor con ese GPS y la velocidad medida en la última hora, esté o no en la lista de la app (la que no está va marcada «no la anuncia la app»); sin velocidad medida, la de la lista queda con los minutos de la app y la que no está, con su distancia. Como el GPS llega con casi un minuto de atraso, en el mapa cada micro avanza desde donde reportó a la velocidad medida de sus tramos en la última hora (ver Velocidad de las micros), con una estela de guiones desde el punto del reporte; esa posición es estimada y el tooltip lo dice. Una micro que no reportó no aparece. La ficha de una línea dice "Ninguna micro con GPS ahora" cuando la app avisa en casi todos los paraderos de un sentido que no está enviando información en tiempo real y no anuncia ninguna micro suya con GPS: un servicio propio del visor junta esos avisos de todos los paraderos cada 5 min (/api/gps-alerts).',
      count: 'Mismos códigos de paradero y nombres de servicio que el GTFS de Transapp · sin 302/304',
      license: 'Fuente no oficial · sin licencia de datos publicada',
    },
    {
      title: 'Micros según el programa (estimación, no GPS)',
      detail:
        'Con "Micros en el mapa: Horario" el visor proyecta dónde DEBERÍA estar cada bus o tren según el programa: para los buses (interurbanos incluidos), las salidas que arma con el horario de servicio de Transapp y la frecuencia del GTFS de la DTPR (las líneas sin frecuencia no aparecen) e itinerarios oficiales de EFE para el Biotrén. Es una estimación: atrasos, cancelaciones y desvíos no se ven. En la calle puede haber otra cantidad de micros, casi siempre menos: de día, con toda la red, el programa pone más micros urbanas que las 1.894 inscritas en el perímetro. En las líneas con flota oficial conocida (201, Tomé, 11, 63 y 80) se ralean las salidas del programa para no dibujar más micros que buses; la 201 usa de lunes a viernes la lista de venta del operador. Van redondas y planas, con aro blanco; las micros con GPS, cuadradas con anillo verde, y las dos nunca se dibujan juntas.',
      count: 'Calculado en el navegador cada 1 s desde el programa (raleado según la flota donde se conoce)',
      license: 'Capa derivada · GTFS de Transapp y de la DTPR + itinerarios EFE + salidas a la venta de la 201',
    },
    {
      title: 'EFE · itinerarios del Biotrén',
      detail:
        'Horario de cada tren de L1 (Hualqui ↔ Mercado Talcahuano) y L2 (Coronel ↔ Concepción), transcrito tren por tren desde los itinerarios oficiales vigentes desde el 15 jul 2026 (lunes a viernes, sábado y domingo). El itinerario no dice nada de los feriados: según EFE Sur el Biotrén no corre, así que la L2 queda sin trenes y la L1 solo con los Tren Laja–Talcahuano del domingo (BioBioChile, 17 sep 2025; Sabes.cl, 13 sep 2024). EFE no publica GTFS. También vienen de EFE el orden y los nombres oficiales de las 25 estaciones (12 en L1 y 14 en L2, con Concepción compartida).',
      count: 'Día hábil: L1 37 trenes · L2 104 trenes (de cabecera a cabecera)',
      link: { href: 'https://www.efe.cl/itinerario-biotren/', label: 'efe.cl/itinerario-biotren' },
    },
    {
      title: 'Transportes Santa Juana · salidas de la 201',
      detail:
        'Lista de salidas a la venta que publica el operador en kupos.cl para el día de la consulta, leída el miércoles 25 nov 2026 (53 desde Santa Juana y 60 desde Concepción), el sábado 5 dic 2026 (33 y 34), el domingo 6 dic 2026 (20 y 21) y el martes festivo 8 dic 2026 (las del domingo). El visor la usa todos los días para la 201 en vez del programa del GTFS; en festivo, la del domingo. No dice qué salidas hacen los buses con acceso universal.',
      link: { href: 'https://kupos.cl/en/bus/tickets/concepcion/santa-juana', label: 'kupos.cl' },
    },
    {
      title: 'BusApp · centros de atención y puntos de recarga',
      detail:
        `Capa "Recarga BusApp": dónde comprar y cargar la tarjeta del pago electrónico de las micros (marcha blanca desde el 1 dic 2026, solo electrónico desde el 1 mar 2027). Sale de la API pública del buscador "Dónde recargar" de mibusapp.cl (BusApp, Busmatick), revisada cada noche. El visor guarda solo la dirección, la posición y si el comercio vende la tarjeta: no guarda el nombre del local, porque muchos están a nombre de una persona. Descarta los que caen fuera del Gran Concepción (${BUSAPP_SOURCE.outsideRegion}) y junta los locales dados de alta dos veces (${BUSAPP_SOURCE.mergedDuplicates}). No es un dato abierto con licencia declarada.`,
      count: `${BUSAPP_SERVICE_CENTERS.length} centros de atención · ${BUSAPP_RECHARGE_POINTS.length.toLocaleString('es-CL')} comercios (${BUSAPP_RECHARGE_POINTS.filter((p) => p.sellsCard).length} venden la tarjeta) · leído el ${formatIsoDate(chileDate(new Date(BUSAPP_SOURCE.fetchedAt)))}`,
      link: { href: BUSAPP_SOURCE.page, label: 'mibusapp.cl · Dónde recargar' },
      license: 'Información pública del operador · sin licencia de datos declarada',
    },
    {
      title: 'Minsal · establecimientos de salud',
      detail:
        `Capa "Salud": hospitales y clínicas, urgencias de atención primaria (SAPU y SAR) y atención primaria (CESFAM, CECOSF y postas rurales) en funcionamiento, del listado oficial de establecimientos de salud del Minsal (versión ${HEALTH_SOURCE.version}) que publica el geoportal de la IDE de Chile. Se revisa cada noche y toma la versión más reciente. Quedan fuera laboratorios, vacunatorios, diálisis, centros dentales y el hospital penitenciario: la capa es para saber adónde ir a atenderse.`,
      count: `${HEALTH_PLACES.filter((p) => p.kind === 'hospital').length} hospitales y clínicas · ${HEALTH_PLACES.filter((p) => p.kind === 'urgency').length} urgencias · ${HEALTH_PLACES.filter((p) => p.kind === 'primary').length} de atención primaria`,
      link: { href: HEALTH_SOURCE.catalog, label: 'minsal.cl · catálogo de geodatos' },
      license: 'Información pública del Minsal · sin licencia de datos declarada en el servicio',
    },
    {
      title: 'Mineduc · directorio oficial de establecimientos',
      detail:
        `Colegios de la capa "Educación": los establecimientos con reconocimiento oficial en funcionamiento y con matrícula, del Directorio Oficial de Establecimientos Educacionales ${SCHOOL_DIRECTORY_SOURCE.year} que publica el Mineduc en datos abiertos, con su dependencia (municipal, SLEP, particular subvencionado o pagado), matrícula y niveles. Se revisa cada noche y toma el directorio del año más reciente. Los jardines infantiles, institutos y universidades de la capa siguen saliendo de OpenStreetMap.`,
      count: `${OFFICIAL_SCHOOLS.length} colegios · ${OFFICIAL_SCHOOLS.reduce((sum, s) => sum + s.enrollment, 0).toLocaleString('es-CL')} estudiantes`,
      link: { href: SCHOOL_DIRECTORY_SOURCE.page, label: 'datosabiertos.mineduc.cl' },
      license: 'Datos abiertos del Mineduc · sin licencia de datos declarada en la página',
    },
    {
      title: 'Tramos futuros · proyectos con respaldo oficial',
      detail:
        'Capa "Tramos futuros": proyectos de transporte del Gran Concepción que todavía no existen pero tienen un respaldo oficial verificable, leído en la fuente primaria: un acto (licitación publicada en el Diario Oficial, adjudicación, contrato, decreto, RS o RCA) o un documento del organismo sin número de acto a la vista, y la ficha dice cuál de los dos es. La prensa, citada como tal, solo aporta cifras y plazos que dice el organismo o un vocero con nombre; X y las redes no son fuente. Cada ficha trae el acto o documento, las fuentes con su fecha, el día en que se verificó y de dónde sale el dibujo: un trazado oficial publicado, la faja en OpenStreetMap o un dibujo aproximado. Las estaciones solo van al mapa con una ubicación respaldada.',
      count: `${FUTURE_PROJECTS.length.toLocaleString('es-CL')} ${FUTURE_PROJECTS.length === 1 ? 'proyecto' : 'proyectos'}`,
      license: 'Organismos y prensa citados en cada ficha · trazados de OSM bajo ODbL',
    },
    {
      title: 'Buses rurales subsidiados · licitaciones de la DTPR',
      detail:
        'Capa "Buses rurales subsidiados": los servicios rurales que el MTT licita en la provincia de Concepción, que no están en el GTFS. Localidades, salidas por día y tarifas máximas salen de las bases de cada licitación (anexo 4) y el operador y el subsidio, del decreto de adjudicación, todo leído en el portal de licitaciones de la DTPR; son el mínimo del contrato, no un horario publicado por el operador. Cuando el operador es una persona natural la ficha dice «Persona natural» y cita el decreto, sin el nombre. Las bases nombran localidades, no paraderos: el trazado sigue los caminos de OpenStreetMap entre ellas y es aproximado, salvo donde OSM ya tiene el recorrido.',
      count: `${RURAL_SERVICES.length} servicios`,
      link: { href: DTPR_TENDERS_URL, label: 'DTPR · Consulta de licitaciones' },
      license: 'Información pública de la DTPR · trazados de OSM bajo ODbL',
    },
    {
      title: 'OpenStreetMap · Overpass API',
      detail:
        'Estaciones y vía del Biotrén (railway=station + railway=rail + operator=EFE), terminales (amenity=bus_station), puntos de interés urbanos, ciclovías, áreas verdes, y jardines, institutos y universidades de la capa Educación. La capa Distancia al paradero mide los metros caminando por la red de calles, pasajes, veredas y escaleras de OSM (sin autopistas ni accesos privados) hasta el paradero o la estación más cercana; se rehace cuando cambian los paraderos o cada 30 días. Los corredores a Florida y Yumbel, que no tienen GTFS, se dibujan por los caminos de OSM entre su salida en Concepción y su llegada (trazado aproximado), y los trazados de referencia de los tramos futuros salen de OSM: la vía del ramal Concepción–Curanilahue para la extensión del Biotrén a Lota y el eje de la Ruta 160 para su corredor de buses.',
      count: `${biotrenCount} líneas Biotrén · ${TERMINALS.length} terminales`,
      link: { href: 'https://www.openstreetmap.org/about', label: 'openstreetmap.org' },
      license: 'Open Database License (ODbL)',
    },
    {
      title: 'OpenFreeMap · mapa base vectorial',
      detail:
        'Teselas vectoriales del mapa base (esquema OpenMapTiles, hechas con datos de OpenStreetMap y renovadas cada semana), dibujadas en el navegador con MapLibre GL y un estilo propio en gris, claro u oscuro según el tema: calles, barrios, agua, parques y edificios, nítidos hasta el zoom 19. Sin clave ni cuota.',
      link: { href: 'https://openfreemap.org/', label: 'openfreemap.org' },
      license: 'OpenFreeMap © OpenMapTiles · datos © OpenStreetMap (ODbL)',
    },
    {
      title: 'TomTom · tráfico',
      detail:
        'La capa Tráfico, apagada de entrada: teselas de flujo de TomTom con la velocidad de cada calle comparada con la de cuando está libre. El visor pinta solo las calles más lentas que lo normal y las cortadas, desde el zoom 11 y en el Gran Concepción, y las vuelve a pedir cada 5 minutos. Las pide el servidor del visor con su clave; no se guardan ni se reparten entre visitantes.',
      link: { href: 'https://www.tomtom.com/', label: 'tomtom.com' },
      license: { name: 'Términos de TomTom para usuarios finales', href: 'https://www.tomtom.com/legal/third-party-product-terms/' },
    },
    {
      title: 'Velocidad de las micros (medición propia)',
      detail:
        'La capa Velocidad de las micros, apagada de entrada: un servicio propio del visor sigue sin pausa el GPS de todas las líneas (la misma fuente de las micros en vivo; cada 30 s las que tienen micros) y mide cuánto tardan entre paraderos y cuánto se quedan en cada uno. Cada 5 minutos rehace la velocidad de cada tramo con la última hora, y lo de los últimos 15 a 30 minutos pesa más donde pasaron varias micros, para seguir rápido los cambios del taco. El mapa la muestra por tramo, con línea cortada si lo midió una sola micro. Con GPS en vivo, las mismas velocidades hacen avanzar cada micro desde su último reporte y dan los minutos de las que vienen a un paradero. Solo se publican km/h, cuántas micros midieron cada tramo y cuánto duran las paradas en cada paradero: nunca patentes ni posiciones.',
    },
    {
      title: 'Tacos fuera de lo común y líneas que no pasan (medición propia)',
      detail:
        'El mismo servicio propio suma una vez al día lo normal de cada tramo y de cada línea con lo que midió el GPS los días anteriores, por tipo de día y franja de 15 minutos, y cada 5 minutos compara lo de ahora con eso. Un taco fuera de lo común es un trecho de tramos seguidos donde al menos tres micros fueron a 70 % o menos de lo común y la mediana de todas queda muy por debajo de lo que cambia ese tramo de un día a otro y de una micro a otra. Una línea no pasa cuando tiene micros con GPS, pero ninguna cruza la mitad de su recorrido en mucho más que su intervalo común. Si la mayoría de las líneas que a esa hora suelen tener micros con GPS no tiene ninguna, el aviso es que falta el GPS, sin nombrarlas una por una. Cada cosa se dice solo si ya se cumplía 5 minutos antes y se quita sola cuando deja de cumplirse. Salen en el aviso del mapa y en las fichas de línea y de paradero; los tacos se dibujan en el mapa con esas fichas abiertas o con la capa Velocidad de las micros. Se publican solo trechos por sus paraderos, líneas por su código y sentido, y cuentas: nunca patentes ni posiciones (/api/anomalies).',
    },
    {
      title: 'Paraderos por donde no pasan (medición propia)',
      detail:
        'El mismo servicio propio mira cada noche el día anterior: por línea, sentido y paradero, cuántas micros distintas pasaron por el paradero (o a menos de 50 m) y cuántas, con el GPS cada 30 s, se fueron por otra calle entre el paradero de antes y el de después (dos reportes o más a más de 60 m del recorrido, por fuera del paradero). Un día cuenta «por otra calle» si lo hicieron 2 micros o más y pasaron como mucho 1 de cada 5. El paradero sale en su ficha y en la de la línea, y el planificador no sube ni baja ahí, si el último día con datos fue así, con 2 días o más y 3 micros o más en los últimos 7 días con datos; se quita solo el primer día en que vuelven a pasar. Se publican solo la línea, el sentido, el paradero y cuántos días y micros: nunca patentes ni posiciones.',
    },
    {
      title: 'Error de los minutos de la app (medición propia)',
      detail:
        'El mismo servicio propio junta cada día lo que la app anunció para cada micro con GPS (en todos los paraderos, una ronda de cada tres) con el paso real de esa misma micro por el paradero, y mide, con los últimos 14 días, cuánto se atrasa la app por tipo de día, bloque de horas y plazo anunciado, y cuánto se aparta cada línea y cada paradero. Con «Ahora», el planificador corrige con eso los minutos de la micro anunciada que alcanzas, y cuenta su margen con el error que queda después de corregir. Se publican solo cifras por hora, línea, sentido y paradero: nunca patentes ni posiciones (/api/app-error).',
    },
    {
      title: 'Esri · Gray Canvas (respaldo)',
      detail:
        'Teselas de imagen con la misma estética gris, más su capa de rótulos. El visor las usa solo si el navegador no tiene WebGL2 o MapLibre no carga; también son el fondo de las imágenes de Fondo de pantalla. Tienen detalle real hasta el zoom 16.',
      link: { href: 'https://www.esri.com/en-us/arcgis/products/arcgis-online/overview', label: 'esri.com' },
      license: 'OpenStreetMap contributors © Esri · HERE, Garmin',
    },
  ];
}

const PENDING: Source[] = [
  {
    title: 'GTFS DTPR con programa 2026',
    detail:
      'La versión publicada en dtpr.gob.cl es el programa del 28 feb 2025, de la red de 2025. El visor ya dibuja la red vigente con el GTFS de la app Transapp, pero ese no trae salidas: las líneas nuevas de 2026 no tienen frecuencia y las demás usan la de 2025. Cuando la DTPR publique una versión nueva, el proceso diario abrirá una solicitud de cambios con los datos y entrará al visor al aprobarla.',
    link: { href: 'https://dtpr.gob.cl/pe/gran-concepcion/gtfs-2/', label: 'dtpr.gob.cl · GTFS Gran Concepción' },
  },
  {
    title: 'DTPR · GTFS-RT Gran Concepción',
    detail:
      'Posiciones de toda la flota en tiempo real y alertas de servicio en un feed oficial. No hay uno público; mientras tanto el GPS viene de la fuente de la app de Transapp (ver arriba), solo para el paradero abierto y las líneas de tu mapa.',
    link: { href: 'https://transformacion.dtpr.cl/', label: 'transformacion.dtpr.cl' },
  },
  {
    title: 'Qué micros tienen acceso universal',
    detail:
      'Piso bajo, rampa y espacio para silla de ruedas. Ningún GTFS lo dice (en el de la DTPR el campo wheelchair_accessible viene vacío en todos los viajes y el de Transapp no lo trae), pero la fuente en vivo sí lo dice por bus, en cualquier línea: es el mismo dato con que la app Red Regional pone su silla de ruedas, y además separa los buses de la 201 con acceso universal (201 AU). Las micros eléctricas también cuentan: en el Gran Concepción son de alto estándar, con piso bajo, acceso universal y espacio para silla de ruedas (Seremi de Transportes, noviembre de 2025). El visor las marca con el símbolo de accesibilidad en las llegadas y en el mapa con GPS. Las estimaciones de Horario no lo saben: para eso haría falta que la DTPR publique qué buses lo tienen, por patente o en el GTFS.',
  },
  {
    title: 'Qué micros son eléctricas',
    detail:
      'Ningún GTFS lo dice; la fuente en vivo tiene un campo por bus, aunque en diciembre de 2026 no venía marcado en ningún bus del Gran Concepción. Cuando venga, el visor pone un rayo junto a esas llegadas y en la esquina de la micro con GPS en el mapa, y también el símbolo de accesibilidad, porque las eléctricas de la zona son de acceso universal. Las estimaciones de Horario no lo saben.',
  },
  {
    title: 'Corredores sin GTFS (Florida, Yumbel, resto de Coronel–Lota)',
    detail:
      'Los GTFS ya traen los interurbanos 201 y 401/401Y/411/421 (Transapp) y 302/304 (DTPR). Quedan fuera los corredores privados Concepción ↔ Florida y Concepción ↔ Yumbel, que en el mapa van con un trazado aproximado y sin horario, y el resto de los troncales Coronel–Lota. Entrarán como recorridos si alguien publica su GTFS.',
  },
  {
    title: 'Pago electrónico: reglas de transbordo, integración con el Biotrén y estado de los validadores',
    detail:
      'El pago electrónico (BusApp) partió el 1 dic 2026 en marcha blanca, con efectivo hasta el 28 feb 2027. La tarifa no cambió: $580 adulto, $290 persona mayor con su tarjeta, $190 estudiante con TNE en las urbanas; 201 $1.000 y Tomé $780–$830 por tramo. No hay transbordo gratuito ni integración con el Biotrén (tarjeta Conecta) anunciados, ni un dato público de qué buses tienen el validador funcionando. Si la DTPR o el operador los publican, el visor los sumará a las fichas.',
  },
];

const SOURCES_EYEBROW = (
  <>
    <Database />
    Proyecto
  </>
);

export function DataSourcesSheet({ chrome }: DataSourcesSheetProps) {
  const routesVersion = useRoutesVersion();
  const sources = useMemo(() => {
    void routesVersion;
    return buildSources();
  }, [routesVersion]);

  return (
    <FloatingInfoPanel
      chrome={chrome}
      title="Fuentes de datos"
      eyebrow={SOURCES_EYEBROW}
      description="De dónde sale cada capa del visor y cuánto confiar en ella. conce.patagua.dev es de código abierto."
    >
      <TermsOfUse />
      <SourceList title="En uso ahora" sources={sources} />
      <SourceList title="Pendientes (esperando publicación oficial)" sources={PENDING} />

      <Notice>
        Si encuentras un error en un paradero o recorrido de micro, repórtalo a la
        DTPR, responsable de la red y de la app Transapp (tt@mtt.gob.cl). Para terminales, lugares o
        estaciones del Biotrén, sigue siendo útil{' '}
        <a
          className="underline underline-offset-2 hover:text-foreground"
          href="https://www.openstreetmap.org/edit"
          target="_blank"
          rel="noopener noreferrer"
        >
          editar OSM directamente
        </a>
        . Los cambios se reflejan en la próxima sincronización (
        <code className="rounded bg-muted px-1 py-0.5 font-mono text-nota">
          npm run sync:all
        </code>
        ).
      </Notice>

      <div className="text-nota text-muted-foreground">
        <a
          className="underline underline-offset-2 hover:text-foreground"
          href="https://github.com/marcorojasb/conce.patagua.dev"
          target="_blank"
          rel="noopener noreferrer"
        >
          github.com/marcorojasb/conce.patagua.dev
        </a>
      </div>
    </FloatingInfoPanel>
  );
}

/**
 * Las advertencias de los datos, dichas una sola vez: las fichas, el control
 * de micros y Cerca de ti ya no repiten la fuente al pie de cada bloque.
 */
function TermsOfUse() {
  return (
    <section aria-label="Condiciones de uso" data-terms-of-use>
      <SectionLabel>Condiciones de uso</SectionLabel>
      <ul className="list-disc space-y-1.5 pl-4 text-cuerpo leading-snug text-muted-foreground marker:text-muted-foreground/60">
        <li>
          Las llegadas en vivo y las micros con GPS vienen de la app Transapp de la DTPR, una fuente no oficial: puede
          caerse o cambiar sin aviso.
        </li>
        <li>
          Los horarios de las micros son el horario de servicio del GTFS de Transapp con la frecuencia del programa de 2025
          de la DTPR (las líneas nuevas de 2026, sin frecuencia), y en festivo, el del domingo, como los corre Transapp; en la
          201, la lista de venta del operador (en festivo, la del domingo), y en el Biotrén, el itinerario de EFE (en festivo,
          la L2 no corre y la L1 solo con el Tren Laja–Talcahuano, como el domingo). La 302 y la 304 no tienen dato de
          festivos: siguen con su día y la ficha lo avisa. El programa dice a qué horas hay servicio y cada cuánto pasa, no cuántas
          micros pasan ni a qué hora exacta. Las pasadas marcadas aprox. se calculan desde la salida de la cabecera.
        </li>
        <li>
          Las distancias a pie son en línea recta, salvo la capa Distancia al paradero y el punto medio del planificador,
          que miden por calles y veredas.
        </li>
        <li>Terminales, lugares, ciclovías y áreas verdes salen de OpenStreetMap, que completa la comunidad.</li>
      </ul>
    </section>
  );
}

function SourceList({ title, sources }: { title: string; sources: Source[] }) {
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <div className="space-y-2">
        {sources.map((s) => (
          <div key={s.title} className="rounded-md border bg-card p-2.5">
            <div className="text-cuerpo leading-5 font-medium">{s.title}</div>
            <p className="mt-1 break-words text-detalle leading-snug text-muted-foreground">{s.detail}</p>
            {s.count && (
              <div className="mt-1.5 text-nota tabular-nums text-muted-foreground">{s.count}</div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-nota">
              {s.link && (
                <a
                  className="inline-flex items-center gap-1 text-foreground underline underline-offset-2 hover:opacity-80"
                  href={s.link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="size-3" />
                  {s.link.label}
                </a>
              )}
              {s.license &&
                (typeof s.license === 'string' ? (
                  <span className="text-muted-foreground">{s.license}</span>
                ) : (
                  <a
                    className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    href={s.license.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {s.license.name}
                  </a>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
