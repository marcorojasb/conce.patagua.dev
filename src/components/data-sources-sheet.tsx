import { useMemo } from 'react';
import { Database, ExternalLink } from 'lucide-react';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { SectionLabel } from '@/components/ui/section-label';
import { ROUTES, useRoutesVersion } from '@/data/routes';
import { GTFS_CONCEPCION_SOURCE, GTFS_STOPS } from '@/data/gtfs-concepcion.generated';
import { BUSAPP_RECHARGE_POINTS, BUSAPP_SERVICE_CENTERS, BUSAPP_SOURCE } from '@/data/busapp-points.generated';
import { FUTURE_PROJECTS } from '@/data/future-projects';
import { HEALTH_PLACES, HEALTH_SOURCE } from '@/data/health.generated';
import { OFFICIAL_SCHOOLS, SCHOOL_DIRECTORY_SOURCE } from '@/data/school-directory.generated';
import { KINDERGARTEN_SOURCE, OFFICIAL_KINDERGARTENS } from '@/data/kindergartens.generated';
import { DTPR_TENDERS_URL, RURAL_SERVICES } from '@/data/rural-services';
import { FERIAS, FERIAS_SOURCE } from '@/data/ferias.generated';
import { FERIA_BEFORE_MIN, FERIA_NEAR_M, FERIA_POINT_NEAR_M, FERIA_START_AFTER_MIN } from '@/lib/ferias';
import { TERMINALS } from '@/data/terminals.generated';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { CONTACT_EMAIL, contactMailto } from '@/lib/contact';
import { NETWORK_COPY_DATE, NETWORK_SINCE } from '@/data/bus-feeds';
import { URBAN_PERIMETER_FLEET } from '@/data/fleets';
import type { DataSourcesSheetProps } from '@/types/ui-contracts';

