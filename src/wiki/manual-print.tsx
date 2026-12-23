// Edición impresa del manual de normas gráficas (/wiki/sistema-grafico/imprimir):
// una portada con el contenido y, detrás, cada parte del manual (MANUAL_PARTS)
// desde una página nueva, en A4. De aquí sale el PDF que se descarga del
// manual (scripts/build-manual-pdf.ts → public/brand/manual-sistema-grafico.pdf).
// Las partes son los mismos artículos del wiki: si cambia el manual, cambia
// esta edición. Sin cabecera ni índice del wiki, y siempre en el tema claro.

import { Suspense, useEffect } from 'react';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { MANUAL_PARTS } from './articles';
import { PrintEdition } from './print-edition';
import './wiki-fonts.css';

const SITE = 'conce.patagua.dev';
const TITLE = 'Manual de normas gráficas';
const MUTED = '#71717a';

/** «5 dic 2026» desde «2026-12-05». */
function readableDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTH_ABBREVIATIONS[month - 1]} ${year}`;
}

/** La edición es la fecha de la parte que cambió más tarde. */
const EDITION = MANUAL_PARTS.reduce((latest, part) => (part.updated > latest ? part.updated : latest), '');

// Página A4 con el pie en las cajas del margen (Chromium 131+), salvo en la
// portada. Los bloques chicos (filas, figuras, muestras) no se cortan entre
// dos páginas, y ni un título ni el párrafo que presenta una lista («…, en
// tinta:») quedan solos al pie.
const PRINT_CSS = `
@page {
  size: A4;
  margin: 18mm 17mm 20mm;
  @bottom-left {
    content: "${SITE} · ${TITLE}";
    font: 400 11px Inter, sans-serif;
    color: ${MUTED};
  }
  @bottom-right {
    content: counter(page) " de " counter(pages);
    font: 400 11px Inter, sans-serif;
    color: ${MUTED};
  }
}
@page :first {
  @bottom-left { content: none; }
  @bottom-right { content: none; }
}
html, body, #root { height: auto; }
.manual-part { break-before: page; }
.manual-print h1, .manual-print h2, .manual-print h3 { break-after: avoid; }
.manual-print p:has(+ :is(ul, ol, dl, table)) { break-after: avoid; }
.manual-print li, .manual-print figure, .manual-print tr, .manual-print dl > div,
.manual-print canvas, .manual-print blockquote { break-inside: avoid; }
`;

function ManualReady() {
  useEffect(() => {
    document.documentElement.dataset.manualReady = 'true';
  }, []);
  return null;
}

export default function ManualPrint() {
  useEffect(() => {
    document.documentElement.classList.remove('dark');
  }, []);

  return (
    <PrintEdition value>
      <title>{`${TITLE} · ${SITE}`}</title>
      <style>{PRINT_CSS}</style>
      <main className="manual-print mx-auto max-w-[680px] bg-background px-4 py-8 text-foreground print:p-0" data-edition={EDITION}>
        <Cover />
        <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando el manual…</p>}>
          {MANUAL_PARTS.map((part, i) => (
            <section key={part.slug} id={part.slug} className="manual-part pt-10 print:pt-0" aria-labelledby={`${part.slug}-titulo`}>
              <header className="mb-6 border-b pb-4">
                <p className="text-[13px] font-medium text-muted-foreground">Parte {i + 1}</p>
                <h1 id={`${part.slug}-titulo`} className="text-3xl font-bold tracking-tight">
                  {part.title}
                </h1>
                <p className="mt-1.5 text-sm text-muted-foreground">{part.summary}</p>
                <p className="mt-3 text-[12px] text-muted-foreground">
                  Actualizado: {readableDate(part.updated)} · {SITE}/wiki/{part.slug}
                </p>
              </header>
              <part.Component />
            </section>
          ))}
          <ManualReady />
        </Suspense>
      </main>
    </PrintEdition>
  );
}

function Cover() {
  return (
    <header className="flex min-h-[255mm] flex-col justify-between gap-10 print:h-[255mm]">
      <img src="/brand/logotipo-positivo.svg" alt={SITE} className="h-10 w-auto self-start" />
      <div className="space-y-8">
        <div className="space-y-3">
          <h1 className="text-5xl font-bold tracking-tight">{TITLE}</h1>
          <p className="max-w-[30rem] text-lg leading-snug text-muted-foreground">
            La marca, los colores, la letra, los pictogramas y la interfaz del visor ciudadano del transporte
            público del Gran Concepción.
          </p>
          <p className="text-sm">
            Edición del <span className="whitespace-nowrap">{readableDate(EDITION)}</span>
          </p>
        </div>
        <nav aria-label="Contenido">
          <h2 className="mb-2 text-base font-semibold tracking-tight">Contenido</h2>
          <ol className="divide-y border-y">
            {MANUAL_PARTS.map((part, i) => (
              <li key={part.slug} className="flex gap-3 py-2.5 text-[13px] leading-snug">
                <span className="w-14 shrink-0 text-muted-foreground">Parte {i + 1}</span>
                <span className="min-w-0">
                  <a href={`#${part.slug}`} className="font-semibold">
                    {part.title}
                  </a>
                  <span className="block text-[12px] text-muted-foreground">{part.summary}</span>
                </span>
              </li>
            ))}
          </ol>
        </nav>
      </div>
      <div className="space-y-1.5 text-[12px] leading-snug text-muted-foreground">
        <p>
          La versión al día está en <span className="text-foreground">{SITE}/wiki/sistema-grafico</span>. Este PDF
          se arma solo, desde esas mismas páginas, cada vez que el manual cambia.
        </p>
        <p>
          {SITE} es un visor ciudadano y no oficial: no es del Ministerio de Transportes, de la DTPR ni de los
          operadores de buses.
        </p>
      </div>
    </header>
  );
}
