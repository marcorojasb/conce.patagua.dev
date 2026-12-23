import { useMemo, type ReactNode } from 'react';
import { CalendarDays, Clock, Database, ExternalLink, Mail, Map as MapIcon, RefreshCw, Repeat, Scale } from 'lucide-react';
import { Pictogram } from '@/components/brand/pictogram';
import { FloatingInfoPanel } from '@/components/floating-info-panel';
import { RouteBadge } from '@/components/route-badge';
import { DataRows, SourceChip } from '@/components/ui/data-rows';
import { DisclosureSummary } from '@/components/ui/disclosure-summary';
import { FigureRow, type Figure } from '@/components/ui/figure-row';
import { SectionLabel } from '@/components/ui/section-label';
import { StatusChip, type StatusChipTone } from '@/components/ui/status-chip';
import { findRoute, ROUTES, useRoutesVersion } from '@/data/routes';
import { GTFS_CONCEPCION_SOURCE, GTFS_STOPS } from '@/data/gtfs-concepcion.generated';
import { BUSAPP_RECHARGE_POINTS, BUSAPP_SERVICE_CENTERS, BUSAPP_SOURCE } from '@/data/busapp-points.generated';
import { FUTURE_PROJECTS } from '@/data/future-projects';
import { HEALTH_PLACES, HEALTH_SOURCE } from '@/data/health.generated';
import { OFFICIAL_SCHOOLS, SCHOOL_DIRECTORY_SOURCE } from '@/data/school-directory.generated';
import { KINDERGARTEN_SOURCE, OFFICIAL_KINDERGARTENS } from '@/data/kindergartens.generated';
import { DTPR_TENDERS_URL, RURAL_SERVICES } from '@/data/rural-services';
import { FERIAS, FERIAS_SOURCE } from '@/data/ferias.generated';
import { FERIA_BEFORE_MIN, FERIA_NEAR_M, FERIA_POINT_NEAR_M, FERIA_START_AFTER_MIN } from '@/lib/ferias';
import { CORTE_ALONG_M, CORTE_POINT_M, CORTE_STREET_M, OFFICIAL_AFTER_MIN, OFFICIAL_BEFORE_MIN, OFFICIAL_NEAR_M } from '@/lib/official-notices';
import { OFFICIAL_NOTICE_PAGE, X_NOTICE_ACCOUNTS, X_POST_PAGE } from '@/realtime/official-notices';
import { TERMINALS } from '@/data/terminals.generated';
import { chileDate, formatIsoDate } from '@/lib/chile-time';
import { CONTACT_EMAIL, contactMailto } from '@/lib/contact';
import { NETWORK_COPY_DATE, NETWORK_SINCE } from '@/data/bus-feeds';
import { URBAN_PERIMETER_FLEET } from '@/data/fleets';
import { formatClp, URBAN_FARES } from '@/lib/fares';
import type { DataSourcesSheetProps } from '@/types/ui-contracts';
import { cn } from '@/lib/utils';

/** Un dato de la fuente en un chip: su fecha, cada cuánto se revisa, una advertencia. */
interface Fact {
  text: string;
  tone?: StatusChipTone;
  icon?: 'date' | 'cadence' | 'clock';
}

interface Source {
  title: string;
  /** Qué le da al visor, en rótulos cortos («Líneas», «Paraderos»): una fila de chips. */
  gives: string[];
  facts?: Fact[];
  figures?: Figure[];
  /**
   * Cómo lo usa el visor, en «Cómo lo usa el visor»: piezas cortas de lectura
   * (a lo más 60 palabras y 3 oraciones cada una), cifras o insignias, una
   * tras otra; lo que enumera, en chips o filas.
   */
  detail?: ReactNode[];
  link?: { href: string; label: string };
  /** La licencia o las condiciones, en chips cortos: quién la publica ya lo dice el título. */
  license?: readonly (string | { name: string; href: string })[];
}

const FACT_ICON = { date: <CalendarDays />, cadence: <RefreshCw />, clock: <Clock /> } as const;

/** La insignia de una línea dentro de un texto: el código, como en la micro. */
function Line({ code }: { code: string }) {
  const route = findRoute(code)?.route;
  return <RouteBadge code={code} color={route?.color ?? ''} neutral={!route} size="sm" className="mx-0.5 align-[-0.2em]" />;
}

const count = (n: number) => n.toLocaleString('es-CL');

