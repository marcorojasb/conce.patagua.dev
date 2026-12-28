// Privacidad y medición de visitas: qué guarda el sitio, qué queda en el
// equipo de quien lo usa y a qué servicios de afuera les habla el navegador.
// Si cambia algo de esto (un servicio nuevo, otra clave de localStorage, otro
// dato en recordUse de worker/index.ts), este artículo cambia en el mismo PR.

import { CONTACT_EMAIL, contactMailto } from '@/lib/contact';
import { DataTable, FactStrip, Lead, Section, SourceLink, Sources } from './_components';

const REPO = 'https://github.com/marcorojasb/conce.patagua.dev';

function Rows({ rows }: { rows: [string, string, string][] }) {
  return rows.map(([what, keeps, not]) => (
    <tr key={what}>
      <td className="px-3 py-2 font-medium">{what}</td>
      <td className="px-3 py-2">{keeps}</td>
      <td className="px-3 py-2 text-muted-foreground">{not}</td>
    </tr>
  ));
}

// react-doctor-disable-next-line react-doctor/no-giant-component -- Long-form wiki article: a single content component keeps chronology, citations, and copy review coherent.
export default function Privacidad() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Lead
        infobox={
          <FactStrip
            items={[
              { label: 'Cuentas', value: 'No hay' },
              { label: 'Cookies propias', value: 'Ninguna' },
              { label: 'Visitas', value: 'Cloudflare Web Analytics, sin cookies' },
              { label: 'Servidor', value: 'Cuenta llamadas por ruta, sin IP' },
              { label: 'Publicidad', value: 'No hay' },
            ]}
            snapshot="2026-12-07"
          />
        }
      >
        <p>
          El visor cuida la <strong>privacidad</strong> sin cuentas, publicidad ni cookies propias: nada de lo que
          haces en él queda asociado a ti en el servidor. Las visitas se cuentan con Cloudflare Web Analytics, que no
          usa cookies ni identifica a las personas. El servidor cuenta cuántas llamadas recibe y de qué tipo, para
          saber si el plan gratis alcanza, pero no guarda la IP, el navegador ni qué paradero consultaste.
        </p>
        <p>
          Tu ubicación, la tarjeta que guardes y el tema claro u oscuro quedan en tu teléfono o computador. Algunas
          funciones le piden datos a otros servicios (el mapa base, el trazado a pie), y esos servicios ven tu IP,
          como cualquier sitio que visitas.
        </p>
      </Lead>

      <Section title="Qué se cuenta y para qué">
        <p>
          conce.patagua.dev es gratis y corre en el plan gratis de Cloudflare, que tiene un tope de 100.000 llamadas al
          servidor por día. Para saber si alcanza y cuándo hay que hacer algo, se mide lo mínimo:
        </p>
        <DataTable columns={['Qué', 'Qué guarda', 'Qué no guarda']}>
          <Rows
            rows={[
            [
              'Visitas (Cloudflare Web Analytics)',
              'Páginas vistas y visitas en conjunto, desde qué sitio se llegó, tipo de equipo y país, y tiempos de carga.',
              'Cookies, almacenamiento en el navegador, huella del equipo. Cloudflare dice que no sigue a las personas entre sitios.',
            ],
            [
              'Llamadas al servidor',
              'Por cada llamada: la ruta (por ejemplo, llegadas a un paradero), si salió de la caché, el código de respuesta y cuánto tardó.',
              'IP, navegador, país, cookies, ni qué paradero, línea o tarjeta se consultó.',
            ],
            [
              'Errores del servidor',
              'Los errores del código, para arreglarlos. Se borran a los 3 días.',
              'El registro de cada llamada con sus cabeceras (está apagado).',
            ],
          ]}
          />
        </DataTable>
        <p>
          El conteo de llamadas sirve para una sola cosa: ver cuánto queda del tope diario y qué lo gasta. El detalle
          técnico está en el{' '}
          <SourceLink href={`${REPO}#uso-del-worker-y-visitas`}>README del repositorio</SourceLink>.
        </p>
      </Section>

      <Section title="Lo que queda en tu equipo">
        <p>
          El visor guarda unas pocas cosas en el almacenamiento de tu navegador (<code className="font-mono">localStorage</code>
          ). No salen de ahí y las borras borrando los datos del sitio en tu navegador:
        </p>
        <ul className="ml-5 list-disc space-y-1.5 marker:text-muted-foreground">
          <li>El tema claro u oscuro, si lo cambiaste.</li>
          <li>Que ya cerraste la guía de inicio.</li>
          <li>
            El número de tu tarjeta BusApp y tu tarifa, solo si marcas que la recuerde. Sin esa marca, se olvida al cerrar la
            pestaña. Nunca va a la dirección de la página ni al historial.
          </li>
          <li>
            Tus líneas y paraderos favoritos, los que marcas con la estrella de su ficha. Un paradero guardado puede decir dónde
            vives o trabajas: por eso solo se guarda lo que marcas, no hay cuentas y nunca van al servidor del visor. Los quitas
            uno por uno con la estrella o todos con «Quitar todos» en la barra de recorridos. No pasan solos a otro equipo, y en
            iPhone Safari puede borrarlos si pasas varios días sin abrir el visor, salvo que lo agregues a la pantalla de inicio.
          </li>
        </ul>
        <p>
          Tu ubicación se usa en el navegador para Cerca de ti, para elegir un punto en el <a href="/wiki/como-calcula-el-planificador">planificador</a> y para avisarte antes de
          bajar de la micro. No se guarda ni se envía al servidor del visor.
        </p>
        <ul className="ml-5 list-disc space-y-1 marker:text-muted-foreground">
          <li>
            El aviso antes de bajar (la micro, dónde te bajas y tu ubicación) vive solo en la memoria de la pestaña y se pierde
            al recargarla.
          </li>
          <li>
            Si usas tu ubicación como origen del planificador, el punto queda en la dirección de la página (por ejemplo{' '}
            <code className="font-mono">a=-36.82,-73.05</code>), como cualquier punto que elijas: quien reciba ese enlace lo
            verá.
          </li>
        </ul>
        <p>
          Los recorridos y paraderos que abriste hace poco salen en el buscador como «Recientes», antes de escribir. Viven solo en
          la memoria de la pestaña y se pierden al recargarla: no se guardan en tu equipo ni van a la dirección de la página.
        </p>
        <p>
          Lo que escribes para buscar el origen o el destino (un paradero, un lugar o una esquina) se busca en tu teléfono, con
          listas que el visor ya trae: no se manda a ningún servicio ni queda guardado. En la dirección de la página queda solo
          el punto elegido, no lo que escribiste ni su nombre.
        </p>
        <p>
          Con «Ahora», el planificador pide por el servidor del visor las llegadas en vivo de hasta tres paraderos donde se
          sube, como cuando abres la ficha de un paradero: va solo el código del paradero, no A ni B.
        </p>
      </Section>

      <Section title="A qué servicios de afuera les habla el visor">
        <p>
          Algunas funciones necesitan datos de otros. Cuando el navegador les pide algo directamente, esos servicios reciben tu
          IP, como cualquier sitio web. Cuando pasa por el servidor del visor, solo ven al servidor.
        </p>
        <DataTable columns={['Servicio', 'Para qué', 'Qué recibe']}>
          <Rows
            rows={[
            [
              'OpenFreeMap (o Esri, el mapa de respaldo)',
              'El mapa base: calles, nombres, relieve.',
              'Desde tu navegador: qué zona del mapa estás mirando.',
            ],
            [
              'routing.openstreetmap.de (FOSSGIS)',
              'El trazado a pie del punto medio del planificador y la caminata por calles de un viaje en el mapa, solo si lo pides.',
              'Desde tu navegador: los puntos A y B y, para la caminata, los paraderos donde subes, cambias y bajas.',
            ],
            [
              'Transapp (DTPR)',
              'Llegadas en vivo y micros con GPS.',
              'Desde el servidor del visor: el paradero o la línea. No te ve a ti.',
            ],
            ['TomTom', 'La capa Tráfico.', 'Desde el servidor del visor: qué parte del mapa. No te ve a ti.'],
            [
              'BusApp (mibusapp.cl)',
              'El saldo de la tarjeta, si esa consulta está encendida, y la recarga, que se hace en su sitio.',
              'Al consultar el saldo, desde el servidor del visor: el número de tarjeta, sin guardarlo ni registrarlo. No te ve a ti. Al abrir el botón de recarga, tu navegador va a mibusapp.cl con el número en el enlace, como su propio botón «Recargar esta tarjeta».',
            ],
            [
              'Cloudflare',
              'Aloja el sitio.',
              'Como todo servidor web, ve la IP de cada consulta para responderla.',
            ],
            [
              'Cloudflare Web Analytics (cloudflareinsights.com)',
              'Cuenta las visitas.',
              'Desde tu navegador: la página que abres, el sitio desde el que llegaste, el tipo de equipo y los tiempos de carga. Sin cookies.',
            ],
          ]}
          />
        </DataTable>
        <p>
          Las letras del sitio (Inter, JetBrains Mono y Roboto Condensed) salen del mismo conce.patagua.dev: el navegador no se las pide a
          Google.
        </p>
      </Section>

      <Section title="Preguntas o correcciones">
        <p>
          Si algo de esto no calza con lo que ves, o quieres preguntar por tus datos, escribe a{' '}
          <a href={contactMailto({ subject: 'Privacidad en conce.patagua.dev' })}>
            {CONTACT_EMAIL}
          </a>{' '}
          (o abre un reporte en <SourceLink href={`${REPO}/issues`}>GitHub</SourceLink>). El código del sitio es público, bajo
          la licencia MIT: cualquiera puede revisar qué hace.
        </p>
      </Section>

      <Sources>
        <SourceLink href="https://www.cloudflare.com/web-analytics/">Cloudflare Web Analytics</SourceLink>
        {', '}
        <SourceLink href="https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/">
          origen y recolección de datos de Web Analytics
        </SourceLink>
        {', '}
        <SourceLink href="https://developers.cloudflare.com/analytics/analytics-engine/">Workers Analytics Engine</SourceLink>
        {', '}
        <SourceLink href={`${REPO}/blob/main/worker/index.ts`}>worker/index.ts (recordUse)</SourceLink>
        {', '}
        <SourceLink href={`${REPO}/blob/main/wrangler.jsonc`}>wrangler.jsonc</SourceLink>
        {', '}
        <SourceLink href="https://routing.openstreetmap.de/">routing.openstreetmap.de</SourceLink>
        {', '}
        <SourceLink href="https://openfreemap.org/">OpenFreeMap</SourceLink>.
      </Sources>
    </div>
  );
}
