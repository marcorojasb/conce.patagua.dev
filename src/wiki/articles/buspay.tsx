// BusPay · pago electrónico del Gran Concepción 2026.
// Sistema de recaudo adjudicado al Consorcio Buspay (operador técnico
// Busmatick) por el MTT el 28-ene-2026 y visado por Contraloría el
// 30-ene. Al público se presenta como tarjeta "Gran Concepción Conectado"
// y app BusApp. Marcha blanca desde el 1-dic-2026 (partió ese día en
// cerca de 2.000 buses, con validadores fallando y paro parcial en tres
// líneas; al 10-dic, más de 90 mil pagos y la seremi no descarta alargarla),
// pago 100% electrónico desde el 1-mar-2027. Reglas de recarga y
// red de comercios: buscador de mibusapp.cl, la misma fuente de la capa
// "Recarga BusApp" del visor (npm run sync:busapp). Este artículo es el
// dueño del tema: los artículos de perímetros y corredores enlazan acá.

import {
  ArticleSummary,
  CollapsibleSection,
  DataTable,
  FactStrip,
  KeyValueList,
  NewsPulse,
  PendingBanner,
  Section,
  SourceLink,
  Sources,
  Timeline,
  VerifiedBanner,
} from './_components';

const LINK = 'underline underline-offset-2';

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps chronology, citations, and copy review coherent.
export default function BusPay() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <VerifiedBanner>
        <strong>Verificado con fuentes oficiales, mibusapp.cl y prensa
        regional hasta el 10-dic-2026.</strong> Arranque de la marcha
        blanca, tarifas, montos de recarga, centros de atención y red de
        comercios están citados.{' '}
        <strong>Pendientes</strong>: firma del contrato y composición del
        Consorcio, liquidación a operadores, transbordo e integración con
        Biotrén, y qué pasa si el validador de la micro no funciona.
      </VerifiedBanner>

      <FactStrip
        snapshot="2026-12-14"
        items={[
          { label: 'Marcha blanca', value: 'desde 1-dic-2026' },
          { label: '100% electrónico', value: '1-mar-2027 (podría correrse)' },
          { label: 'Pagos electrónicos', value: 'más de 90 mil al 10-dic' },
          { label: 'Tarifa adulto', value: '$580' },
          { label: 'Tarjeta', value: '$1.550' },
          { label: 'Recarga', value: '$580 a $25.000' },
          { label: 'Operador', value: 'Consorcio Buspay (Busmatick)' },
        ]}
      />

      <ArticleSummary
        bullets={[
          <>
            Sistema de pago electrónico para las micros del Gran
            Concepción. Tarjeta <strong>Gran Concepción Conectado</strong>,
            tarjeta bancaria o celular sin contacto, o código QR en la app
            BusApp.
          </>,
          <>
            <strong>Marcha blanca desde el martes 1-dic-2026</strong> en
            cerca de 2.000 buses: se puede pagar en efectivo o electrónico.
            Desde el <strong>1-mar-2027</strong> se elimina el efectivo a
            bordo. Siguen las fallas de validadores, tarjetas bancarias y
            TNE; la seremi las espera resueltas a fines de enero y no
            descarta alargar la marcha blanca.
          </>,
          <>
            La tarjeta cuesta <strong>$1.550</strong>. La tarifa adulto no
            cambia: <strong>$580</strong>.
          </>,
          <>
            Cubre 9 comunas y 38 empresas según la prensa del arranque
            (11 comunas según Subtrans en ene-2026). El Biotrén sigue con
            Conecta; la integración no estuvo al inicio.
          </>,
          <>
            Los 4 centros de atención y los comercios de recarga están en
            el mapa del visor:{' '}
            <a href="/?recarga=1" className={LINK}>capa Recarga BusApp</a>.
          </>,
        ]}
      />

      <NewsPulse
        items={[
          {
            date: '10-dic-2026',
            title: 'Evalúan alargar la marcha blanca por las fallas',
            detail:
              'Más de 90 mil pagos electrónicos, cerca del 70 % con la tarjeta del sistema y el resto con tarjeta bancaria. Siguen validadores que no funcionan o están desconectados y tarjetas bancarias rechazadas; el QR de BusApp anda, pero algunas líneas lo tienen desactivado. El seremi Henry Campos espera todo resuelto a fines de enero y, si no, no descarta alargar la marcha blanca por la entrada a clases del 1-mar.',
            source: {
              href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/12/10/ante-fallas-evaluan-extender-marcha-blanca-de-pago-electronico-en-micros-del-gran-concepcion.shtml',
              label: 'BioBioChile · 10-dic-2026',
            },
          },
          {
            date: '4-dic-2026',
            title: 'Choferes tapan validadores; la seremi pide reforzar el soporte',
            detail:
              'En los tres primeros días hubo más de 12.500 pagos con tarjeta (62,9 % bancarias) y más de 21 mil tarjetas del sistema en circulación. Validadores bloqueados o desconectados, TNE que no se reconocen y lentitud en BusApp: la seremi pidió a Busmatick más soporte técnico, desbloquear validadores, actualizar el reconocimiento de las TNE y corregir la app.',
            source: {
              href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/12/04/persisten-fallas-en-pago-electronico-de-micros-en-el-gran-concepcion-conductores-cubren-validadores.shtml',
              label: 'BioBioChile · 4-dic-2026',
            },
          },
          {
            date: '1-dic-2026',
            title: 'Parte la marcha blanca en cerca de 2.000 buses',
            detail:
              'Nueve comunas, de Tomé a Santa Juana, y 38 empresas; unos 16 millones de viajes al mes. Pago mixto (efectivo o electrónico) por tres meses y 100% electrónico desde el 1-mar-2027. En los servicios con tarifa por tramo de Tomé se valida al subir y otra vez al bajar.',
            source: {
              href: 'https://www.elconquistadorconcepcion.cl/2026/12/01/cerca-de-2-mil-buses-iniciaron-marcha-blanca-del-pago-electronico-en-gran-concepcion/',
              label: 'El Conquistador · 1-dic-2026',
            },
          },
          {
            date: '1-dic-2026',
            title: 'Primer día con validadores fallando y paro parcial',
            detail:
              'Choferes de las líneas 43, 44 y 63 pararon en parte: piden sueldo fijo en vez de porcentaje. En sectores como Chillancito y Barrio Norte circularon pocas micros con el validador funcionando; reporteros no pudieron pagar con la tarjeta en seis micros distintas.',
            source: {
              href: 'https://www.saladeprensa.cl/entre-paro-de-micros-y-fallos-en-el-sistema-lo-que-dejo-el-primer-dia-del-pago-electronico-en-las-calles-del-gran-concepcion/',
              label: 'Sala de Prensa · 1-dic-2026',
            },
          },
          {
            date: '2-dic-2026',
            title: 'Recarga de $580 a $25.000 y 505 comercios publicados',
            detail:
              'El buscador de mibusapp.cl publica 4 centros de atención (Concepción, Talcahuano, Tomé y San Pedro de la Paz) y 505 comercios de recarga, 50 de los cuales venden la tarjeta. Recarga mínima $580, máxima $25.000 y saldo máximo $50.000.',
            source: {
              href: 'https://mibusapp.cl/puntos-de-atencion/',
              label: 'mibusapp.cl · consultado 2-dic-2026',
            },
          },
          {
            date: '2 y 23-nov-2026',
            title: 'Venta de tarjetas y centros de atención',
            detail:
              'La venta partió el 2-nov en San Pedro de la Paz (Lota 23). Según la seremi, los centros de Concepción, Talcahuano y Tomé abrirían la semana del 23-nov; hay 490 comercios de venta y recarga y tótems en Hualqui, Hualpén, Penco y Chiguayante.',
            source: {
              href: 'https://www.canal9.cl/episodios/2026/11/23/pago-electronico-en-micros-del-gran-concepcion-comienza-el-1-de-diciembre-conozca-donde-comprar-y-cargar-la-tarjeta',
              label: 'Canal 9 · 23-nov-2026',
            },
          },
        ]}
      />

      <Section title="Cómo se paga y se recarga">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <strong>Tarjeta Gran Concepción Conectado.</strong> $1.550
            (Meganoticias y un recuadro de Diario Concepción dicen
            $1.500; el texto de Diario Concepción, BioBioChile y Canal 9,
            $1.550). La tarjeta azul (tarifa regular) se vende en los
            centros de atención y en 50 de los comercios; la de adulto
            mayor (TAM, 65 años o más), solo en los centros de atención
            con cédula de identidad
            (
            <SourceLink href="https://sabes.cl/2026/11/02/saldo-vinculado-al-run-y-negocios-de-barrio-como-puntos-de-recarga-otras-de-las-caracteristicas-que-traera-el-pago-electronico-para-el-gran-concepcion">
              Sabes · 2-nov-2026
            </SourceLink>
            ). Los estudiantes siguen con su TNE.
          </li>
          <li>
            <strong>Tarjeta bancaria, celular o reloj sin contacto.</strong>{' '}
            Débito, crédito o prepago. Modalidad &ldquo;Viaja, Acumula y
            Paga&rdquo;: los viajes del día se acumulan y se cobran
            después.
          </li>
          <li>
            <strong>QR en BusApp.</strong> Se genera en la app tras
            cargar saldo
            (
            <SourceLink href="https://www.diarioconcepcion.cl/ciudad/2026/09/25/busappconce-cronograma-pago-electronico-gran-concepcion.html">
              Diario Concepción · 25-sep-2026
            </SourceLink>
            ).
          </li>
          <li>
            <strong>Recarga.</strong> Online en{' '}
            <SourceLink href="https://mibusapp.cl/">mibusapp.cl</SourceLink>{' '}
            o en la app, en comercios con el cartel &ldquo;Recarga tu
            tarjeta aquí&rdquo; (pago con POS, efectivo o tarjeta
            bancaria), en tótems y en los centros de atención. Mínimo
            $580 (un pasaje), máximo $25.000 por recarga y saldo máximo
            $50.000. El buscador de mibusapp.cl publicaba 505 comercios
            el 2-dic-2026; la prensa daba 490 (Canal 9, 23-nov) y el
            propio sitio dice &ldquo;más de 700&rdquo;.
          </li>
          <li>
            <strong>Saldo vinculado al RUN.</strong> Si se enrola la
            tarjeta en BusApp, el saldo se conserva y se puede bloquear
            si se pierde (línea 600 de atención).
          </li>
        </ul>
        <KeyValueList
          items={[
            ['Centros de atención', 'Concepción (Angol 564), Talcahuano (Thompson 7), Tomé (Ignacio Serrano 1225) y San Pedro de la Paz (Lota 23). Lunes a viernes de 08:30 a 19:30; sábado, domingo y festivos de 9:00 a 14:00. Teléfono 600 600 0701. Sabes contaba también uno en Lota; mibusapp.cl no lo publica.'],
            ['Tomé', 'Tarifa por tramo: se valida al subir (puerta delantera) y otra vez al bajar para que se cobre solo el tramo del viaje.'],
            ['Biotrén', 'Sin integración al inicio por diferencias tecnológicas; se trabaja con EFE para "los próximos meses". La tarjeta BusApp no sirve en el Biotrén.'],
          ]}
        />
        <Sources>
          <SourceLink href="https://www.canal9.cl/episodios/2026/11/23/pago-electronico-en-micros-del-gran-concepcion-comienza-el-1-de-diciembre-conozca-donde-comprar-y-cargar-la-tarjeta">
            Canal 9 · 23-nov-2026, Centros de atención, 490 puntos, tótems, Biotrén
          </SourceLink>
          <SourceLink href="https://www.biobiochile.cl/noticias/servicios/toma-nota/2026/11/13/linea-de-buses-de-concepcion-sorteara-1-000-de-las-nuevas-tarjetas-de-pago-electronico-como-concursar.shtml">
            BioBioChile · 13-nov-2026, Marcha blanca 1-dic, tarjeta $1.550
          </SourceLink>
          <SourceLink href="https://www.canal9.cl/episodios/2026/10/08/pago-electronico-en-gran-concepcion-seremi-de-transportes-detallo-fechas-uso-de-tarjetas-y-plan-de-fiscalizacion">
            Canal 9 · 8-oct-2026, Seremi: fechas, medios de pago, plan de fiscalización
          </SourceLink>
          <SourceLink href="https://mibusapp.cl/puntos-de-atencion/">
            mibusapp.cl · 2-dic-2026, Centros de atención, comercios, montos de recarga
          </SourceLink>
          <SourceLink href="https://www.diarioconcepcion.cl/ciudad/2026/11/30/marcha-blanca-pago-electronico-gran-concepcion.html">
            Diario Concepción · 30-nov-2026, Horarios de los centros, TNE, tarjeta de adulto mayor
          </SourceLink>
          <SourceLink href="https://www.meganoticias.cl/nacional/537619-gran-concepcion-pago-electronico-tarjeta-transporte-donde-conseguir-30-11-2026.html">
            Meganoticias · 30-nov-2026, Centros de atención y horarios
          </SourceLink>
        </Sources>
        <PendingBanner>
          <strong>Pendiente:</strong> reembolso del saldo por pérdida y
          qué pasa si el validador de la micro no funciona (¿se viaja
          gratis, se paga en efectivo o hay que bajarse?). Ni mibusapp.cl
          ni la seremi lo publican; desde el 1-mar-2027 importa.
        </PendingBanner>
      </Section>

      <Section title="Estado hoy y retrasos">
        <p>
          El plazo original era iniciar la marcha blanca antes de marzo
          de 2026. Se corrió a Q3, luego al último trimestre, y hoy
          quedó en el <strong>1-dic-2026</strong>. En sep-2026 el
          operador instalaba cables y validadores en las flotas
          (
          <SourceLink href="https://www.diarioconcepcion.cl/ciudad/2026/09/25/busappconce-cronograma-pago-electronico-gran-concepcion.html">
            Diario Concepción · 25-sep-2026
          </SourceLink>
          ). La seremi anunció una fiscalización especial para el
          arranque, con inspectores a bordo, por el temor de los
          gremios a la evasión; no publicó multas.
        </p>
        <p>
          El 1-nov-2026, fecha que daba antes el perímetro, quedó
          superada: ese día solo partió la venta de tarjetas y la marcha
          blanca se fijó para el 1-dic.
        </p>
        <p>
          La marcha blanca partió el <strong>martes 1-dic-2026</strong>{' '}
          en cerca de 2.000 buses, con el subsecretario Martín Mackenna,
          el seremi Henry Campos y el gobernador Sergio Giacaman
          (
          <SourceLink href="https://www.elconquistadorconcepcion.cl/2026/12/01/cerca-de-2-mil-buses-iniciaron-marcha-blanca-del-pago-electronico-en-gran-concepcion/">
            El Conquistador · 1-dic-2026
          </SourceLink>
          ). Fue un arranque parcial: validadores que no cobraban, choferes
          sin capacitación ni información, y paro parcial en las líneas
          43 (Flota Las Lilas), 44 (Flota Centauro) y 63 (Rengo Lientur)
          por el sueldo a porcentaje
          (
          <SourceLink href="https://www.saladeprensa.cl/entre-paro-de-micros-y-fallos-en-el-sistema-lo-que-dejo-el-primer-dia-del-pago-electronico-en-las-calles-del-gran-concepcion/">
            Sala de Prensa · 1-dic-2026
          </SourceLink>
          ). En marcha blanca conviene llevar efectivo.
        </p>
        <p>
          A la semana seguían las fallas: validadores bloqueados o
          desconectados (algunos choferes los tapan), tarjetas bancarias
          rechazadas y TNE que no se reconocen. Al 10-dic iban más de 90
          mil pagos electrónicos. El seremi Henry Campos espera las fallas
          resueltas a fines de enero y no descarta alargar la marcha
          blanca, que hoy termina el 28-feb-2027 (
          <SourceLink href="https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/12/10/ante-fallas-evaluan-extender-marcha-blanca-de-pago-electronico-en-micros-del-gran-concepcion.shtml">
            BioBioChile · 10-dic-2026
          </SourceLink>
          ).
        </p>
        <PendingBanner>
          <strong>Pendiente:</strong> firma del contrato. En feb-2026 se
          esperaba para fines de marzo, sujeta a las boletas de garantía
          (
          <SourceLink href="https://sabes.cl/2026/02/26/retrasan-inicio-del-pago-electronico-en-micros-del-gran-concepcion/">
            Sabes · 26-feb-2026
          </SourceLink>
          ); no hay fecha de firma publicada.
        </PendingBanner>
      </Section>

      <Section title="Cobertura">
        <p>
          Subtrans habló de 11 comunas en su comunicado del 30-ene-2026
          (
          <SourceLink href="https://www.subtrans.gob.cl/mtt-adjudica-operacion-del-sistema-de-pago-electronico-en-micros-del-gran-concepcion/">
            Subtrans · 30-ene-2026
          </SourceLink>
          ). La prensa de sep-nov 2026 nombra{' '}
          <strong>nueve</strong>: Concepción, Penco, Chiguayante,
          Hualqui, Hualpén, San Pedro de la Paz, Talcahuano, Tomé y
          Santa Juana. Coronel y Lota no aparecen en esas notas.
        </p>
        <DataTable fitsPhone columns={['Régimen', 'Comunas', 'Detalle']}>
          <tr>
            <td className="px-3 py-2 font-medium">
              <a href="/wiki/perimetro-exclusion-gran-concepcion-2024" className={LINK}>PE Gran Concepción</a>
            </td>
            <td className="px-3 py-2">7 comunas</td>
            <td className="px-3 py-2 text-muted-foreground">Concepción, Talcahuano, Hualpén, San Pedro de la Paz, Chiguayante, Hualqui, Penco.</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">
              <a href="/wiki/perimetro-exclusion-tome" className={LINK}>PE Tomé</a>
            </td>
            <td className="px-3 py-2">Tomé</td>
            <td className="px-3 py-2 text-muted-foreground">401/411/421, ver <a href="/wiki/concepcion-tome" className={LINK}>Concepción ↔ Tomé</a>.</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Coronel-Lota</td>
            <td className="px-3 py-2">Coronel, Lota</td>
            <td className="px-3 py-2 text-muted-foreground">Regulación especial (Res. Ex. 457). Incluida por Subtrans en ene-2026; ausente en notas recientes: por confirmar.</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Santa Juana</td>
            <td className="px-3 py-2">Santa Juana</td>
            <td className="px-3 py-2 text-muted-foreground">201 y 201 AU, primer servicio rural con pago electrónico. Ver <a href="/wiki/ruta-201-santa-juana" className={LINK}>Ruta 201</a>.</td>
          </tr>
        </DataTable>
        <p className="text-[12px] text-muted-foreground">
          Fuera de BusPay:{' '}
          <a href="/wiki/biotren" className={LINK}>Biotrén</a>{' '}
          (sigue con Conecta),{' '}
          <a href="/wiki/concepcion-florida" className={LINK}>Concepción-Florida</a>
          , Concepción-Yumbel y El Pimentón (privados fuera del
          perímetro).
        </p>
      </Section>

      <Section title="Tarifas">
        <p>
          El sistema no cambia la tarifa: el adulto sigue en{' '}
          <strong>$580</strong> con cualquier medio (vigente desde el
          23-feb-2025) y no se anuncia descuento por usar tarjeta
          (
          <SourceLink href="https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/01/28/gobierno-adjudica-operacion-del-sistema-de-pago-electronico-en-micros-del-gran-concepcion.shtml">
            BioBioChile · 28-ene-2026
          </SourceLink>
          ). La seremi llama a la tarjeta &ldquo;adulto mayor&rdquo; y a
          la TNE &ldquo;pasaje rebajado&rdquo;. El Estado paga el sistema
          (~$750 millones al año según prensa), no el pasajero. La tarifa
          sigue el polinomio del perímetro; los servicios fuera del PE
          Gran Concepción tienen tarifa propia (201 Santa Juana $1.000;
          401/411/421 Tomé $780-$830).
        </p>
        <DataTable fitsPhone columns={['Categoría', { label: 'Tarifa', numeric: true }, 'Nota']} bodyClassName="divide-y">
          <tr>
            <td className="px-3 py-2 font-medium">Adulto</td>
            <td className="px-3 py-2 text-right tabular-nums">$580</td>
            <td className="px-3 py-2 text-muted-foreground">Sin diferencial tarjeta/efectivo confirmado.</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Estudiante (TNE)</td>
            <td className="px-3 py-2 text-right tabular-nums">$190</td>
            <td className="px-3 py-2 text-muted-foreground">~33% del adulto. Coordinación JUNAEB.</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Adulto mayor</td>
            <td className="px-3 py-2 text-right tabular-nums">$290</td>
            <td className="px-3 py-2 text-muted-foreground">50% del adulto. Coordinación SENAMA.</td>
          </tr>
        </DataTable>
        <p className="text-[12px] text-muted-foreground">
          Reconfirmadas en el arranque: $580 adulto, $290 persona mayor
          y $190 estudiante con TNE; con la tarjeta de adulto mayor la
          rebaja se aplica sola
          (
          <SourceLink href="https://www.elconquistadorconcepcion.cl/2026/12/01/cerca-de-2-mil-buses-iniciaron-marcha-blanca-del-pago-electronico-en-gran-concepcion/">
            El Conquistador · 1-dic-2026
          </SourceLink>
          ,{' '}
          <SourceLink href="https://mibusapp.cl/">mibusapp.cl</SourceLink>
          ). mibusapp.cl agrega una tarifa básica de $0 con TNE, sin
          explicar cuándo se aplica.
        </p>
        <PendingBanner>
          <strong>Pendiente:</strong> transbordo gratuito y tarifa
          combinada bus-Biotrén. Hasta ahora no hay anuncio.
        </PendingBanner>
      </Section>

      <Section title="Consorcio Buspay y Busmatick">
        <KeyValueList
          items={[
            ['Adjudicatario', 'Consorcio Buspay (razón social, RUT y socios no publicados en fuente abierta).'],
            ['Operador técnico', 'Busmatick (Busmatick Andina en Sabes). Antecedente: Antofagasta Conectado (Antofagasta, Calama, Tocopilla).'],
            ['Imagen pública', 'Tarjeta Gran Concepción Conectado; app BusApp. Diario Concepción y BioBioChile usan "BusappConce" para el operador del recaudo.'],
            ['Dirección', 'Hollman Suárez, director de Busmatick Group.'],
            ['Flota', '~1.800 validadores (BioBioChile, DF) a ~2.000 (TVU, reunión del 27-feb-2026).'],
          ]}
        />
        <p className="text-[12px]">
          El despliegue replica Antofagasta: tarjeta dedicada, tarjetas
          bancarias, QR y tres meses de marcha blanca
          (
          <SourceLink href="https://dtpr.gob.cl/implementacion-del-sistema-de-pago-electronico-antofagasta-conectado/">
            DTPR · Antofagasta Conectado
          </SourceLink>
          ).
        </p>
        <PendingBanner>
          <strong>Pendiente:</strong> composición societaria del
          Consorcio y esquema de liquidación a operadores (plazo,
          comisión, quién retiene el saldo no usado). Vía de cierre:
          Ley de Transparencia a la DTPR Biobío o MTT.
        </PendingBanner>
      </Section>

      <CollapsibleSection title="Licitación y adjudicación">
        <KeyValueList
          items={[
            ['Mandante', 'MTT · División de Transporte Público Regional (DTPR)'],
            ['Cierre de ofertas', '23-sep-2025, 6 oferentes (evaluó la DTPR)'],
            ['Adjudicación', '28-ene-2026 al Consorcio Buspay'],
            ['Visa Contraloría', '30-ene-2026: "ya fue visada por la Contraloría, quedando en condiciones para su firma" (Subtrans)'],
            ['Inversión estatal', '~$750 millones al año (prensa regional); Subtrans no publica el monto'],
          ]}
        />
        <PendingBanner>
          <strong>Pendiente:</strong> ID de la licitación en
          MercadoPublico.cl, plazo y monto total del contrato, y
          identidad de las 5 oferentes no adjudicadas (Sonda mostró
          interés en nov-2024, pero no consta como oferente).
        </PendingBanner>
        <Sources>
          <SourceLink href="https://www.diarioconcepcion.cl/ciudad/2025/09/23/gran-concepcion-avanza-hacia-el-pago-electronico-en-buses-mtt-recibe-seis-ofertas.html">
            Diario Concepción · 23-sep-2025, Cierre de licitación, 6 ofertas
          </SourceLink>
          <SourceLink href="https://www.subtrans.gob.cl/mtt-adjudica-operacion-del-sistema-de-pago-electronico-en-micros-del-gran-concepcion/">
            Subtrans · 30-ene-2026, Comunicado oficial y visa Contraloría
          </SourceLink>
        </Sources>
      </CollapsibleSection>

      <CollapsibleSection title="Historia y cronograma">
        <p>
          Concepción fue hasta 2026 la única gran ciudad del país sin
          pago electrónico en sus buses urbanos. El Biotrén sí lo
          tenía: tarjeta desde 2005, hoy Conecta
          (
          <SourceLink href="https://es.wikipedia.org/wiki/Transporte_p%C3%BAblico_en_el_Gran_Concepci%C3%B3n">
            Wikipedia · transporte público Gran Concepción
          </SourceLink>
          ).
        </p>
        <Timeline
          items={[
            {
              date: '2016',
              event: <>Piloto Biobús fallido: más de <strong>50.000 tarjetas</strong> repartidas y la licitación 2002 no obligaba a instalar validadores.</>,
              source: { href: 'https://www.diarioconcepcion.cl/ciudad/2024/11/29/pago-con-tarjeta-en-buses-empresa-que-opera-en-transantiago-espera-participar-en-licitacion-en-la-zona.html', label: 'Diario Concepción · 29-nov-2024' },
            },
            {
              date: '1-ene-2024',
              event: <>Entra en vigor el Perímetro de Exclusión, con obligación contractual de pago electrónico.</>,
              source: { href: 'https://dprbiobio.dpr.gob.cl/2024/01/03/transporte-publico-del-gran-concepcion-opera-bajo-nueva-normativa-de-perimetro-de-exclusion/', label: 'DPR Biobío · 3-ene-2024' },
            },
            {
              date: '23-sep-2025',
              event: <>MTT recibe 6 ofertas para 11 comunas.</>,
              source: { href: 'https://www.diarioconcepcion.cl/ciudad/2025/09/23/gran-concepcion-avanza-hacia-el-pago-electronico-en-buses-mtt-recibe-seis-ofertas.html', label: 'Diario Concepción · 23-sep-2025' },
            },
            {
              date: '23-dic-2025 a 12-ene-2026',
              event: <>Consulta ciudadana sobre el diseño de la tarjeta; gana el Campanil UdeC.</>,
              source: { href: 'https://www.subtrans.gob.cl/biobio-consulta-online-definira-primer-diseno-de-tarjeta-de-pago-electronico/', label: 'Subtrans · 23-dic-2025' },
            },
            {
              date: '28 y 30-ene-2026',
              event: <>Adjudicación al Consorcio Buspay y visa de Contraloría.</>,
              source: { href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/01/28/gobierno-adjudica-operacion-del-sistema-de-pago-electronico-en-micros-del-gran-concepcion.shtml', label: 'BioBioChile · 28-ene-2026' },
            },
            {
              date: '27-feb-2026',
              event: <>Reunión técnica con taxibuses (subsecretario Daza, Busmatick). Se anuncia retraso: marcha blanca en el último trimestre, contrato a fines de marzo.</>,
              source: { href: 'https://www.radioudec.cl/empresa-a-cargo-del-pago-electronico-se-reune-con-operadores-del-transporte-publico-del-gran-concepcion/', label: 'Radio UdeC · 27-feb-2026' },
            },
            {
              date: '22-jul-2026',
              event: <>Seremi confirma 29.000 tarjetas gratuitas desde agosto y marcha blanca el 1-nov (fecha luego corrida).</>,
              source: { href: 'https://www.canal9.cl/episodios/2026/07/21/comenzara-entrega-gratuita-de-29-mil-tarjetas-para-pago-electronico-de-micros-en-el-gran-concepcion', label: 'Canal 9 · 21-jul-2026' },
            },
            {
              date: '25-sep a 30-oct-2026',
              event: <>Operador fija marcha blanca 1-dic y pago 100% electrónico 1-mar-2027.</>,
              source: { href: 'https://www.diarioconcepcion.cl/ciudad/2026/10/30/venta-tarjetas-transporte-publico-gran-concepcion.html', label: 'Diario Concepción · 30-oct-2026' },
            },
            {
              date: '1-dic-2026',
              event: <>Parte la marcha blanca en cerca de 2.000 buses, con validadores fallando y paro parcial en las líneas 43, 44 y 63.</>,
              source: { href: 'https://www.elconquistadorconcepcion.cl/2026/12/01/cerca-de-2-mil-buses-iniciaron-marcha-blanca-del-pago-electronico-en-gran-concepcion/', label: 'El Conquistador · 1-dic-2026' },
            },
            {
              date: '10-dic-2026',
              event: <>Más de 90 mil pagos electrónicos; la seremi espera las fallas resueltas a fines de enero y no descarta alargar la marcha blanca.</>,
              source: { href: 'https://www.biobiochile.cl/noticias/nacional/region-del-bio-bio/2026/12/10/ante-fallas-evaluan-extender-marcha-blanca-de-pago-electronico-en-micros-del-gran-concepcion.shtml', label: 'BioBioChile · 10-dic-2026' },
            },
          ]}
        />
        <Sources>
          <SourceLink href="https://www.diarioconcepcion.cl/ciudad/2026/07/22/entrega-tarjetas-gratuitas-pago-micros-gran-concepcion.html">
            Diario Concepción · 22-jul-2026, 29.000 tarjetas gratuitas
          </SourceLink>
          <SourceLink href="https://www.biobiochile.cl/noticias/servicios/toma-nota/2026/02/19/cuando-inicia-el-nuevo-sistema-de-pago-electronico-del-transporte-en-el-gran-concepcion.shtml">
            BioBioChile · 19-feb-2026, Inicio Q3 2026 (superado)
          </SourceLink>
          <SourceLink href="https://revistanos.cl/pago-electronico-llegara-al-transporte-publico-del-gran-concepcion-el-tercer-trimestre-de-2026/">
            Revista Nos · 2026, Marcha blanca Q3 (superado)
          </SourceLink>
          <SourceLink href="https://www.saladeprensa.cl/alcanzara-a-estar-listo-en-2026-pago-electronico-en-el-gran-concepcion-sufre-nuevo-atraso/">
            Sala de Prensa, Atraso; 14.500 tarjetas estudiantes + 14.500 AM
          </SourceLink>
          <SourceLink href="https://www.diarioconcepcion.cl/politica/2026/02/01/pago-electronico-gobierno-planea-que-este-implementado-100-durante-este-ano-en-el-gran-concepcion.html">
            Diario Concepción · 1-feb-2026, Plan 100% durante 2026 (superado)
          </SourceLink>
          <SourceLink href="https://tiemporeal.periodismoudec.cl/2026/03/19/el-gran-concepcion-tendra-anhelado-pago-electronico-del-transporte-publico/">
            Tiempo Real UdeC · 19-mar-2026, Biobús 2016, espera histórica
          </SourceLink>
          <SourceLink href="https://www.radioudec.cl/penquistas-eligieron-al-campanil-como-la-imagen-de-la-primera-tarjeta-de-pago-electronico-del-transporte-publico/">
            Radio UdeC, Resultado consulta: Campanil UdeC
          </SourceLink>
        </Sources>
      </CollapsibleSection>

      <CollapsibleSection title="Comparación con Bip!, Bipay y Antofagasta">
        <DataTable columns={['Aspecto', 'BusPay · Concepción', 'Bip! Santiago', 'Bipay · Temuco', 'Antofagasta Conectado']}>
          <tr>
            <td className="px-3 py-2 font-medium">Partida</td>
            <td className="px-3 py-2">Marcha blanca 1-dic-2026</td>
            <td className="px-3 py-2">2007</td>
            <td className="px-3 py-2">Sep 2025</td>
            <td className="px-3 py-2">Abr 2026</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Operador</td>
            <td className="px-3 py-2">Consorcio Buspay (Busmatick)</td>
            <td className="px-3 py-2">AFT, controlado por bancos</td>
            <td className="px-3 py-2">Bipay (BancoEstado, CompraQui)</td>
            <td className="px-3 py-2">Busmatick</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Integración con tren</td>
            <td className="px-3 py-2">Pendiente (Biotrén usa Conecta)</td>
            <td className="px-3 py-2">Sí (bus + Metro)</td>
            <td className="px-3 py-2">N/A</td>
            <td className="px-3 py-2">N/A</td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Evasión</td>
            <td className="px-3 py-2">Sin dato</td>
            <td className="px-3 py-2">Histórica 20-30% en buses</td>
            <td className="px-3 py-2">1,6% (oct-2025)</td>
            <td className="px-3 py-2">Sin dato público</td>
          </tr>
        </DataTable>
        <p className="text-[12px]">
          Temuco, el referente más cercano, reportó 4 millones de
          validaciones en el primer mes y 1,6% de evasión
          (
          <SourceLink href="https://alertanoticiastemuco.cl/2025/10/11/pago-electronico-buses-temuco-padre-las-casas-4m-validaciones/">
            Alerta Temuco · 11-oct-2025
          </SourceLink>
          ). Bip! nunca fue interoperable con el Gran Concepción.
        </p>
        <Sources>
          <SourceLink href="https://antofagasta.busmatick.com/">
            antofagasta.busmatick.com, Portal del sistema en Antofagasta
          </SourceLink>
        </Sources>
      </CollapsibleSection>

      <CollapsibleSection title="Riesgos e impacto en operadores">
        <ul className="ml-5 list-disc space-y-1.5 text-[13px]">
          <li>
            <strong>Fin del corte de boleto.</strong> Alejandro
            Riquelme (taxibuses): &ldquo;vamos a transparentar la
            recaudación real de los buses&rdquo;
            (
            <SourceLink href="https://www.df.cl/regiones/biobio/empresas/nuevo-pago-electronico-en-transporte-publico-del-gran-concepcion-reducira">
              DF · 2026
            </SourceLink>
            ). Menos efectivo reduce el incentivo al robo en zonas como
            Candelaria y Boca Sur, y apunta a contratos con sueldo fijo.
          </li>
          <li>
            <strong>Datos por línea, hora y paradero</strong> para la
            DTPR y el ranking de cumplimiento del perímetro.
          </li>
          <li>
            <strong>Liquidación opaca.</strong> El Consorcio recauda y
            liquida a la vez; no hay un equivalente a la AFT de
            Santiago. Sin plazos ni comisión publicados.
          </li>
          <li>
            <strong>Validador caído y buses sin validador:</strong> sin
            norma pública. Es la principal fuente de fricción reportada
            en Temuco.
          </li>
          <li>
            <strong>Brecha digital en adulto mayor.</strong> La entrega
            gratuita de 29.000 tarjetas (14.500 estudiantes y 14.500
            adultos mayores) cubre solo una parte.
          </li>
          <li>
            <strong>Dos tarjetas paralelas</strong> (Bipay en
            Temuco, Chillán y Valdivia; Busmatick en el Gran
            Concepción) sin interoperabilidad.
          </li>
        </ul>
        <Sources>
          <SourceLink href="https://www.tvu.cl/prensa/2026/02/26/transporte-publico-del-gran-concepcion-prepara-salto-digital-2-mil-maquinas-operaran-con-pago-electronico.html">
            TVU · 26-feb-2026, 2.000 validadores
          </SourceLink>
          <SourceLink href="https://www.elmostrador.cl/datos-utiles/2026/03/17/nuevo-sistema-de-pago-en-transporte-de-concepcion-en-que-comunas-se-implementara/">
            El Mostrador · 17-mar-2026, Comunas, centros de atención, puntos de recarga
          </SourceLink>
        </Sources>
      </CollapsibleSection>

      <CollapsibleSection title="Cobertura del visor">
        <ul className="ml-5 list-disc space-y-1.5 text-[13px]">
          <li>
            <strong>Capa Recarga BusApp</strong> (
            <a href="/?recarga=1" className={LINK}>abrir</a>): los 4
            centros de atención con su horario y los comercios de
            recarga, destacando los que venden la tarjeta. Sale del
            buscador público de mibusapp.cl y se actualiza a diario; no
            guarda el nombre de los locales, porque muchos son de
            personas naturales.
          </li>
          <li>
            <strong>Tarjeta BusApp</strong> (
            <a href="/?panel=tarjeta" className={LINK}>abrir</a>): escribe
            el número de tu tarjeta y el visor abre la recarga de
            mibusapp.cl con el número ya puesto, donde se ve el saldo y se
            paga. Calcula cuántos pasajes alcanzan con cada monto. El número
            queda en tu equipo, nunca en el enlace del visor.
          </li>
          <li>
            <strong>Cerca de ti</strong>: con &ldquo;Mi ubicación&rdquo;
            encendida, el visor muestra los paraderos y el punto de recarga
            más cercanos, marca los paraderos en el mapa y destaca las
            micros que vienen. La ubicación no sale del teléfono.
          </li>
          <li>
            <strong>Ficha de cada recorrido</strong>: la tarifa dice qué
            medios se aceptan según la fecha (efectivo o BusApp hasta el
            28-feb-2027, solo electrónico después), avisa que no hay
            transbordo ni integración con el Biotrén y lleva a los
            puntos de recarga.
          </li>
        </ul>
        <p className="text-[12px] text-muted-foreground">
          Lo que falta para hacer más: qué micros tienen el validador
          funcionando, reglas de transbordo y datos de validaciones por
          línea. Ni la DTPR ni el operador los publican como datos
          abiertos, y mibusapp.cl no declara una licencia para su
          buscador.
        </p>
      </CollapsibleSection>

      <CollapsibleSection title="Datos pendientes">
        <ul className="ml-5 list-disc space-y-1 text-[13px]">
          <li>Razón social, RUT y socios del Consorcio Buspay.</li>
          <li>Firma del contrato, plazo y monto total.</li>
          <li>ID de licitación en MercadoPublico.cl y las 5 oferentes no adjudicadas.</li>
          <li>Comunas efectivas: 9 en prensa reciente vs 11 en Subtrans (Coronel y Lota).</li>
          <li>Esquema de liquidación a operadores.</li>
          <li>Transbordo e integración con Biotrén.</li>
          <li>Conducta ante validador caído y monto de multas por evasión.</li>
          <li>Reembolso del saldo por pérdida o robo.</li>
          <li>Precio de la tarjeta: $1.550 en la mayoría de las fuentes, $1.500 en Meganoticias.</li>
          <li>Licencia de uso de los datos del buscador de mibusapp.cl.</li>
          <li>Texto del decreto de adjudicación.</li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection title="Vínculos con otros artículos">
        <ul className="ml-5 list-disc space-y-1.5 text-[13px]">
          <li><a href="/wiki/perimetro-exclusion-gran-concepcion-2024" className={LINK}>Perímetro de Exclusión del Gran Concepción 2024</a></li>
          <li><a href="/wiki/perimetro-exclusion-tome" className={LINK}>Perímetro de Exclusión de Tomé</a></li>
          <li><a href="/wiki/ruta-201-santa-juana" className={LINK}>Ruta 201 Santa Juana</a></li>
          <li><a href="/wiki/concepcion-tome" className={LINK}>Concepción ↔ Tomé</a></li>
          <li><a href="/wiki/biotren" className={LINK}>Biotrén</a></li>
          <li><a href="/wiki/concepcion-florida" className={LINK}>Concepción ↔ Florida</a></li>
          <li><a href="/wiki/sobre-este-wiki" className={LINK}>Sobre este wiki</a></li>
        </ul>
        <p className="text-[12px]">
          Para aportar un dato (ID de licitación, razón social, reglas
          de transbordo):{' '}
          <SourceLink href="https://github.com/marcorojasb/conce.patagua.dev/edit/main/src/wiki/articles/buspay.tsx">
            pull request en GitHub
          </SourceLink>
          .
        </p>
      </CollapsibleSection>
    </div>
  );
}
