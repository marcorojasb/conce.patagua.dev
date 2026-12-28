// Tarjeta de un plano esquemático por medio de transporte (/plano/*.svg):
// la miniatura abre el PNG grande y al pie van las descargas. La usan el
// artículo del plano de la red y los de cada medio (Biotrén, micros urbanas,
// interurbanos, buses rurales). Enlaza los archivos publicados en
// public/plano/, sin cargar el dibujo ni los datos del plano.

import { POSTERS, diagramFiles, type PosterId, type PosterTheme } from '@/brand/network-diagram-files';
import { useCurrentTheme } from '@/hooks/use-theme';

const LINK = 'underline underline-offset-2';

/** Texto alternativo de cada afiche (también la imagen del artículo destacado en la portada). */
export const DIAGRAM_ALT: Record<PosterId, string> = {
  red: 'Plano esquemático de la red de transporte público del Gran Concepción: Biotrén, micros urbanas e interurbanos.',
  biotren: 'Plano esquemático del Biotrén: líneas L1 y L2 con todas sus estaciones, sobre la costa y el río Biobío.',
  urbanos: 'Plano esquemático de las micros urbanas: los corredores entre lugares clave, más anchos mientras más recorridos llevan.',
  interurbanos: 'Plano esquemático de los interurbanos a Santa Juana, Lota, Tomé, Lirquén y Dichato, por los lugares donde pasan.',
  rurales: 'Plano esquemático de los siete buses rurales subsidiados de la provincia de Concepción, con las localidades que une cada uno.',
};

export function DiagramCard({ view, caption = true }: { view: PosterId; caption?: boolean }) {
  // La miniatura y el PNG grande van en el tema del sitio; las descargas, en los dos.
  const files = diagramFiles(view, useCurrentTheme());
  const { label } = POSTERS[view];
  return (
    <figure className="space-y-1.5">
      <a href={files.png} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border bg-white focus-ring dark:bg-background">
        <img src={files.svg} alt={DIAGRAM_ALT[view]} width={1190} height={1684} loading="lazy" decoding="async" className="block h-auto w-full" />
      </a>
      <figcaption className="text-[12px] leading-snug text-muted-foreground">
        {caption && <span className="font-medium text-foreground">{label}</span>}
        {caption && ' · '}
        Descargar <DiagramDownloads view={view} theme="light" />
        <span className="block">
          Versión oscura: <DiagramDownloads view={view} theme="dark" />
        </span>
      </figcaption>
    </figure>
  );
}

/** «PDF · PNG · SVG» de un afiche en un tema. */
export function DiagramDownloads({ view, theme, className = LINK }: { view: PosterId; theme: PosterTheme; className?: string }) {
  return <PosterDownloads files={diagramFiles(view, theme)} theme={theme} className={className} />;
}

/** «PDF · PNG · SVG» de los archivos de un afiche (también el plano sobre la ciudad). */
export function PosterDownloads({
  files,
  theme,
  className = LINK,
}: {
  files: { svg: string; png: string; pdf: string };
  theme: PosterTheme;
  className?: string;
}) {
  // En oscuro, el lector de pantalla oye «PDF, versión oscura».
  const name = (format: string) => (theme === 'dark' ? `${format}, versión oscura` : undefined);
  return (
    <>
      <a href={files.pdf} download className={className} aria-label={name('PDF')}>
        PDF
      </a>
      {' · '}
      <a href={files.png} download className={className} aria-label={name('PNG')}>
        PNG
      </a>
      {' · '}
      <a href={files.svg} download className={className} aria-label={name('SVG')}>
        SVG
      </a>
    </>
  );
}

/**
 * El plano en la ficha de un artículo, como la imagen de la ficha de un
 * wiki: la miniatura abre el PNG grande y el pie lo nombra. Las descargas
 * quedan en la sección «Plano esquemático» del artículo.
 */
export function DiagramThumb({ view }: { view: PosterId }) {
  const files = diagramFiles(view, useCurrentTheme());
  return (
    <figure className="space-y-1.5 text-center">
      <a href={files.png} target="_blank" rel="noreferrer" className="wiki-plain block bg-white focus-ring dark:bg-background">
        <img src={files.svg} alt={DIAGRAM_ALT[view]} width={1190} height={1684} loading="lazy" decoding="async" className="block h-auto w-full" />
      </a>
      <figcaption className="text-[12px] leading-snug text-muted-foreground">Plano esquemático · {POSTERS[view].title.replace('\n', ' ')}</figcaption>
    </figure>
  );
}

/**
 * Las descargas de un afiche en los dos temas, para la sección «Plano
 * esquemático» de un artículo que ya lleva el plano en su ficha.
 */
export function DiagramFiles({ view }: { view: PosterId }) {
  return (
    <p className="text-[13px] text-muted-foreground">
      Descargar <DiagramDownloads view={view} theme="light" />
      <span className="block">
        Versión oscura: <DiagramDownloads view={view} theme="dark" />
      </span>
    </p>
  );
}