// Los conteos se calculan al renderizar, no al importar: `ROUTES` se muta
// in-place cuando aterriza el chunk lazy de micros, así que un const de módulo
// quedaría congelado con los 6 recorridos del primer paint.
function buildSources(): Source[] {
  const microCount = ROUTES.filter((r) => r.type === 'micro').length;
  const biotrenCount = ROUTES.filter((r) => r.type === 'biotren').length;
  const gtfs = GTFS_CONCEPCION_SOURCE;
  const programExpired = new Date().toISOString().slice(0, 10) > (gtfs.program.feedEndDate ?? '');
  const privacy = 'nunca patentes ni posiciones';

  return [
    {
      title: 'GTFS de la app Transapp · red vigente',
      gives: ['Líneas', 'Recorridos', 'Paraderos', 'Horario de servicio'],
      facts: [
        { text: `vigente desde el ${NETWORK_SINCE}`, icon: 'date' },
        { text: `copia del ${NETWORK_COPY_DATE}` },
        { text: 'se revisa cada noche', icon: 'cadence' },
      ],
      figures: [
        { key: 'recorridos', value: count(microCount), label: 'recorridos' },
        { key: 'paraderos', value: count(GTFS_STOPS.length), label: 'paraderos' },
      ],
      detail: [
        'Es el archivo de la red (GTFS) que publica la app Transapp de la DTPR. Trae el horario de servicio de cada sentido en día hábil, sábado y domingo o festivo, sin salidas ni frecuencias. La copia cambia sola, con sus líneas nuevas, cuando Transapp publica otra y pasa la revisión.',
        <>
          Trae también las líneas que el programa de 2025 de la DTPR no tiene:{' '}
          {gtfs.withoutProgram.map((code) => (
            <Line key={code} code={code} />
          ))}
        </>,
        <>
          El visor junta cada ida con su regreso en un recorrido y le suma a la <Line code="201" /> los paraderos de sus
          buses con acceso universal.
        </>,
      ],
      license: ['sin licencia declarada'],
    },
    {
      title: 'GTFS oficial de la DTPR · frecuencia',
      gives: ['Frecuencia programada', 'Duración del viaje'],
      facts: [
        { text: `programa «${gtfs.program.feedVersion}»`, icon: 'date' },
        { text: `del ${formatIsoDate(gtfs.program.feedStartDate ?? '')} al ${formatIsoDate(gtfs.program.feedEndDate ?? '')}` },
        ...(programExpired ? [{ text: 'vencido: es la última publicación oficial', tone: 'stale' as const }] : []),
        { text: 'se revisa cada día', icon: 'cadence' },
      ],
      detail: [
        'Es la red de 2025 de la División de Transporte Público Regional: cada cuánto sale cada sentido y cuánto dura el viaje a cada hora, dentro del horario de servicio de Transapp. Es un programa a intervalo fijo, no un itinerario: el visor no cuenta sus salidas.',
        'En las fichas su frecuencia queda solo donde el GPS no midió cada cuánto pasan, rotulada «programada». Las líneas que no estaban en 2025 no tienen programa.',
        <>
          <Line code="302" /> y <Line code="304" /> salen enteras de aquí: Transapp no las trae.
        </>,
      ],
      link: { href: gtfs.program.url, label: 'granconcepcion.zip (dtpr.gob.cl)' },
      license: ['información pública del Estado', 'sin licencia declarada'],
    },
    {
      title: 'GPS en vivo · app Transapp',
      gives: ['Llegadas', 'Micros en el mapa'],
      facts: [
        { text: 'no oficial', tone: 'stale' },
        { text: 'cada 30 s', icon: 'cadence' },
        { text: '~1 min de atraso', icon: 'clock' },
      ],
      detail: [
        'Viene de un servicio de la app que no es oficial ni está documentado: puede caerse o responder vacío, y hay líneas que a ratos no transmiten.',
        'Donde hay GPS, el mapa dibuja solo esas micros y entre una y otra no inventa ninguna. Donde no está (a esa hora suele faltar en la mayoría de las rondas del servicio de medición, ese servicio confirma que el sentido quedó sin GPS o la consulta falla), las estima.',
        <>
          Van siempre estimados, sin GPS: el Biotrén, <Line code="302" /> y <Line code="304" />.
        </>,
        'Tu navegador nunca consulta a Transapp: lo hace el servidor del visor, que deja de consultar un rato solo si Transapp rechaza las consultas.',
        <FigureRow
          figures={[
            { key: 'paradero', value: '25 s', label: 'guarda un paradero' },
            { key: 'sentido', value: '20 s', label: 'guarda un sentido' },
            { key: 'mapa', value: '30 s', label: 'pide el mapa, a la vista' },
            { key: 'llegada', value: '10 min', label: 'dura una llegada' },
            { key: 'posicion', value: '5 min', label: 'dura una posición' },
            { key: 'vieja', value: '2 min', label: 'ya es vieja' },
          ]}
        />,
        'En la ficha del paradero, los minutos y la distancia de cada micro que el GPS ve venir los calcula el visor con ese GPS y la velocidad medida en la última hora. La que no está en la lista de la app lleva una campana tachada («sin anunciar» en el título de la lista).',
        'Sin velocidad medida, la de la lista queda con los minutos de la app, corregidos con lo que la app suele errar a esa hora, en esa línea y en ese paradero; la que no está en la lista, con su distancia.',
        'El GPS llega con casi un minuto de atraso: cada micro avanza desde donde reportó a la velocidad medida de sus tramos, con una estela de guiones desde el reporte, y su globo dice que la posición es estimada. Una micro que no reportó no aparece.',
        '«Ninguna micro con GPS ahora», en la ficha de una línea: la app avisa en casi todos los paraderos de un sentido que no envía información en tiempo real y no anuncia ninguna micro suya con GPS. El servicio de medición junta esos avisos cada 5 min.',
      ],
      license: ['no oficial', 'sin licencia publicada'],
    },
    {
      title: 'Micros estimadas · según la frecuencia medida o el programa corregido',
      gives: ['Micros estimadas en el mapa'],
      facts: [
        { text: 'frecuencia medida', tone: 'live' },
        { text: 'sin medición: programa corregido' },
        { text: 'sin atrasos, cancelaciones ni desvíos', tone: 'dashed' },
      ],
      detail: [
        <>
          Donde el GPS no está, y en el Biotrén, <Line code="302" /> y <Line code="304" />, el visor estima dónde iría cada
          micro o tren.
        </>,
        'Donde el GPS midió cada cuánto pasan en los días del mismo tipo, van tantas como suelen andar a la vez a esa hora, con lo que dura el viaje según el GPS, y su globo dice «Estimada con la frecuencia medida». Fuera de las horas en que el GPS las ve correr, no hay estimadas.',
        'Entre la salida y la llegada, las micros avanzan tramo a tramo al ritmo que midió el GPS en la última hora: más lentas en el centro, más rápidas en la carretera.',
        <>
          Sin medición, el programa de la DTPR va corregido con lo que el GPS mide en el resto de la red: más espaciado y
          con la duración real. Su globo dice «Estimada con el programa corregido» y la barra las cuenta «sin medición». Las
          líneas sin programa no aparecen.
        </>,
        <>
          El Biotrén va con el itinerario de EFE y la <Line code="201" />, con la lista de venta del operador.
        </>,
        `Con el programa puede haber otra cantidad de micros en la calle, casi siempre menos: de día, con toda la red, pone más micros urbanas que las ${count(URBAN_PERIMETER_FLEET.buses)} inscritas.`,
        <>
          Con flota oficial conocida no se dibujan más micros que buses: <Line code="201" />, Tomé, <Line code="11" />,{' '}
          <Line code="63" /> y <Line code="80" />.
        </>,
        'Las que tienen GPS van llenas y las estimadas, huecas. Un sentido nunca lleva de las dos a la vez.',
      ],
      license: ['derivado: Transapp, DTPR, EFE, kupos.cl y el GPS'],
    },
    {
      title: 'EFE · itinerarios del Biotrén',
      gives: ['Horario de cada tren', 'Estaciones'],
      facts: [
        { text: 'vigentes desde el 15 jul 2026', icon: 'date' },
        { text: 'sin datos abiertos', tone: 'dashed' },
      ],
      figures: [
        { key: 'l1', value: '37', label: 'trenes de L1, día hábil' },
        { key: 'l2', value: '104', label: 'trenes de L2, día hábil' },
        { key: 'estaciones', value: '25', label: 'estaciones' },
      ],
      detail: [
        <>
          <Line code="L1" /> Hualqui ↔ Mercado Talcahuano y <Line code="L2" /> Coronel ↔ Concepción, transcritos tren por
          tren de los itinerarios oficiales de lunes a viernes, sábado y domingo.
        </>,
        <>
          Festivos: el itinerario no los nombra y, según EFE Sur, el Biotrén no corre. <Line code="L2" /> queda sin trenes
          y <Line code="L1" />, solo con los Tren Laja–Talcahuano del domingo (BioBioChile, 17 sep 2025; Sabes.cl, 13 sep
          2024).
        </>,
        'También vienen de EFE el orden y los nombres oficiales de las estaciones: 12 en L1 y 14 en L2, con Concepción compartida.',
      ],
      link: { href: 'https://www.efe.cl/itinerario-biotren/', label: 'efe.cl/itinerario-biotren' },
    },
    {
      title: 'Transportes Santa Juana · salidas de la 201',
      gives: ['Salidas de la 201, todos los días'],
      facts: [
        { text: 'festivo: las del domingo', icon: 'date' },
        { text: 'no dice cuáles hacen los buses con acceso universal', tone: 'dashed' },
      ],
      detail: [
        <>
          La lista de salidas a la venta que publica el operador en kupos.cl para el día de la consulta. El visor la usa
          para la <Line code="201" /> en vez del programa de la DTPR.
        </>,
        <table key="kupos" className="w-full text-left tabular-nums" data-kupos-reads>
          <caption className="sr-only">Salidas de la 201 leídas en kupos.cl</caption>
          <thead className="text-nota">
            <tr>
              <th scope="col" className="py-1 font-normal">
                Leída el
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                Desde Santa Juana
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                Desde Concepción
              </th>
            </tr>
          </thead>
          <tbody className="text-foreground">
            {[
              ['mié 25 nov 2026', '53', '60'],
              ['sáb 5 dic 2026', '33', '34'],
              ['dom 6 dic 2026', '20', '21'],
            ].map(([day, from, to]) => (
              <tr key={day} className="border-t">
                <td className="py-1">{day}</td>
                <td className="py-1 text-right">{from}</td>
                <td className="py-1 text-right">{to}</td>
              </tr>
            ))}
            <tr className="border-t">
              <td className="py-1">mar 8 dic 2026, festivo</td>
              <td colSpan={2} className="py-1 text-right text-muted-foreground">
                las del domingo
              </td>
            </tr>
          </tbody>
        </table>,
      ],
      link: { href: 'https://kupos.cl/en/bus/tickets/concepcion/santa-juana', label: 'kupos.cl' },
    },
    {
      title: 'BusApp · centros de atención y puntos de recarga',
      gives: ['Capa «Recarga BusApp»'],
      facts: [
        { text: `leído el ${formatIsoDate(chileDate(new Date(BUSAPP_SOURCE.fetchedAt)))}`, icon: 'date' },
        { text: 'se revisa cada noche', icon: 'cadence' },
        { text: 'marcha blanca desde el 1 dic 2026' },
        { text: 'solo electrónico desde el 1 mar 2027' },
      ],
      figures: [
        { key: 'centros', value: count(BUSAPP_SERVICE_CENTERS.length), label: 'centros de atención' },
        { key: 'comercios', value: count(BUSAPP_RECHARGE_POINTS.length), label: 'comercios' },
        { key: 'venden', value: count(BUSAPP_RECHARGE_POINTS.filter((p) => p.sellsCard).length), label: 'venden la tarjeta' },
      ],
      detail: [
        'Dónde comprar y cargar la tarjeta del pago electrónico de las micros, del buscador «Dónde recargar» de mibusapp.cl.',
        'El visor guarda solo la dirección, la posición y si el comercio vende la tarjeta: no el nombre del local, porque muchos están a nombre de una persona.',
        `Quedan fuera los que caen fuera del Gran Concepción (${BUSAPP_SOURCE.outsideRegion}) y se juntan los locales dados de alta dos veces (${BUSAPP_SOURCE.mergedDuplicates}).`,
      ],
      link: { href: BUSAPP_SOURCE.page, label: 'mibusapp.cl · Dónde recargar' },
      license: ['información pública del operador', 'sin licencia declarada'],
    },
    {
      title: 'Minsal · establecimientos de salud',
      gives: ['Capa «Salud»'],
      facts: [
        { text: `versión ${HEALTH_SOURCE.version}`, icon: 'date' },
        { text: 'se revisa cada noche', icon: 'cadence' },
      ],
      figures: [
        { key: 'hospitales', value: count(HEALTH_PLACES.filter((p) => p.kind === 'hospital').length), label: 'hospitales y clínicas' },
        { key: 'urgencias', value: count(HEALTH_PLACES.filter((p) => p.kind === 'urgency').length), label: 'urgencias' },
        { key: 'primaria', value: count(HEALTH_PLACES.filter((p) => p.kind === 'primary').length), label: 'de atención primaria' },
      ],
      detail: [
        'Hospitales y clínicas, urgencias de atención primaria (SAPU y SAR) y atención primaria (CESFAM, CECOSF y postas rurales) en funcionamiento, del listado oficial del Minsal que publica el geoportal de la IDE de Chile.',
        'Quedan fuera laboratorios, vacunatorios, diálisis, centros dentales y el hospital penitenciario: la capa es para saber adónde ir a atenderse.',
      ],
      link: { href: HEALTH_SOURCE.catalog, label: 'minsal.cl · catálogo de geodatos' },
      license: ['información pública', 'sin licencia declarada'],
    },
    {
      title: 'Mineduc · directorio oficial de establecimientos',
      gives: ['Colegios de la capa «Educación»'],
      facts: [
        { text: `directorio ${SCHOOL_DIRECTORY_SOURCE.year}`, icon: 'date' },
        { text: 'se revisa cada noche', icon: 'cadence' },
      ],
      figures: [
        { key: 'colegios', value: count(OFFICIAL_SCHOOLS.length), label: 'colegios' },
        { key: 'estudiantes', value: count(OFFICIAL_SCHOOLS.reduce((sum, s) => sum + s.enrollment, 0)), label: 'estudiantes' },
      ],
      detail: [
        'Los establecimientos con reconocimiento oficial en funcionamiento y con matrícula, con su dependencia (municipal, SLEP, particular subvencionado o pagado), matrícula y niveles. Toma el directorio del año más reciente.',
        'Los institutos y universidades de la capa siguen saliendo de OpenStreetMap.',
      ],
      link: { href: SCHOOL_DIRECTORY_SOURCE.page, label: 'datosabiertos.mineduc.cl' },
      license: ['datos abiertos', 'sin licencia declarada'],
    },
    {
      title: 'Mineduc · jardines de la JUNJI y de Integra',
      gives: ['Jardines de la capa «Educación»'],
      facts: [
        { text: `matrícula ${KINDERGARTEN_SOURCE.year}`, icon: 'date' },
        { text: 'se revisa cada noche', icon: 'cadence' },
        { text: `${count(KINDERGARTEN_SOURCE.unlocated)} sin ubicar`, tone: 'dashed' },
      ],
      figures: [
        { key: 'junji', value: count(OFFICIAL_KINDERGARTENS.filter((k) => k.operator === 'junji').length), label: 'de la JUNJI' },
        { key: 'integra', value: count(OFFICIAL_KINDERGARTENS.filter((k) => k.operator === 'integra').length), label: 'de Integra' },
        { key: 'parvulos', value: count(OFFICIAL_KINDERGARTENS.reduce((sum, k) => sum + k.enrollment, 0)), label: 'párvulos' },
      ],
      detail: [
        'Jardines infantiles y salas cuna de la JUNJI (directos, con sus fondos o programas alternativos) e Integra, con los párvulos del resumen de matrícula de educación parvularia del Mineduc.',
        'El resumen no trae la posición: sale de las capas de puntos del Mineduc en la IDE de la SMA (JUNJI de abril de 2024 y educación parvularia de 2021). Quedan fuera los que ninguna capa ubica o que la capa pone en una oficina.',
        'Los demás jardines (particulares y los oficiales sin ubicar) salen de OpenStreetMap; si uno de esos repite un jardín de esta lista, se muestra solo el oficial.',
      ],
      link: { href: KINDERGARTEN_SOURCE.page, label: 'datosabiertos.mineduc.cl' },
      license: ['datos abiertos', 'sin licencia declarada'],
    },
    {
      title: 'Tramos futuros · proyectos con respaldo oficial',
      gives: ['Capa «Tramos futuros»'],
      facts: [
        { text: 'acto o documento oficial' },
        { text: 'X y las redes no son fuente', tone: 'dashed' },
      ],
      figures: [{ key: 'proyectos', value: count(FUTURE_PROJECTS.length), label: FUTURE_PROJECTS.length === 1 ? 'proyecto' : 'proyectos' }],
      detail: [
        'Proyectos de transporte del Gran Concepción que todavía no existen pero tienen un respaldo oficial verificable, leído en la fuente primaria.',
        'El respaldo es un acto (licitación publicada en el Diario Oficial, adjudicación, contrato, decreto, RS o RCA) o un documento del organismo sin número de acto a la vista; la ficha dice cuál de los dos es.',
        'La prensa, citada como tal, solo aporta cifras y plazos que dice el organismo o un vocero con nombre.',
        'Cada ficha trae el respaldo, las fuentes con su fecha, el día en que se verificó y de dónde sale el dibujo: un trazado oficial, la faja en OpenStreetMap o un dibujo aproximado. Las estaciones solo van al mapa con una ubicación respaldada.',
      ],
      license: ['fuentes citadas en cada ficha', 'trazados de OpenStreetMap · ODbL'],
    },
    {
      title: 'ODEPA · ferias libres',
      gives: ['Capa «Ferias libres»', 'Etiqueta de desvíos y tacos'],
      facts: [
        { text: `actualizado en ${FERIAS_SOURCE.updated}`, icon: 'date' },
        { text: 'puede no estar al día', tone: 'stale' },
        { text: 'se revisa cada noche', icon: 'cadence' },
      ],
      figures: [
        { key: 'ferias', value: count(FERIAS.length), label: 'ferias' },
        { key: 'tramo', value: count(FERIAS.filter((f) => f.path).length), label: 'con su tramo de calle' },
      ],
      detail: [
        'Días, horario y lugar de las ferias libres de las comunas del visor, del Localizador Nacional de Ferias Libres de ODEPA.',
        'El tramo de calle sale de OpenStreetMap, de la esquina de inicio a la de término que da ODEPA; si no se encuentra, la feria va como un punto.',
        'Un desvío del GPS es por una feria si empieza el día de la feria, en esta ventana, y algún paradero que se saltan queda cerca de ella:',
        <FigureRow
          figures={[
            { key: 'antes', value: `${FERIA_BEFORE_MIN / 60} h`, label: 'antes de abrir' },
            { key: 'despues', value: `${FERIA_START_AFTER_MIN / 60} h`, label: 'después de cerrar' },
            { key: 'tramo', value: `${FERIA_NEAR_M} m`, label: 'de su tramo' },
            { key: 'punto', value: `${FERIA_POINT_NEAR_M} m`, label: 'de su punto, sin tramo' },
          ]}
        />,
        'Ese desvío lleva la etiqueta de la feria, no cuenta como novedad y el mapa dibuja la feria a su lado. Un taco fuera de lo común junto a una feria de hoy también la lleva; para los tacos cuentan además las ferias en estacionamientos y plazas.',
      ],
      link: { href: FERIAS_SOURCE.page, label: 'ODEPA · Localizador Nacional de Ferias Libres' },
      license: ['información pública', 'sin licencia declarada', 'calles de OpenStreetMap · ODbL'],
    },
    {
      title: 'Transporte Informa Biobío · cortes y eventos',
      gives: ['Cortes avisados de hoy', 'Etiqueta de desvíos y tacos'],
      facts: [
        { text: 'se revisa cada hora', icon: 'cadence' },
        { text: 'lugar aproximado si no trae mapa', tone: 'dashed' },
      ],
      detail: [
        'Los cortes de tránsito y eventos que avisan la Seremi de Transportes y la UOCT del Biobío, con su horario, sus calles y el mapa de su ficha.',
        'Si un aviso no trae mapa, su lugar sale de las esquinas de OpenStreetMap de las calles que nombra.',
        'Un desvío del GPS o un taco es por un aviso si ocurre en su horario, con este margen, y algún paradero queda cerca de un punto o una calle del aviso:',
        <FigureRow
          figures={[
            { key: 'antes', value: `${OFFICIAL_BEFORE_MIN / 60} h`, label: 'antes de empezar' },
            { key: 'despues', value: `${OFFICIAL_AFTER_MIN / 60} h`, label: 'después de terminar' },
            { key: 'cerca', value: `${OFFICIAL_NEAR_M} m`, label: 'del aviso' },
          ]}
        />,
        'Ese desvío o taco lleva la etiqueta del aviso, con el enlace a su ficha, y el mapa dibuja el aviso junto al desvío. Sigue contando como novedad.',
        `Los cortes de hoy salen también solos, en la ficha de avisos y en las de las líneas que pasan por ellos y sus paraderos a ${OFFICIAL_NEAR_M} m o menos. El chip los cuenta desde ${OFFICIAL_BEFORE_MIN / 60} h antes.`,
        'Una línea pasa por un corte si recorre la calle cortada o pasa cerca de un lugar suelto del aviso:',
        <FigureRow
          figures={[
            { key: 'calle', value: `${CORTE_STREET_M} m`, label: `de la calle, por ${CORTE_ALONG_M} m o más` },
            { key: 'lugar', value: `${CORTE_POINT_M} m`, label: 'de un lugar' },
          ]}
        />,
      ],
      link: { href: OFFICIAL_NOTICE_PAGE, label: 'Transporte Informa Biobío · Estado de la movilidad' },
      license: ['información pública', 'sin licencia declarada', 'calles de OpenStreetMap · ODbL'],
    },
    {
      title: '@TTIBiobio y @MTTBiobio en X · avisos al momento',
      gives: ['Cortes avisados de hoy', 'Etiqueta de desvíos y tacos'],
      facts: [
        { text: 'se revisa cada 5 min', icon: 'cadence' },
        { text: 'lugar aproximado', tone: 'dashed' },
      ],
      detail: [
        'Los avisos de la UOCT y de la Seremi de Transportes en X: choques, cortes, semáforos, trabajos, eventos y cambios de recorrido.',
        'Su lugar sale del puente o las esquinas que nombra el post. Si no dice hasta cuándo, la etiqueta dice desde cuándo.',
        'Junto a un desvío o un taco valen como los de Transporte Informa. Solo los que cortan una calle salen solos entre los cortes de hoy.',
      ],
      link: { href: `${X_POST_PAGE}${X_NOTICE_ACCOUNTS[0]}`, label: `@${X_NOTICE_ACCOUNTS[0]} en X` },
      license: ['información pública', 'sin licencia declarada', 'calles de OpenStreetMap · ODbL'],
    },
    {
      title: 'Buses rurales subsidiados · licitaciones de la DTPR',
      gives: ['Capa «Buses rurales subsidiados»'],
      facts: [
        { text: 'mínimo del contrato' },
        { text: 'trazado aproximado', tone: 'dashed' },
      ],
      figures: [{ key: 'servicios', value: count(RURAL_SERVICES.length), label: 'servicios' }],
      detail: [
        'Los servicios rurales que el MTT licita en la provincia de Concepción, que no vienen en los datos de la red.',
        <DataRows
          rows={[
            { key: 'bases', what: 'Bases (anexo 4)', value: <StatusChip tone="muted">localidades, salidas por día y tarifas máximas</StatusChip> },
            { key: 'decreto', what: 'Decreto de adjudicación', value: <StatusChip tone="muted">operador y subsidio</StatusChip> },
          ]}
        />,
        'Son el mínimo del contrato, no un horario publicado por el operador. Cuando el operador es una persona natural, la ficha dice «Persona natural» y cita el decreto, sin el nombre.',
        'Las bases nombran localidades, no paraderos: el trazado sigue los caminos de OpenStreetMap entre ellas y es aproximado, salvo donde OpenStreetMap ya tiene el recorrido.',
      ],
      link: { href: DTPR_TENDERS_URL, label: 'DTPR · Consulta de licitaciones' },
      license: ['información pública', 'trazados de OpenStreetMap · ODbL'],
    },
    {
      title: 'OpenStreetMap',
      gives: ['Vía y estaciones del Biotrén', 'Terminales', 'Lugares', 'Ciclovías', 'Áreas verdes', 'Distancia al paradero'],
      facts: [{ text: 'Distancia al paradero: al cambiar los paraderos o cada 30 días', icon: 'cadence' }],
      figures: [
        { key: 'biotren', value: count(biotrenCount), label: 'líneas del Biotrén' },
        { key: 'terminales', value: count(TERMINALS.length), label: 'terminales' },
      ],
      detail: [
        'También los demás jardines, institutos y universidades de la capa Educación.',
        'Distancia al paradero mide los metros caminando por calles, pasajes, veredas y escaleras, sin autopistas ni accesos privados, hasta el paradero o la estación más cercana.',
        'Los corredores a Florida y Yumbel, sin datos publicados, van por los caminos entre su salida en Concepción y su llegada, con trazado aproximado.',
        'Los tramos futuros toman de aquí su trazado de referencia: la vía del ramal Concepción–Curanilahue para el Biotrén a Lota y el eje de la Ruta 160 para su corredor de buses.',
      ],
      link: { href: 'https://www.openstreetmap.org/about', label: 'openstreetmap.org' },
      license: ['Open Database License (ODbL)'],
    },
    {
      title: 'OpenFreeMap · mapa base',
      gives: ['Mapa base'],
      facts: [
        { text: 'renovado cada semana', icon: 'cadence' },
        { text: 'sin clave ni cuota' },
      ],
      detail: [
        'Calles, barrios, agua, parques y edificios de OpenStreetMap, dibujados en tu navegador con un estilo propio en gris, claro u oscuro según el tema.',
      ],
      link: { href: 'https://openfreemap.org/', label: 'openfreemap.org' },
      license: ['OpenFreeMap © OpenMapTiles', 'datos © OpenStreetMap (ODbL)'],
    },
    {
      title: 'TomTom · tráfico',
      gives: ['Capa Tráfico'],
      facts: [
        { text: 'apagada de entrada' },
        { text: 'cada 5 min', icon: 'cadence' },
        { text: 'no se guarda' },
      ],
      detail: [
        'La velocidad de cada calle según TomTom, comparada con la de cuando está libre. El visor pinta solo las calles más lentas que lo normal y las cortadas, de cerca y dentro del Gran Concepción.',
        'Las pide el servidor del visor; no se guardan ni se reparten entre visitantes.',
      ],
      link: { href: 'https://www.tomtom.com/', label: 'tomtom.com' },
      license: [{ name: 'Términos de TomTom para usuarios finales', href: 'https://www.tomtom.com/legal/third-party-product-terms/' }],
    },
    {
      title: 'Velocidad de las micros · medición propia',
      gives: ['Capa Velocidad de las micros', 'Avance de cada micro', 'Minutos al paradero', 'Minutos del planificador'],
      facts: [
        { text: 'cada 5 min, con la última hora', icon: 'cadence' },
        { text: '21 días por franja horaria', icon: 'date' },
        { text: privacy },
      ],
      detail: [
        'Un servicio propio del visor sigue sin pausa el GPS de todas las líneas, el mismo de las micros en vivo, y mide cuánto tardan entre paraderos y cuánto se quedan en cada uno.',
        'Cada 5 minutos rehace la velocidad de cada tramo con la última hora; lo de los últimos 15 a 30 minutos pesa más donde pasaron varias micros. El mapa la muestra por tramo, con línea cortada si lo midió una sola micro.',
        'Con GPS en vivo, las mismas velocidades hacen avanzar cada micro desde su último reporte y dan los minutos de las que vienen a un paradero.',
        'Con los últimos 21 días del mismo tipo mide lo que tarda cada tramo por franja horaria. Con eso el planificador cuenta los minutos de cada viaje y «Recorrido», en la ficha de la línea, los minutos hasta cada paradero, rotulados «con GPS».',
        'En la franja de ahora, el planificador con «Ahora» y «Recorrido» llevan cada tramo a la velocidad de la última hora; si eso cambia el viaje entero en 2 minutos o más, lo dicen («hoy +4 min»).',
        'Los tramos sin dato van a la velocidad de los medidos de ese sentido; con menos del 70 % de los tramos medidos, sin minutos.',
        'Solo se publican km/h, cuántas micros midieron cada tramo y cuánto duran las paradas en cada paradero.',
      ],
    },
    {
      title: 'Frecuencia de las micros · medición propia',
      gives: ['Frecuencia y espera', 'Primera y última pasada', '«Operando ahora»'],
      facts: [
        { text: 'una vez al día', icon: 'cadence' },
        { text: '4 semanas del mismo tipo de día', icon: 'date' },
        { text: privacy },
      ],
      detail: [
        'Mide los minutos entre una micro y la siguiente de cada sentido en los días del mismo tipo (hábil, sábado, o domingo y festivo) de las últimas cuatro semanas.',
        'Da por hora la mediana y la espera media de quien llega al paradero sin mirar la hora, que crece cuando las micros pasan disparejas. Una hora medida en pocos días queda sin dato: ahí, y sin medición, la ficha muestra la frecuencia «programada».',
        'También da la primera y la última pasada típica de cada sentido por cada paradero (la mediana de esos días), leídas como el viaje de la primera y de la última micro.',
        'En las puntas el GPS suele no ver esas micros: se prende recién saliendo o se apaga antes de llegar. Ahí sigue el viaje con su velocidad hasta 8 minutos más allá; probado tapando esos minutos, acierta con 1 minuto de error típico.',
        'La ficha del paradero las usa en «Próximas pasadas» y «Últimas de hoy», y la de la línea da la primera y la última salida de cada cabecera, «con GPS». Donde no hay, quedan las del programa o del horario de servicio.',
        '«Operando ahora», el planificador y el filtro «Ahora» suman las horas en que el GPS ve correr cada línea, de su primera a su última micro. Nunca sacan de servicio una línea que el programa da por operando: una micro puede andar sin GPS.',
        'Se publican solo minutos y micros por línea, sentido, hora y paradero.',
      ],
    },
    {
      title: 'Desvíos que ve el GPS · medición propia',
      gives: ['Desvíos en el mapa y las fichas'],
      facts: [
        { text: 'cada 15 min', icon: 'cadence' },
        { text: 'se quita 1 h después de que vuelven', icon: 'clock' },
        { text: privacy },
      ],
      detail: [
        'Compara el GPS de las micros con su recorrido y arma los tramos por donde no están pasando: los paraderos que se saltan, dónde dejan y retoman el recorrido y sus líneas. La calle por donde van sale de ajustar ese GPS a las calles de OpenStreetMap.',
        'Si hay un aviso oficial de un corte ahí, su etiqueta lo nombra; si no se sabe por qué hay desvío, dice que puede no haber aviso oficial.',
        'Uno que es lo de siempre a esa hora, que se repite otros días a la misma hora o que está junto a una feria libre de ese día lleva una etiqueta que lo dice y el aviso del mapa no lo cuenta como novedad, pero se sigue mostrando.',
        'En las fichas, el tramo va dibujado como en el mapa: en ámbar los paraderos donde dejan y retoman el recorrido y, entre ellos, en gris, los paraderos por donde no pasan. Se publican solo paraderos, líneas, sentidos y esa calle.',
      ],
    },
    {
      title: 'Tacos fuera de lo común y líneas que no pasan · medición propia',
      gives: ['Tacos fuera de lo común', 'Líneas que no pasan', 'Falta de GPS'],
      facts: [
        { text: 'cada 5 min', icon: 'cadence' },
        { text: 'franjas de 15 min por tipo de día', icon: 'date' },
        { text: privacy },
      ],
      detail: [
        'Una vez al día suma lo normal de cada tramo y de cada línea con el GPS de los días anteriores, por tipo de día y franja de 15 minutos; cada 5 minutos compara lo de ahora con eso.',
        'Un taco fuera de lo común es un trecho de tramos seguidos donde al menos tres micros fueron a 70 % o menos de lo común y la mediana de todas queda muy por debajo de lo que cambia ese tramo de un día a otro y de una micro a otra.',
        'Una línea no pasa cuando tiene micros con GPS, pero ninguna cruza la mitad de su recorrido en mucho más que su intervalo común. Si la mayoría de las líneas que a esa hora suelen tener GPS no tiene ninguna, el aviso es que falta el GPS, sin nombrarlas.',
        'Cada cosa se dice solo si ya se cumplía 5 minutos antes y se quita sola cuando deja de cumplirse. Si lo normal tiene a lo más dos días de su tipo, las fichas dicen «pocos días medidos».',
        'Un taco que ya hubo en alguno de sus tramos otros días de su tipo de las últimas dos semanas, a esa hora (una hora antes o después), lleva la etiqueta «Se repite» con esos días. Igual se dice y el aviso del mapa lo cuenta.',
        'Salen en el aviso del mapa y en las fichas de línea y de paradero; los tacos se dibujan en el mapa con esas fichas abiertas o con la capa Velocidad de las micros, y en «Recorrido», sobre la línea de los paraderos.',
        'A una línea que no pasa, la lista del paradero y el planificador con «Ahora» no le dan su espera de siempre: dicen cuánto lleva sin pasar.',
        'Se publican solo trechos por sus paraderos, líneas por su código y sentido, y cuentas.',
      ],
    },
    {
      title: 'Paraderos por donde no pasan · medición propia',
      gives: ['Paraderos «por otra calle»'],
      facts: [
        { text: 'cada noche, el día anterior', icon: 'cadence' },
        { text: 'últimos 7 días con datos', icon: 'date' },
        { text: privacy },
      ],
      detail: [
        'Por línea, sentido y paradero, cuenta cuántas micros distintas pasaron por el paradero (o a menos de 50 m) y cuántas se fueron por otra calle entre el paradero de antes y el de después.',
        'Por otra calle es, con el GPS cada 30 s, dos reportes o más a más de 60 m del recorrido, por fuera del paradero. Un día cuenta si lo hicieron 2 micros o más y pasaron como mucho 1 de cada 5.',
        'El paradero sale en su ficha y en la de la línea, y el planificador no sube ni baja ahí, si el último día con datos fue así, con 2 días o más y 3 micros o más en los últimos 7 días. Se quita el primer día en que vuelven a pasar.',
        'Se publican solo la línea, el sentido, el paradero y cuántos días y micros.',
      ],
    },
    {
      title: 'Error de los minutos de la app · medición propia',
      gives: ['Minutos corregidos del planificador', 'Minutos corregidos del paradero'],
      facts: [
        { text: 'cada día', icon: 'cadence' },
        { text: 'últimos 14 días', icon: 'date' },
        { text: privacy },
      ],
      detail: [
        'Cada día junta lo que la app anunció para cada micro con GPS que ya salió de su cabecera (en todos los paraderos, una ronda de cada tres) con el paso real de esa misma micro por el paradero.',
        'Con los últimos 14 días mide cuánto se atrasa la app por tipo de día, bloque de horas y plazo anunciado, y cuánto se aparta cada línea y cada paradero.',
        'Con «Ahora», el planificador corrige con eso los minutos de la micro anunciada que alcanzas y cuenta su margen con el error que queda después de corregir.',
        'Las llegadas de un paradero corrigen igual los minutos de la app que quedan: los de una micro con GPS sin velocidad medida en su camino, no los de una sin GPS ni la salida de una que espera en la cabecera.',
        'En esas micros mide también los minutos que da el visor con el GPS, y la ficha los ajusta con lo que suelen errar a esa hora y con ese plazo en días del mismo tipo.',
        'Se publican solo cifras por hora, línea, sentido y paradero.',
      ],
    },
    {
      title: 'Esri · mapa base de respaldo',
      gives: ['Mapa base de respaldo', 'Fondo de pantalla'],
      detail: ['Imágenes con la misma estética gris. El visor las usa solo si el navegador no puede dibujar el mapa de OpenFreeMap.'],
      link: { href: 'https://www.esri.com/en-us/arcgis/products/arcgis-online/overview', label: 'esri.com' },
      license: ['OpenStreetMap contributors © Esri', 'HERE, Garmin'],
    },
  ];
}

