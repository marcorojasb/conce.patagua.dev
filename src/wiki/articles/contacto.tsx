// Contacto y licencia: a quién escribir, qué se corrige dónde y bajo qué
// términos se puede reusar el código, el wiki y los datos. La dirección sale
// de src/lib/contact.ts; la licencia del código es el LICENSE del repositorio.

import type { ReactNode } from 'react';
import { CONTACT_EMAIL, contactMailto } from '@/lib/contact';
import { REPO_BASE } from '../article-page';
import { DataTable, FactStrip, Lead, Section, SourceLink, Sources } from './_components';

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return rows.map(([what, where]) => (
    <tr key={what}>
      <td className="px-3 py-2 font-medium">{what}</td>
      <td className="px-3 py-2">{where}</td>
    </tr>
  ));
}

const MAIL_LINK = 'underline underline-offset-2';

export default function Contacto() {
  return (
    <div className="space-y-5 text-[14px] leading-relaxed">
      <Lead
        infobox={
          <FactStrip
            items={[
              { label: 'Correo', value: CONTACT_EMAIL },
              { label: 'Código', value: 'MIT' },
              { label: 'Textos del wiki', value: 'CC BY 4.0' },
              { label: 'Datos de terceros', value: 'Los términos de cada fuente' },
              { label: 'Marca', value: 'Fuera de las licencias' },
            ]}
          />
        }
      >
        <p>
          Para avisar de un error, proponer algo o preguntar por tus datos,
          el <strong>contacto</strong> es <a className={MAIL_LINK} href={contactMailto()}>{CONTACT_EMAIL}</a>; no hace
          falta cuenta. Un paradero o un recorrido mal en la red oficial se corrige en la DTPR, y los lugares y las
          calles, en <a href="/wiki/openstreetmap-fuente-visor">OpenStreetMap</a>.
        </p>
        <p>
          El código es libre bajo la licencia MIT y los textos del wiki bajo CC BY 4.0: se pueden copiar y adaptar
          citando la fuente. Los datos de terceros siguen con los términos de su fuente, y el nombre y el logotipo del
          sitio no entran en esas licencias.
        </p>
      </Lead>

      <Section title="Escribir">
        <p>
          Escribe a{' '}
          <a className={MAIL_LINK} href={contactMailto()}>
            {CONTACT_EMAIL}
          </a>{' '}
          si algo no funciona, si un dato no calza con lo que ves en la calle, si quieres proponer una mejora o si tienes una
          pregunta sobre tus datos (lo que guarda el sitio está en{' '}
          <a className={MAIL_LINK} href="/wiki/privacidad">
            Privacidad y medición de visitas
          </a>
          ).
        </p>
        <p>
          Ayuda decir qué línea o paradero, el día y la hora, y pegar el enlace de la ficha (lo copia su botón «Compartir»). En la
          ficha de un recorrido, la bandera de arriba abre un correo con la línea y su enlace ya escritos.
        </p>
        <p>
          Con cuenta de GitHub también se puede abrir un reporte en el{' '}
          <SourceLink href={`${REPO_BASE}/issues`}>repositorio</SourceLink> o proponer el cambio directamente: cada artículo
          tiene «Editar en GitHub» al pie.
        </p>
      </Section>

      <Section title="Qué se corrige dónde">
        <DataTable columns={['Qué está mal', 'Dónde se corrige']}>
          <Rows
            rows={[
              [
                'El visor o el wiki: un cálculo, un texto, algo que no funciona',
                <>
                  <a className={MAIL_LINK} href={contactMailto()}>
                    {CONTACT_EMAIL}
                  </a>{' '}
                  o un reporte en GitHub.
                </>,
              ],
              [
                'Un paradero o un recorrido de micro en la red oficial',
                <>
                  La DTPR, responsable de la red y de la app Transapp: tt@mtt.gob.cl. Avísanos también: a veces el visor puede
                  corregirlo con lo que ve el GPS mientras la fuente se actualiza.
                </>,
              ],
              [
                'Terminales, lugares, calles, ciclovías y estaciones del Biotrén',
                <>
                  <SourceLink href="https://www.openstreetmap.org/fixthebug">OpenStreetMap</SourceLink>, que cualquiera puede
                  editar. El visor toma los cambios en su siguiente actualización.
                </>,
              ],
            ]}
          />
        </DataTable>
      </Section>

      <Section title="Licencia">
        <DataTable columns={['Qué', 'Licencia', 'Qué permite']}>
          <tr>
            <td className="px-3 py-2 font-medium">Código del visor y del wiki</td>
            <td className="px-3 py-2">
              <SourceLink href="https://opensource.org/license/mit">MIT</SourceLink>
            </td>
            <td className="px-3 py-2">
              Usarlo, copiarlo, cambiarlo y distribuirlo, también con fines comerciales, manteniendo el aviso de copyright y la
              licencia (<SourceLink href={`${REPO_BASE}/blob/main/LICENSE`}>LICENSE</SourceLink>).
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Textos del wiki</td>
            <td className="px-3 py-2">
              <SourceLink href="https://creativecommons.org/licenses/by/4.0/deed.es">CC BY 4.0</SourceLink>
            </td>
            <td className="px-3 py-2">
              Copiarlos y adaptarlos, también con fines comerciales, citando «conce.patagua.dev» con el enlace al artículo y
              diciendo si se cambió algo.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Datos de terceros</td>
            <td className="px-3 py-2">Los de cada fuente</td>
            <td className="px-3 py-2">
              Transapp, la DTPR, EFE, el Minsal, el Mineduc y BusApp no declaran licencia: se citan y se usan como información
              pública. Lo de OpenStreetMap va bajo{' '}
              <SourceLink href="https://opendatacommons.org/licenses/odbl/">ODbL</SourceLink> y pide citar «© OpenStreetMap». La
              hoja «Fuentes de datos» del visor dice de dónde sale cada cosa.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Nombre, logotipo e isotipo</td>
            <td className="px-3 py-2">Ninguna</td>
            <td className="px-3 py-2">
              No entran en las licencias de arriba: un proyecto derivado lleva su propio nombre y logo. El manual del{' '}
              <a className={MAIL_LINK} href="/wiki/sistema-grafico">
                sistema gráfico
              </a>{' '}
              dice cómo se usan aquí.
            </td>
          </tr>
          <tr>
            <td className="px-3 py-2 font-medium">Letras (Inter, JetBrains Mono, Roboto Condensed)</td>
            <td className="px-3 py-2">
              <SourceLink href="https://openfontlicense.org/">SIL OFL 1.1</SourceLink>
            </td>
            <td className="px-3 py-2">La de sus autores.</td>
          </tr>
        </DataTable>
        <p>
          Lo que alguien aporte al repositorio o al wiki queda bajo la misma licencia que la parte a la que se suma: MIT el
          código, CC BY 4.0 los textos.
        </p>
      </Section>

      <Sources>
        <SourceLink href="https://opensource.org/license/mit">Licencia MIT (Open Source Initiative)</SourceLink>
        {', '}
        <SourceLink href="https://creativecommons.org/licenses/by/4.0/deed.es">CC BY 4.0 (Creative Commons)</SourceLink>
        {', '}
        <SourceLink href="https://opendatacommons.org/licenses/odbl/">ODbL (Open Data Commons)</SourceLink>
        {', '}
        <SourceLink href="https://www.openstreetmap.org/copyright">© OpenStreetMap y su licencia</SourceLink>
        {', '}
        <SourceLink href="https://openfontlicense.org/">SIL Open Font License</SourceLink>
        {', '}
        <SourceLink href={`${REPO_BASE}/blob/main/LICENSE`}>LICENSE del repositorio</SourceLink>.
      </Sources>
    </div>
  );
}