interface Source {
  title: string;
  /** Un párrafo, o varios si la fuente da para más de un tema. */
  detail: string | string[];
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
      title: 'GTFS de la app Transapp · red vigente',
      detail:
        `Líneas, recorridos, paraderos y horario de servicio de cada sentido en día hábil, sábado y domingo o festivo, del archivo de la red (GTFS) que publica la app Transapp de la DTPR, vigente desde el ${NETWORK_SINCE}. ` +
        `El visor usa una copia del ${NETWORK_COPY_DATE}, que se cambia cuando Transapp publica otra. ` +
        `Trae el horario de servicio, sin salidas ni frecuencias, y las líneas que el programa de 2025 de la DTPR no tiene: ${withoutProgram}. ` +
        'El visor junta cada ida con su regreso en un recorrido y le suma a la 201 los paraderos de sus buses con acceso universal.',
      count: `${microCount.toLocaleString('es-CL')} recorridos · ${GTFS_STOPS.length.toLocaleString('es-CL')} paraderos`,
      license: 'Transapp no declara licencia de datos',
    },
    {
      title: 'GTFS oficial de la DTPR · frecuencia',
      detail:
        `Programa oficial de buses que publica la División de Transporte Público Regional del Ministerio de Transportes, versión «${gtfs.program.feedVersion}», con calendario del ${formatIsoDate(gtfs.program.feedStartDate ?? '')} al ${formatIsoDate(gtfs.program.feedEndDate ?? '')}` +
        (programExpired ? ', ya vencido: es la última publicación oficial. ' : '. ') +
        'Es la red de 2025: el visor toma de ahí cada cuánto sale cada sentido y cuánto dura el viaje a cada hora, dentro del horario de servicio de Transapp. Es un programa a intervalo fijo, no un itinerario: el visor no cuenta sus salidas, y en las fichas su frecuencia queda solo donde el GPS no midió cada cuánto pasan, rotulada «programada». Las líneas que no estaban en 2025 no tienen programa. La 302 y la 304 de Lota, que Transapp no trae, salen enteras de aquí. Se revisa cada día por si la DTPR publica otro.',
      link: { href: gtfs.program.url, label: 'granconcepcion.zip (dtpr.gob.cl)' },
      license: 'La DTPR no declara licencia de datos · información pública del Estado',
    },
    {
      title: 'GPS en vivo · app Transapp, fuente no oficial',
      detail: [
        'Las llegadas a un paradero y la posición de las micros con GPS vienen de la app Transapp, por un servicio que no es oficial ni está documentado: puede caerse o responder vacío, y hay líneas que a ratos no transmiten. Donde hay GPS, el mapa dibuja solo esas micros, y entre una y otra no inventa ninguna. Donde el GPS de verdad no está (a esa hora suele faltar en la mayoría de las rondas del servicio de medición, ese servicio confirma que el sentido quedó sin GPS o la consulta falla), las estima. El Biotrén, la 302 y la 304 no se siguen: van siempre estimados.',
        'Tu navegador nunca consulta a Transapp: lo hace el servidor del visor, que guarda cada respuesta unos segundos (25 s un paradero, 20 s un sentido) y deja de consultar un rato solo si Transapp rechaza las consultas. El mapa pide la posición de tus líneas cada 30 s mientras la pestaña está a la vista. Una llegada se muestra hasta 10 min, con su edad; una posición en el mapa, hasta 5 min, y desde los 2 min va marcada como vieja.',
        'En la ficha del paradero, los minutos y la distancia de cada micro que el GPS ve venir los calcula el visor con ese GPS y la velocidad medida en la última hora, esté o no en la lista de la app; la que no está va marcada «no la anuncia la app». Sin velocidad medida, la de la lista queda con los minutos de la app, corregidos con lo que la app suele errar a esa hora, en esa línea y en ese paradero, y la que no está, con su distancia.',
        'El GPS llega con casi un minuto de atraso: en el mapa cada micro avanza desde donde reportó a la velocidad medida de sus tramos, con una estela de guiones desde el punto del reporte, y su globo dice que esa posición es estimada. Una micro que no reportó no aparece.',
        'La ficha de una línea dice «Ninguna micro con GPS ahora» cuando la app avisa en casi todos los paraderos de un sentido que no está enviando información en tiempo real y no anuncia ninguna micro suya con GPS; el servicio de medición del visor junta esos avisos cada 5 min.',
      ],
      license: 'Fuente no oficial · sin licencia de datos publicada',
    },
    {
      title: 'Micros estimadas · según la frecuencia medida o el programa',
      detail:
        `Donde el GPS no está, y en el Biotrén, la 302 y la 304, el visor estima dónde iría cada micro o tren. En las micros, donde el GPS midió cada cuánto pasan en los días del mismo tipo, salen a ese intervalo en cada hora, con la duración del viaje del programa, y su globo dice «Estimada con la frecuencia medida»; donde no hay medición, salen con la frecuencia del programa de la DTPR dentro del horario de servicio de Transapp (las líneas sin programa no aparecen). En el Biotrén, el itinerario de EFE, y la 201 va con la lista de venta del operador. Atrasos, cancelaciones y desvíos no se ven. Con el programa puede haber otra cantidad de micros en la calle, casi siempre menos: de día, con toda la red, el programa pone más micros urbanas que las ${URBAN_PERIMETER_FLEET.buses.toLocaleString('es-CL')} inscritas. Donde se conoce la flota oficial (201, Tomé, 11, 63 y 80) no se dibujan más micros que buses. Las estimadas van redondas, con aro blanco; las que tienen GPS, cuadradas con anillo verde. Un sentido nunca lleva de las dos a la vez.`,
      license: 'A partir de Transapp, la DTPR, EFE, la lista de la 201 y la medición propia',
    },
    {
      title: 'EFE · itinerarios del Biotrén',
      detail:
        'Horario de cada tren de L1 (Hualqui ↔ Mercado Talcahuano) y L2 (Coronel ↔ Concepción), transcrito tren por tren desde los itinerarios oficiales vigentes desde el 15 jul 2026 (lunes a viernes, sábado y domingo). El itinerario no dice nada de los feriados: según EFE Sur el Biotrén no corre, así que la L2 queda sin trenes y la L1 solo con los Tren Laja–Talcahuano del domingo (BioBioChile, 17 sep 2025; Sabes.cl, 13 sep 2024). EFE no publica sus horarios como datos abiertos. También vienen de EFE el orden y los nombres oficiales de las 25 estaciones (12 en L1 y 14 en L2, con Concepción compartida).',
      count: 'Día hábil: L1 37 trenes · L2 104 trenes',
      link: { href: 'https://www.efe.cl/itinerario-biotren/', label: 'efe.cl/itinerario-biotren' },
    },
    {
      title: 'Transportes Santa Juana · salidas de la 201',
      detail:
        'Lista de salidas a la venta que publica el operador en kupos.cl para el día de la consulta, leída el miércoles 25 nov 2026 (53 desde Santa Juana y 60 desde Concepción), el sábado 5 dic 2026 (33 y 34), el domingo 6 dic 2026 (20 y 21) y el martes festivo 8 dic 2026 (las del domingo). El visor la usa todos los días para la 201 en vez del programa de la DTPR; en festivo, la del domingo. No dice qué salidas hacen los buses con acceso universal.',
      link: { href: 'https://kupos.cl/en/bus/tickets/concepcion/santa-juana', label: 'kupos.cl' },
    },
    {
      title: 'BusApp · centros de atención y puntos de recarga',
      detail:
        `Capa «Recarga BusApp»: dónde comprar y cargar la tarjeta del pago electrónico de las micros (marcha blanca desde el 1 dic 2026, solo electrónico desde el 1 mar 2027). Sale del buscador «Dónde recargar» de mibusapp.cl, revisado cada noche. El visor guarda solo la dirección, la posición y si el comercio vende la tarjeta: no guarda el nombre del local, porque muchos están a nombre de una persona. Quedan fuera los que caen fuera del Gran Concepción (${BUSAPP_SOURCE.outsideRegion}) y se juntan los locales dados de alta dos veces (${BUSAPP_SOURCE.mergedDuplicates}).`,
      count: `${BUSAPP_SERVICE_CENTERS.length} centros de atención · ${BUSAPP_RECHARGE_POINTS.length.toLocaleString('es-CL')} comercios (${BUSAPP_RECHARGE_POINTS.filter((p) => p.sellsCard).length} venden la tarjeta) · leído el ${formatIsoDate(chileDate(new Date(BUSAPP_SOURCE.fetchedAt)))}`,
      link: { href: BUSAPP_SOURCE.page, label: 'mibusapp.cl · Dónde recargar' },
      license: 'Información pública del operador · sin licencia de datos declarada',
    },
    {
      title: 'Minsal · establecimientos de salud',
      detail:
        `Capa «Salud»: hospitales y clínicas, urgencias de atención primaria (SAPU y SAR) y atención primaria (CESFAM, CECOSF y postas rurales) en funcionamiento, del listado oficial de establecimientos de salud del Minsal (versión ${HEALTH_SOURCE.version}) que publica el geoportal de la IDE de Chile. Se revisa cada noche y toma la versión más reciente. Quedan fuera laboratorios, vacunatorios, diálisis, centros dentales y el hospital penitenciario: la capa es para saber adónde ir a atenderse.`,
      count: `${HEALTH_PLACES.filter((p) => p.kind === 'hospital').length} hospitales y clínicas · ${HEALTH_PLACES.filter((p) => p.kind === 'urgency').length} urgencias · ${HEALTH_PLACES.filter((p) => p.kind === 'primary').length} de atención primaria`,
      link: { href: HEALTH_SOURCE.catalog, label: 'minsal.cl · catálogo de geodatos' },
      license: 'Información pública del Minsal · sin licencia de datos declarada en el servicio',
    },
    {
      title: 'Mineduc · directorio oficial de establecimientos',
      detail:
        `Colegios de la capa «Educación»: los establecimientos con reconocimiento oficial en funcionamiento y con matrícula, del Directorio Oficial de Establecimientos Educacionales ${SCHOOL_DIRECTORY_SOURCE.year} que publica el Mineduc en datos abiertos, con su dependencia (municipal, SLEP, particular subvencionado o pagado), matrícula y niveles. Se revisa cada noche y toma el directorio del año más reciente. Los institutos y universidades de la capa siguen saliendo de OpenStreetMap.`,
      count: `${OFFICIAL_SCHOOLS.length} colegios · ${OFFICIAL_SCHOOLS.reduce((sum, s) => sum + s.enrollment, 0).toLocaleString('es-CL')} estudiantes`,
      link: { href: SCHOOL_DIRECTORY_SOURCE.page, label: 'datosabiertos.mineduc.cl' },
      license: 'Datos abiertos del Mineduc · sin licencia de datos declarada en la página',
    },
    {
      title: 'Mineduc · jardines de la JUNJI y de Integra',
      detail:
        `Jardines infantiles y salas cuna de la capa «Educación» que llevan la JUNJI (directos, con sus fondos o programas alternativos) e Integra, con los párvulos del resumen de matrícula de educación parvularia ${KINDERGARTEN_SOURCE.year} del Mineduc. El resumen no trae la posición: sale de las capas de puntos del Mineduc que publica la IDE de la SMA (JUNJI de abril de 2024 y educación parvularia de 2021). Quedan fuera los que ninguna capa ubica o que la capa pone en una oficina (${KINDERGARTEN_SOURCE.unlocated}). Se revisa cada noche. Los demás jardines (particulares y los oficiales sin ubicar) salen de OpenStreetMap; si uno de esos repite un jardín de esta lista, se muestra solo el oficial.`,
      count: `${OFFICIAL_KINDERGARTENS.filter((k) => k.operator === 'junji').length} de la JUNJI · ${OFFICIAL_KINDERGARTENS.filter((k) => k.operator === 'integra').length} de Integra · ${OFFICIAL_KINDERGARTENS.reduce((sum, k) => sum + k.enrollment, 0).toLocaleString('es-CL')} párvulos`,
      link: { href: KINDERGARTEN_SOURCE.page, label: 'datosabiertos.mineduc.cl' },
      license: 'Datos abiertos del Mineduc · sin licencia de datos declarada en la página',
    },
    {
      title: 'Tramos futuros · proyectos con respaldo oficial',
      detail:
        'Capa «Tramos futuros»: proyectos de transporte del Gran Concepción que todavía no existen pero tienen un respaldo oficial verificable, leído en la fuente primaria: un acto (licitación publicada en el Diario Oficial, adjudicación, contrato, decreto, RS o RCA) o un documento del organismo sin número de acto a la vista, y la ficha dice cuál de los dos es. La prensa, citada como tal, solo aporta cifras y plazos que dice el organismo o un vocero con nombre; X y las redes no son fuente. Cada ficha trae el acto o documento, las fuentes con su fecha, el día en que se verificó y de dónde sale el dibujo: un trazado oficial publicado, la faja en OpenStreetMap o un dibujo aproximado. Las estaciones solo van al mapa con una ubicación respaldada.',
      count: `${FUTURE_PROJECTS.length.toLocaleString('es-CL')} ${FUTURE_PROJECTS.length === 1 ? 'proyecto' : 'proyectos'}`,
      license: 'Organismos y prensa citados en cada ficha · trazados de OpenStreetMap bajo ODbL',
    },
    {
      title: 'ODEPA · ferias libres',
      detail: [
        `Capa «Ferias libres» y la feria que nombran los desvíos y los tacos: las ferias libres de las comunas del visor, con sus días, su horario y dónde se ponen, del Localizador Nacional de Ferias Libres de ODEPA (actualización de ${FERIAS_SOURCE.updated}; ODEPA advierte que puede no estar al día). Se revisa cada noche. El tramo de calle que ocupa cada una sale de las calles de OpenStreetMap: la calle principal que da ODEPA, de la esquina con su calle de inicio a la esquina con la de término; si no se encuentra, la feria va como un punto.`,
        `Un desvío que ve el GPS es por una feria cuando empieza el día de la feria, desde ${FERIA_BEFORE_MIN / 60} horas antes de que abra hasta ${FERIA_START_AFTER_MIN / 60} hora después de que cierre, y algún paradero que se saltan queda a ${FERIA_NEAR_M} m o menos de su tramo (o a ${FERIA_POINT_NEAR_M} m de su punto, si no tiene tramo): la ficha lo dice, el aviso del mapa no lo cuenta como novedad y el mapa dibuja la feria junto al desvío. Un taco fuera de lo común junto a una feria de hoy también la nombra; para los tacos cuentan además las ferias en estacionamientos y plazas.`,
      ],
      count: `${FERIAS.length} ferias · ${FERIAS.filter((f) => f.path).length} con su tramo de calle`,
      link: { href: FERIAS_SOURCE.page, label: 'ODEPA · Localizador Nacional de Ferias Libres' },
      license: 'Información pública de ODEPA · sin licencia de datos declarada en el informe · calles de OpenStreetMap bajo ODbL',
    },
    {
      title: 'Buses rurales subsidiados · licitaciones de la DTPR',
      detail:
        'Capa «Buses rurales subsidiados»: los servicios rurales que el MTT licita en la provincia de Concepción, que no vienen en los datos de la red. Localidades, salidas por día y tarifas máximas salen de las bases de cada licitación (anexo 4) y el operador y el subsidio, del decreto de adjudicación, todo leído en el portal de licitaciones de la DTPR; son el mínimo del contrato, no un horario publicado por el operador. Cuando el operador es una persona natural la ficha dice «Persona natural» y cita el decreto, sin el nombre. Las bases nombran localidades, no paraderos: el trazado sigue los caminos de OpenStreetMap entre ellas y es aproximado, salvo donde OpenStreetMap ya tiene el recorrido.',
      count: `${RURAL_SERVICES.length} servicios`,
      link: { href: DTPR_TENDERS_URL, label: 'DTPR · Consulta de licitaciones' },
      license: 'Información pública de la DTPR · trazados de OpenStreetMap bajo ODbL',
    },
    {
      title: 'OpenStreetMap',
      detail:
        'Estaciones y vía del Biotrén, terminales, lugares, ciclovías, áreas verdes, y los demás jardines, institutos y universidades de la capa Educación. La capa Distancia al paradero mide los metros caminando por calles, pasajes, veredas y escaleras, sin autopistas ni accesos privados, hasta el paradero o la estación más cercana; se rehace cuando cambian los paraderos o cada 30 días. Los corredores a Florida y Yumbel, sin datos publicados, se dibujan por los caminos entre su salida en Concepción y su llegada, con trazado aproximado. Los trazados de referencia de los tramos futuros también salen de aquí: la vía del ramal Concepción–Curanilahue para la extensión del Biotrén a Lota y el eje de la Ruta 160 para su corredor de buses.',
      count: `${biotrenCount} líneas Biotrén · ${TERMINALS.length} terminales`,
      link: { href: 'https://www.openstreetmap.org/about', label: 'openstreetmap.org' },
      license: 'Open Database License (ODbL)',
    },
    {
      title: 'OpenFreeMap · mapa base',
      detail:
        'El mapa base: calles, barrios, agua, parques y edificios de OpenStreetMap, servidos por OpenFreeMap y renovados cada semana, dibujados en tu navegador con un estilo propio en gris, claro u oscuro según el tema. Sin clave ni cuota.',
      link: { href: 'https://openfreemap.org/', label: 'openfreemap.org' },
      license: 'OpenFreeMap © OpenMapTiles · datos © OpenStreetMap (ODbL)',
    },
    {
      title: 'TomTom · tráfico',
      detail:
        'La capa Tráfico, apagada de entrada: la velocidad de cada calle según TomTom, comparada con la de cuando está libre. El visor pinta solo las calles más lentas que lo normal y las cortadas, de cerca y dentro del Gran Concepción, y las renueva cada 5 minutos. Las pide el servidor del visor; no se guardan ni se reparten entre visitantes.',
      link: { href: 'https://www.tomtom.com/', label: 'tomtom.com' },
      license: { name: 'Términos de TomTom para usuarios finales', href: 'https://www.tomtom.com/legal/third-party-product-terms/' },
    },
    {
      title: 'Velocidad de las micros · medición propia',
      detail:
        'La capa Velocidad de las micros, apagada de entrada: un servicio propio del visor sigue sin pausa el GPS de todas las líneas, el mismo de las micros en vivo, y mide cuánto tardan entre paraderos y cuánto se quedan en cada uno. Cada 5 minutos rehace la velocidad de cada tramo con la última hora, y lo de los últimos 15 a 30 minutos pesa más donde pasaron varias micros, para seguir rápido los cambios del taco. El mapa la muestra por tramo, con línea cortada si lo midió una sola micro. Con GPS en vivo, las mismas velocidades hacen avanzar cada micro desde su último reporte y dan los minutos de las que vienen a un paradero. Aparte, con los últimos 21 días del mismo tipo, mide lo que tarda cada tramo entre paraderos por franja horaria: el planificador cuenta con eso los minutos de cada viaje y «Recorrido», en la ficha de la línea, los minutos desde el origen hasta cada paradero a la hora de ahora, rotulados «con GPS» (los tramos sin dato, a la velocidad de los medidos de ese sentido; con menos del 70 % de los tramos medidos, sin minutos). Solo se publican km/h, cuántas micros midieron cada tramo y cuánto duran las paradas en cada paradero: nunca patentes ni posiciones.',
    },
    {
      title: 'Frecuencia de las micros · medición propia',
      detail:
        'Cada cuánto pasan las micros y cuánto se espera, en las fichas de línea y de paradero: el mismo servicio propio mide los minutos entre una micro y la siguiente de cada sentido en los días del mismo tipo (hábil, sábado, o domingo y festivo) de las últimas cuatro semanas, y da por hora la mediana y la espera media de quien llega al paradero sin mirar la hora, que crece cuando las micros pasan disparejas. Se rehace una vez al día. Una hora medida en pocos días queda sin dato: ahí, y en los sentidos sin medición, la ficha muestra la frecuencia del programa de la DTPR, rotulada «programada». También da la primera y la última pasada típica de cada sentido por cada paradero (la mediana de esos días). El visor las lee como el viaje de la primera y de la última micro, de un paradero al siguiente: en las puntas el GPS suele no ver esas micros (se prende recién saliendo o se apaga antes de llegar), y ahí sigue el mismo viaje con la velocidad de esa micro hasta 8 minutos más allá; probado tapando los primeros y los últimos minutos de cada viaje, acierta con 1 minuto de error típico. Con eso la ficha del paradero las usa en «Próximas pasadas» y «Últimas de hoy», y la ficha de la línea dice la primera y la última salida de cada cabecera, rotuladas «con GPS»; donde no hay, quedan las del programa o del horario de servicio. «Operando ahora», el planificador y el filtro «Ahora» suman las horas en que el GPS ve correr cada línea, de su primera a su última micro: nunca sacan de servicio una línea que el programa da por operando, porque una micro puede andar sin GPS. Se publican solo minutos y micros por línea, sentido, hora y paradero: nunca patentes ni posiciones.',
    },
    {
      title: 'Desvíos que ve el GPS · medición propia',
      detail:
        'El mismo servicio propio compara el GPS de las micros con su recorrido y, cada 15 minutos, arma los tramos por donde no están pasando: los paraderos que se saltan, dónde dejan y retoman el recorrido y sus líneas. La calle por donde van sale de ajustar ese GPS a las calles de OpenStreetMap. Puede no haber aviso oficial. Un desvío se quita solo una hora después de que las micros vuelven a pasar; uno que se repite otros días a la misma hora, o que está junto a una feria libre de ese día, se sigue mostrando, pero el aviso del mapa no lo cuenta como novedad. Se publican solo paraderos, líneas, sentidos y esa calle: nunca patentes ni posiciones.',
    },
    {
      title: 'Tacos fuera de lo común y líneas que no pasan · medición propia',
      detail:
        'El mismo servicio propio suma una vez al día lo normal de cada tramo y de cada línea con lo que midió el GPS los días anteriores, por tipo de día y franja de 15 minutos, y cada 5 minutos compara lo de ahora con eso. Un taco fuera de lo común es un trecho de tramos seguidos donde al menos tres micros fueron a 70 % o menos de lo común y la mediana de todas queda muy por debajo de lo que cambia ese tramo de un día a otro y de una micro a otra. Una línea no pasa cuando tiene micros con GPS, pero ninguna cruza la mitad de su recorrido en mucho más que su intervalo común. Si la mayoría de las líneas que a esa hora suelen tener micros con GPS no tiene ninguna, el aviso es que falta el GPS, sin nombrarlas una por una. Cada cosa se dice solo si ya se cumplía 5 minutos antes y se quita sola cuando deja de cumplirse. Si lo normal con que se comparó tiene a lo más dos días de su tipo (día hábil, sábado o domingo), las fichas dicen «pocos días medidos». Salen en el aviso del mapa y en las fichas de línea y de paradero; los tacos se dibujan en el mapa con esas fichas abiertas o con la capa Velocidad de las micros. A una línea que no pasa, la lista del paradero y el planificador con «Ahora» no le dan su espera de siempre: dicen cuánto lleva sin pasar. Se publican solo trechos por sus paraderos, líneas por su código y sentido, y cuentas: nunca patentes ni posiciones.',
    },
    {
      title: 'Paraderos por donde no pasan · medición propia',
      detail:
        'El mismo servicio propio mira cada noche el día anterior: por línea, sentido y paradero, cuántas micros distintas pasaron por el paradero (o a menos de 50 m) y cuántas, con el GPS cada 30 s, se fueron por otra calle entre el paradero de antes y el de después (dos reportes o más a más de 60 m del recorrido, por fuera del paradero). Un día cuenta «por otra calle» si lo hicieron 2 micros o más y pasaron como mucho 1 de cada 5. El paradero sale en su ficha y en la de la línea, y el planificador no sube ni baja ahí, si el último día con datos fue así, con 2 días o más y 3 micros o más en los últimos 7 días con datos; se quita solo el primer día en que vuelven a pasar. Se publican solo la línea, el sentido, el paradero y cuántos días y micros: nunca patentes ni posiciones.',
    },
    {
      title: 'Error de los minutos de la app · medición propia',
      detail:
        'El mismo servicio propio junta cada día lo que la app anunció para cada micro con GPS que ya salió de su cabecera (en todos los paraderos, una ronda de cada tres) con el paso real de esa misma micro por el paradero, y mide, con los últimos 14 días, cuánto se atrasa la app por tipo de día, bloque de horas y plazo anunciado, y cuánto se aparta cada línea y cada paradero. Con «Ahora», el planificador corrige con eso los minutos de la micro anunciada que alcanzas, y cuenta su margen con el error que queda después de corregir. Las llegadas en vivo de un paradero corrigen igual los minutos de la app que quedan, los de una micro con GPS sin velocidad medida en su camino; no los de una micro sin GPS ni la hora de salida de una que espera en la cabecera. En esas mismas micros mide también los minutos que da el visor con el GPS, y la ficha los ajusta con lo que suelen errar a esa hora y con ese plazo en días del mismo tipo. Se publican solo cifras por hora, línea, sentido y paradero: nunca patentes ni posiciones.',
    },
    {
      title: 'Esri · mapa base de respaldo',
      detail:
        'Un mapa base en imágenes con la misma estética gris. El visor lo usa solo si el navegador no puede dibujar el mapa de OpenFreeMap; también es el fondo de las imágenes de Fondo de pantalla.',
      link: { href: 'https://www.esri.com/en-us/arcgis/products/arcgis-online/overview', label: 'esri.com' },
      license: 'OpenStreetMap contributors © Esri · HERE, Garmin',
    },
  ];
}