const PENDING: Source[] = [
  {
    title: 'Programa 2026 de la DTPR',
    gives: ['Frecuencia de las líneas nuevas'],
    facts: [{ text: 'publicado: programa del 28 feb 2025', tone: 'stale', icon: 'date' }],
    detail: [
      'El visor ya dibuja la red vigente con los datos de Transapp, pero esos no traen salidas: las líneas nuevas de 2026 no tienen frecuencia y las demás usan la de 2025. Cuando la DTPR publique otra versión, entrará al visor.',
    ],
    link: { href: 'https://dtpr.gob.cl/pe/gran-concepcion/gtfs-2/', label: 'dtpr.gob.cl · GTFS Gran Concepción' },
  },
  {
    title: 'Posiciones oficiales en tiempo real',
    gives: ['Toda la flota', 'Alertas de servicio'],
    facts: [{ text: 'no hay una pública', tone: 'dashed' }],
    detail: ['Mientras tanto el GPS viene de la app Transapp, solo para el paradero abierto y las líneas de tu mapa.'],
    link: { href: 'https://transformacion.dtpr.cl/', label: 'transformacion.dtpr.cl' },
  },
  {
    title: 'Qué micros tienen acceso universal',
    gives: ['Piso bajo', 'Rampa', 'Espacio para silla de ruedas'],
    facts: [
      { text: 'GTFS de la DTPR: vacío', tone: 'dashed' },
      { text: 'GTFS de Transapp: no lo trae', tone: 'dashed' },
      { text: 'la app: en vivo por bus', tone: 'live' },
    ],
    detail: [
      <>
        Con ese dato en vivo la app Red Regional pone su silla de ruedas y separa la <Line code="201" /> AU; las eléctricas
        de la zona también lo son (Seremi, nov 2025).
      </>,
      'El visor lo marca en las llegadas y en el mapa. Un recorrido lleva el símbolo si el GPS vio en él alguna así más de la mitad de sus días de las últimas dos semanas, y al menos tres (detalle en el wiki); el Biotrén, siempre.',
      'Las micros estimadas no lo saben: haría falta que la DTPR publique qué buses lo tienen.',
    ],
  },
  {
    title: 'Qué micros son eléctricas',
    gives: ['Eléctricas'],
    facts: [{ text: 'ninguna marcada en dic 2026', tone: 'dashed' }],
    detail: [
      'Los datos de la red no lo dicen; la app tiene el dato en vivo por bus. Cuando venga, el visor pone un rayo junto a esas llegadas y en la micro con GPS del mapa, con el símbolo de accesibilidad: las eléctricas de la zona son de acceso universal.',
      'Las micros estimadas no lo saben.',
    ],
  },
  {
    title: 'Corredores sin datos publicados · Florida y Yumbel',
    gives: ['Recorridos', 'Horarios'],
    facts: [{ text: 'trazado aproximado y sin horario', tone: 'dashed' }],
    detail: [
      <>
        Los datos de la red ya traen los interurbanos <Line code="201" /> <Line code="401" /> <Line code="401Y" />{' '}
        <Line code="411" /> <Line code="421" /> (Transapp) y <Line code="302" /> <Line code="304" /> (DTPR).
      </>,
      'Quedan fuera los corredores privados Concepción ↔ Florida y Concepción ↔ Yumbel, y el resto de los troncales Coronel–Lota. Entrarán como recorridos si alguien publica sus datos.',
    ],
  },
  {
    title: 'Pago electrónico',
    gives: ['Transbordo', 'Integración con el Biotrén', 'Validadores'],
    facts: [
      { text: 'marcha blanca desde el 1 dic 2026', icon: 'date' },
      { text: 'efectivo hasta el 28 feb 2027', icon: 'date' },
    ],
    figures: (Object.keys(URBAN_FARES) as (keyof typeof URBAN_FARES)[]).map((kind) => ({
      key: kind,
      value: formatClp(URBAN_FARES[kind].amount),
      label: URBAN_FARES[kind].label.toLowerCase(),
    })),
    detail: [
      <>
        La tarifa no cambió. <Line code="201" /> $1.000 y Tomé, $780 a $830 por tramo.
      </>,
      'No hay transbordo gratuito ni integración con el Biotrén (tarjeta Conecta) anunciados, ni un dato público de qué buses tienen el validador funcionando. Si la DTPR o el operador los publican, el visor los sumará a las fichas.',
    ],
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
          <DataRows
            className="text-detalle text-muted-foreground"
            rows={[
              {
                key: 'visor',
                icon: <Mail />,
                what: 'Visor o wiki',
                value: (
                  <a className={LINK} href={contactMailto()}>
                    {CONTACT_EMAIL}
                  </a>
                ),
              },
              {
                key: 'red',
                icon: <Pictogram kind="paradero" />,
                what: 'Paraderos y recorridos',
                value: (
                  <>
                    <StatusChip tone="muted">DTPR, responsable de la red y de Transapp</StatusChip>
                    <a className={LINK} href="mailto:tt@mtt.gob.cl">
                      tt@mtt.gob.cl
                    </a>
                  </>
                ),
              },
              {
                key: 'osm',
                icon: <MapIcon />,
                what: 'Terminales, lugares y estaciones',
                value: (
                  <a className={LINK} href="https://www.openstreetmap.org/edit" target="_blank" rel="noopener noreferrer">
                    OpenStreetMap
                    <span className="sr-only"> (abre en otra pestaña)</span>
                  </a>
                ),
              },
            ]}
          />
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

const LINK = 'text-foreground underline underline-offset-2 hover:opacity-80';

/**
 * Las advertencias de los datos, dichas una sola vez: las fichas, el control
 * de micros y Cerca de ti ya no repiten la fuente al pie de cada bloque. Cada
 * una en una fila: qué es y, en chips, de dónde sale y su salvedad.
 */
function TermsOfUse() {
  return (
    <section aria-label="Condiciones de uso" data-terms-of-use>
      <SectionLabel>Condiciones de uso</SectionLabel>
      <DataRows
        className="text-detalle text-muted-foreground"
        rows={[
          {
            key: 'vivo',
            icon: <Pictogram kind="en-vivo" />,
            what: 'En vivo',
            value: (
              <>
                <StatusChip tone="muted">app Transapp de la DTPR</StatusChip>
                <StatusChip tone="stale">no oficial</StatusChip>
                <StatusChip tone="dashed">puede caerse o cambiar sin aviso</StatusChip>
              </>
            ),
          },
          {
            key: 'frecuencia',
            icon: <Repeat />,
            what: 'Frecuencia',
            value: (
              <>
                <StatusChip tone="live">la mide el GPS</StatusChip>
                <StatusChip tone="muted">sin medición: «programada», de 2025</StatusChip>
              </>
            ),
            note: 'La «programada» es un intervalo fijo, no cuántas micros pasan.',
          },
          {
            key: 'horario',
            icon: <Pictogram kind="horario" />,
            what: 'Horario',
            value: (
              <>
                <StatusChip tone="muted">horas de servicio: Transapp</StatusChip>
                <StatusChip tone="muted">
                  <Line code="201" /> lista del operador
                </StatusChip>
                <StatusChip tone="muted" icon={<Pictogram kind="biotren" />}>
                  itinerario de EFE
                </StatusChip>
              </>
            ),
            note: 'Las pasadas «aprox.» del paradero se calculan desde la salida de la cabecera.',
          },
          {
            key: 'festivo',
            icon: <CalendarDays />,
            what: 'Festivo',
            value: (
              <>
                <StatusChip tone="muted">horario del domingo</StatusChip>
                <StatusChip tone="muted">
                  <Line code="L2" /> no corre
                </StatusChip>
                <StatusChip tone="muted">
                  <Line code="L1" /> solo Tren Laja–Talcahuano
                </StatusChip>
                <StatusChip tone="dashed">
                  <Line code="302" /> <Line code="304" /> sin dato: siguen con su día
                </StatusChip>
              </>
            ),
          },
          {
            key: 'pie',
            icon: <Pictogram kind="peaton" />,
            what: 'A pie',
            value: (
              <>
                <StatusChip tone="muted">en línea recta en las fichas</StatusChip>
                <StatusChip tone="muted">por calles en el planificador y Distancia al paradero</StatusChip>
              </>
            ),
          },
          {
            key: 'lugares',
            icon: <MapIcon />,
            what: 'Lugares',
            value: (
              <>
                <StatusChip tone="muted">terminales, ciclovías y áreas verdes: OpenStreetMap</StatusChip>
                <StatusChip tone="dashed">lo completa la comunidad</StatusChip>
              </>
            ),
          },
        ]}
      />
    </section>
  );
}

function SourceCard({ source }: { source: Source }) {
  const { title, gives, facts, figures, detail, link, license } = source;
  return (
    <article className="rounded-md border bg-card p-2.5" data-source={title}>
      <h3 className="text-cuerpo leading-5 font-medium">{title}</h3>
      <ul aria-label="Qué le da al visor" className="mt-1.5 flex flex-wrap gap-1">
        {gives.map((give) => (
          <li key={give} className="rounded-md border px-1.5 py-0.5 text-nota font-medium leading-tight text-foreground">
            {give}
          </li>
        ))}
      </ul>
      {facts && (
        <div className="mt-1 flex flex-wrap gap-1">
          {facts.map((fact) => (
            <StatusChip key={fact.text} tone={fact.tone ?? 'muted'} icon={fact.icon && FACT_ICON[fact.icon]}>
              {fact.text}
            </StatusChip>
          ))}
        </div>
      )}
      {figures && <FigureRow className="mt-2" figures={figures} />}
      {(link || license) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-nota">
          {link && (
            <a className={cn(LINK, 'inline-flex items-center gap-1')} href={link.href} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-3" aria-hidden />
              {link.label}
            </a>
          )}
          {license && (
            <span className="inline-flex flex-wrap items-center gap-1 text-muted-foreground" data-source-license>
              <Scale className="size-3 shrink-0" aria-label="Licencia" />
              {license.map((part) =>
                typeof part === 'string' ? (
                  <SourceChip key={part}>{part}</SourceChip>
                ) : (
                  <SourceChip key={part.name} href={part.href}>
                    {part.name}
                  </SourceChip>
                ),
              )}
            </span>
          )}
        </div>
      )}
      {detail && (
        <details className="group mt-2 border-t pt-1.5">
          <DisclosureSummary className="text-nota font-medium text-muted-foreground">Cómo lo usa el visor</DisclosureSummary>
          <div className="mt-1.5 space-y-1.5 break-words text-detalle leading-snug text-muted-foreground">
            {detail.map((piece, i) => (
              <div key={i}>{piece}</div>
            ))}
          </div>
        </details>
      )}
    </article>
  );
}

function SourceList({ title, sources }: { title: string; sources: Source[] }) {
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <div className="space-y-2">
        {sources.map((source) => (
          <SourceCard key={source.title} source={source} />
        ))}
      </div>
    </div>
  );
}