const PENDING: Source[] = [
  {
    title: 'Programa 2026 de la DTPR',
    detail:
      'La versión publicada en dtpr.gob.cl es el programa del 28 feb 2025, de la red de 2025. El visor ya dibuja la red vigente con los datos de la app Transapp, pero esos no traen salidas: las líneas nuevas de 2026 no tienen frecuencia y las demás usan la de 2025. Cuando la DTPR publique una versión nueva, entrará al visor.',
    link: { href: 'https://dtpr.gob.cl/pe/gran-concepcion/gtfs-2/', label: 'dtpr.gob.cl · GTFS Gran Concepción' },
  },
  {
    title: 'Posiciones oficiales en tiempo real',
    detail:
      'Posiciones de toda la flota y alertas de servicio en una publicación oficial de la DTPR. No hay una pública; mientras tanto el GPS viene de la app Transapp, solo para el paradero abierto y las líneas de tu mapa.',
    link: { href: 'https://transformacion.dtpr.cl/', label: 'transformacion.dtpr.cl' },
  },
  {
    title: 'Qué micros tienen acceso universal',
    detail:
      'Piso bajo, rampa y espacio para silla de ruedas. Los datos de la red no lo dicen: en los de la DTPR ese dato viene vacío y los de Transapp no lo traen. La app sí lo dice en vivo por bus, en cualquier línea: es el mismo dato con que la app Red Regional pone su silla de ruedas, y además separa los buses de la 201 con acceso universal (201 AU). Las micros eléctricas también cuentan: en el Gran Concepción son de alto estándar, con piso bajo, acceso universal y espacio para silla de ruedas (Seremi de Transportes, noviembre de 2025). El visor las marca con el símbolo de accesibilidad en las llegadas y en el mapa con GPS. Un recorrido lleva el símbolo cuando el GPS vio andar en él alguna micro con acceso universal más de la mitad de los días en que anduvo en las últimas dos semanas, y al menos tres días: una que pasó un día no basta. Su ficha dice en cuántos días y cuánto rato. Las micros estimadas no lo saben: para eso haría falta que la DTPR publique qué buses lo tienen.',
  },
  {
    title: 'Qué micros son eléctricas',
    detail:
      'Los datos de la red no lo dicen; la app tiene el dato en vivo por bus, aunque en diciembre de 2026 no venía marcado en ningún bus del Gran Concepción. Cuando venga, el visor pone un rayo junto a esas llegadas y en la esquina de la micro con GPS en el mapa, y también el símbolo de accesibilidad, porque las eléctricas de la zona son de acceso universal. Las micros estimadas no lo saben.',
  },
  {
    title: 'Corredores sin datos publicados: Florida, Yumbel y el resto de Coronel–Lota',
    detail:
      'Los datos de la red ya traen los interurbanos 201, 401, 401Y, 411 y 421 (Transapp) y 302 y 304 (DTPR). Quedan fuera los corredores privados Concepción ↔ Florida y Concepción ↔ Yumbel, que en el mapa van con un trazado aproximado y sin horario, y el resto de los troncales Coronel–Lota. Entrarán como recorridos si alguien publica sus datos.',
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
    >
      {/* Un panel para leer (texto a la medida de la lectura, «Mostrar antes que escribir»): smoke:texts lo mide con ese tope. */}
      <div className="space-y-4" data-reading>
        <TermsOfUse />
        <SourceList title="En uso" sources={sources} />
        <SourceList title="Lo que falta que se publique" sources={PENDING} />
        <section aria-label="Reportar un error" data-report-errors>
          <SectionLabel>Reportar un error</SectionLabel>
          <p className="text-cuerpo leading-snug text-muted-foreground">
            Un error del visor o del wiki, a{' '}
            <a className="underline underline-offset-2 hover:text-foreground" href={contactMailto()}>
              {CONTACT_EMAIL}
            </a>
            . Un error en un paradero o en un recorrido de micro se reporta a la DTPR, responsable de la red y de la app Transapp: tt@mtt.gob.cl.
            Terminales, lugares y estaciones del Biotrén se corrigen en{' '}
            <a
              className="underline underline-offset-2 hover:text-foreground"
              href="https://www.openstreetmap.org/edit"
              target="_blank"
              rel="noopener noreferrer"
            >
              OpenStreetMap
              <span className="sr-only"> (abre en otra pestaña)</span>
            </a>
            .
          </p>
        </section>
      </div>

      <div className="text-nota text-muted-foreground">
        Código MIT y textos CC BY 4.0 ·{' '}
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
          Cada cuánto pasan las micros y cuánto se espera lo mide el GPS en las últimas semanas del mismo tipo de día;
          donde no hay medición queda la frecuencia del programa de 2025 de la DTPR, rotulada «programada»: un intervalo
          fijo que suele ser más corto que el real, no cuántas micros pasan. Las horas de servicio son las de Transapp. La
          201 va con la lista de venta del operador y el Biotrén, con el itinerario de EFE. Ninguno dice a qué hora exacta
          pasa una micro por el paradero: las pasadas marcadas «aprox.» se calculan desde la salida de la cabecera.
        </li>
        <li>
          En festivo, las micros y la 201 corren con el horario del domingo, la L2 del Biotrén no corre y la L1 solo con el
          Tren Laja–Talcahuano. La 302 y la 304 no tienen dato de festivos: siguen con su día y la ficha lo avisa.
        </li>
        <li>
          Las distancias a pie de las fichas son en línea recta; el planificador y la capa Distancia al paradero miden por
          calles y veredas.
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
            {(typeof s.detail === 'string' ? [s.detail] : s.detail).map((paragraph) => (
              <p key={paragraph} className="mt-1 break-words text-detalle leading-snug text-muted-foreground">
                {paragraph}
              </p>
            ))}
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
