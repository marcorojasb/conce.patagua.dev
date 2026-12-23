// Portada del wiki, en tarjetas como las del sitio: la bienvenida con el
// buscador y por dónde empezar y, desde xl, dos columnas. A la izquierda el
// artículo destacado (con el plano de su medio), «¿Sabías que…?» y el plano de
// la red; a la derecha «Actualidad» y los cambios recientes. Debajo, a todo el
// ancho, las categorías. En una columna (teléfono, tableta) van en el orden de
// `order-*`: destacado, actualidad, «¿Sabías que…?», plano y cambios
// recientes. Cada categoría tiene su página (/wiki/categoria:urbanos) y, en la
// portada, su ancla (/wiki#urbanos), a la que siguen llevando los enlaces viejos.

import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { diagramFiles, MODE_POSTERS, POSTERS, type PosterId } from '@/brand/network-diagram-files';
import { useCurrentTheme } from '@/hooks/use-theme';
import { MONTH_ABBREVIATIONS } from '@/lib/chile-time';
import { cn } from '@/lib/utils';
import { ARTICLES, articlesIn, findArticle, SECTIONS, type ArticleMeta } from './articles';
import { ArticleLink, goToSection, REPO_BASE } from './article-page';
import { readableDate } from './article-context';
import { DIAGRAM_ALT } from './diagram-card';
import { categorySlug, followWikiLink, navigateTo, RECENT_CHANGES_SLUG, wikiPath } from './navigation';
import {
  chileDayNumber,
  DID_YOU_KNOW,
  DID_YOU_KNOW_PER_DAY,
  FEATURED_ARTICLES,
  forDay,
  NEWS,
  NEWS_COUNT,
  ONGOING,
  splitLink,
  type FeaturedArticle,
} from './portal';
import { WikiSearch } from './wiki-search';

/** Para quien llega sin saber qué buscar: un artículo por medio y el pago. */
const START_HERE = ['micros-urbanas-gran-concepcion', 'biotren', 'recorridos-interurbanos', 'buspay'];

const RECENT_COUNT = 5;

/** El artículo del plano y el artículo de cada plano por medio (sección «Plano esquemático»). */
const PLAN_SLUG = 'plano-red-gran-concepcion';
const MODE_PLAN_ARTICLES: Record<(typeof MODE_POSTERS)[number], string> = {
  biotren: 'biotren',
  urbanos: 'micros-urbanas-gran-concepcion',
  interurbanos: 'recorridos-interurbanos',
  rurales: 'servicios-rurales-subsidiados',
};
const MODE_PLAN_ANCHOR = '#plano-esquematico';

export function WikiHome() {
  // El día se fija al abrir la portada: no cambia el destacado mientras se lee.
  const [day] = useState(() => chileDayNumber(new Date()));
  const featured = forDay(FEATURED_ARTICLES, 1, day)[0];
  const recent = [...ARTICLES].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, RECENT_COUNT);
  useSectionFromHash();
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-5 md:px-8 md:pt-8">
      <Welcome lastUpdate={recent[0]?.updated ?? ''} />

      {/* En una columna las cajas van en el orden de `order-*`; desde xl, cada una en su columna. */}
      <div className="mt-5 flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="contents xl:flex xl:flex-col xl:gap-5">
          {featured && <FeaturedArticleBox featured={featured} className="order-1" />}
          <DidYouKnowBox day={day} skip={featured?.slug} className="order-3" />
          <NetworkPlanBox className="order-4" />
        </div>
        <div className="contents xl:flex xl:flex-col xl:gap-5">
          <NewsBox className="order-2" />
          <RecentChangesBox articles={recent} className="order-5" />
        </div>
      </div>

      <CategoriesBox className="mt-5" />

      <p className="wiki-link-zone mt-8 rounded-lg border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        Este wiki es <strong className="text-foreground">contribuido, no oficial</strong>. Cada artículo cita sus
        fuentes y se corrige cuando una fuente oficial cambia. Cómo se escribe y cómo sumar un artículo, en{' '}
        <WikiLink slug="sobre-este-wiki">Sobre este wiki</WikiLink>; para corregir un dato,{' '}
        <WikiLink slug="contacto">Contacto</WikiLink>. El texto está bajo la licencia{' '}
        <WikiLink slug="contacto" hash="#licencia">
          CC BY 4.0
        </WikiLink>{' '}
        y los artículos están en{' '}
        <a href={`${REPO_BASE}/tree/main/src/wiki/articles`} target="_blank" rel="noopener noreferrer">
          GitHub
          <ExternalLink className="ml-0.5 inline size-3 align-[-0.1em]" aria-hidden />
        </a>
        .
      </p>
    </div>
  );
}

/**
 * Los enlaces viejos a una categoría (/wiki#interurbanos) bajan a su lista
 * en la portada: al abrir la portada con ancla, o al cambiar el ancla con la
 * portada abierta, baja a esa caja.
 */
function useSectionFromHash(): void {
  useEffect(() => {
    const go = () => {
      if (!/^\/wiki\/?$/.test(window.location.pathname)) return;
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (hash) goToSection(hash);
    };
    go();
    window.addEventListener('popstate', go);
    return () => window.removeEventListener('popstate', go);
  }, []);
}

/** Enlace a una página del wiki (o a una sección suya) sin recargar la página. */
function WikiLink({ slug, hash = '', className, children }: { slug: string; hash?: string; className?: string; children: ReactNode }) {
  return (
    <a href={`${wikiPath(slug)}${hash}`} onClick={(event) => followWikiLink(event, () => navigateTo(slug, hash))} className={className}>
      {children}
    </a>
  );
}

/** «… que la [201] fue…»: el texto con su enlace (en seminegrita si `strong`, el tema del destacado). */
function LinkedText({ text, slug, strong = false }: { text: string; slug: string; strong?: boolean }) {
  const { before, link, after } = splitLink(text);
  return (
    <>
      {before}
      <WikiLink slug={slug} className={cn('wiki-link', strong ? 'font-semibold' : 'font-medium')}>
        {link}
      </WikiLink>
      {after}
    </>
  );
}

/** «2026-12-22» → «22 dic», para las fechas de «Cambios recientes». */
function shortDate(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${Number(day)} ${MONTH_ABBREVIATIONS[Number(month) - 1]}`;
}

/** Una tarjeta de la portada: el título, en la letra de los títulos, en una franja y el contenido debajo. */
function PortalBox({
  id,
  title,
  footer,
  className,
  children,
}: {
  id: string;
  title: string;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className={cn('min-w-0 scroll-mt-4 overflow-hidden rounded-lg border bg-card', className)}>
      <h2 id={`${id}-titulo`} className="wiki-heading border-b bg-muted/50 px-4 py-2.5 text-[19px] leading-snug md:px-5">
        {title}
      </h2>
      <div className="px-4 py-3.5 md:px-5">{children}</div>
      {footer && (
        <div className="wiki-link-zone border-t px-4 py-2.5 text-[13px] leading-relaxed text-muted-foreground md:px-5">{footer}</div>
      )}
    </section>
  );
}

function Welcome({ lastUpdate }: { lastUpdate: string }) {
  const categories = SECTIONS.filter((section) => articlesIn(section.id).length > 0).length;
  const start = START_HERE.map((slug) => findArticle(slug)).filter((a): a is ArticleMeta => a !== null);
  return (
    <header className="rounded-lg border bg-muted/40 px-4 py-5 md:px-7 md:py-6">
      <h1 className="wiki-title">El wiki del transporte del Gran Concepción</h1>
      <p className="mt-2.5 max-w-[760px] text-[16px] leading-relaxed text-muted-foreground md:text-[17px]">
        Cómo funcionan las micros, el Biotrén, los buses interurbanos y el pago electrónico: quién los opera, cuánto
        cuestan, bajo qué contrato y de dónde salen los datos del visor.
      </p>
      <p className="mt-1.5 text-[13px] text-muted-foreground">
        <WikiLink slug={RECENT_CHANGES_SLUG} className="wiki-link">
          {ARTICLES.length} artículos
        </WikiLink>{' '}
        en {categories} categorías · último cambio el <span className="whitespace-nowrap">{readableDate(lastUpdate)}</span>
      </p>
      <WikiSearch className="mt-4 max-w-[760px]" onSelect={(slug) => navigateTo(slug)} />
      <nav aria-label="Para empezar" className="mt-3 text-[14px]">
        <p>
          <span className="font-medium">Para empezar:</span>{' '}
          {start.map((article, i) => (
            <span key={article.slug}>
              {i > 0 && <Dot />}
              <WikiLink slug={article.slug} className="wiki-link whitespace-nowrap">
                {shortTitle(article)}
              </WikiLink>
            </span>
          ))}
        </p>
      </nav>
    </header>
  );
}

/** El punto entre dos enlaces y, tras él, el espacio donde el renglón puede cortarse. */
function Dot() {
  return (
    <>
      <span aria-hidden className="pl-1.5 pr-0.5 text-muted-foreground">
        ·
      </span>{' '}
    </>
  );
}

/** «BusPay · pago electrónico del Gran Concepción» → «BusPay». */
function shortTitle(article: ArticleMeta): string {
  return (article.navTitle ?? article.title.split(' · ')[0]).replace(/ del Gran Concepción$| de la provincia de Concepción$/, '');
}

/**
 * El artículo del día, como el destacado de un wiki: su plano a la izquierda
 * (lleva a la sección «Plano esquemático» del artículo) y un párrafo que
 * empieza por el tema, en negrita y enlazado.
 */
function FeaturedArticleBox({ featured, className }: { featured: FeaturedArticle; className?: string }) {
  const article = findArticle(featured.slug);
  if (!article) return null;
  const others = FEATURED_ARTICLES.filter((f) => f.slug !== featured.slug)
    .map((f) => findArticle(f.slug))
    .filter((a): a is ArticleMeta => a !== null);
  return (
    <PortalBox
      id="articulo-destacado"
      title="Artículo destacado"
      className={className}
      footer={
        <p>
          Otros destacados:{' '}
          {others.map((other, i) => (
            <span key={other.slug}>
              {i > 0 && <Dot />}
              <WikiLink slug={other.slug} className="wiki-link">
                {shortTitle(other)}
              </WikiLink>
            </span>
          ))}
        </p>
      }
    >
      <div className="flow-root">
        {featured.image && <FeaturedImage view={featured.image} slug={article.slug} />}
        <p className="wiki-link-zone text-[15px] leading-relaxed md:text-[16px]">
          <LinkedText text={featured.blurb} slug={article.slug} strong />
        </p>
        <p className="mt-3 text-[14px]">
          <WikiLink slug={article.slug} className="wiki-link font-medium">
            Leer el artículo
          </WikiLink>
        </p>
      </div>
    </PortalBox>
  );
}

function FeaturedImage({ view, slug }: { view: PosterId; slug: string }) {
  const theme = useCurrentTheme();
  return (
    <WikiLink
      slug={slug}
      hash={MODE_PLAN_ANCHOR}
      className="float-left mb-2 mr-4 mt-1 block w-[96px] overflow-hidden rounded-md border bg-white transition-shadow focus-ring hover:shadow-md dark:bg-background sm:w-[120px]"
    >
      <img
        src={diagramFiles(view, theme).svg}
        alt={DIAGRAM_ALT[view]}
        width={1190}
        height={1684}
        decoding="async"
        className="block h-auto w-full"
      />
    </WikiLink>
  );
}

/** Lo último que cambió en el transporte: la fecha chica arriba y el hecho, con su artículo. */
function NewsBox({ className }: { className?: string }) {
  return (
    <PortalBox
      id="actualidad"
      title="Actualidad"
      className={className}
      footer={
        <p>
          <span className="font-medium text-foreground">En curso:</span>{' '}
          {ONGOING.map((item, i) => (
            <span key={item.slug}>
              {i > 0 && <Dot />}
              <LinkedText text={item.text} slug={item.slug} />
            </span>
          ))}
        </p>
      }
    >
      <ul className="wiki-link-zone -my-1 divide-y">
        {NEWS.slice(0, NEWS_COUNT).map((item) => (
          <li key={item.text} className="py-2.5">
            <time dateTime={item.date} className="block text-[12px] text-muted-foreground">
              {readableDate(item.date)}
            </time>
            <p className="mt-0.5 text-[15px] leading-snug">
              <LinkedText text={item.text} slug={item.slug} />
            </p>
          </li>
        ))}
      </ul>
    </PortalBox>
  );
}

/** Los datos del día, sin los del artículo destacado (ya está al lado). */
function DidYouKnowBox({ day, skip, className }: { day: number; skip?: string; className?: string }) {
  const items = forDay(
    DID_YOU_KNOW.filter((item) => item.slug !== skip),
    DID_YOU_KNOW_PER_DAY,
    day,
  );
  return (
    <PortalBox id="sabias-que" title="¿Sabías que…?" className={className}>
      <ul className="wiki-link-zone -my-1 divide-y">
        {items.map((item) => (
          <li key={item.text} className="py-2.5 text-[15px] leading-relaxed">
            <LinkedText text={item.text} slug={item.slug} />
          </li>
        ))}
      </ul>
    </PortalBox>
  );
}

/**
 * El plano esquemático de la red, que lleva a su artículo, y los planos de
 * cada medio. Son los afiches publicados en public/plano/ (SVG livianos, sin
 * cargar el dibujo ni sus datos), en papel o sobre tinta según el tema.
 * Desde sm el plano va al lado del texto.
 */
function NetworkPlanBox({ className }: { className?: string }) {
  const theme = useCurrentTheme();
  const plan = diagramFiles('red');
  return (
    <PortalBox id="plano-de-la-red" title="Plano de la red" className={className}>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] sm:gap-6">
        <WikiLink
          slug={PLAN_SLUG}
          className="block self-start overflow-hidden rounded-md border bg-white transition-shadow focus-ring hover:shadow-md dark:bg-background"
        >
          <img
            src={diagramFiles('red', theme).svg}
            alt={DIAGRAM_ALT.red}
            width={1190}
            height={1684}
            decoding="async"
            className="block h-auto w-full"
          />
        </WikiLink>
        <div>
          <p className="text-[15px] leading-relaxed">
            <WikiLink slug={PLAN_SLUG} className="wiki-link font-semibold">
              Plano esquemático de la red
            </WikiLink>
            : las dos líneas del Biotrén, los corredores por donde pasan más micros urbanas y los interurbanos a Santa
            Juana, Lota, Tomé y Dichato, en una sola hoja. No está a escala: muestra cómo se conecta la red y dónde se
            combina.
          </p>
          <p className="mt-2 text-[13px] text-muted-foreground">
            Descargar{' '}
            <a href={plan.pdf} download className="wiki-link">
              PDF
            </a>
            {' · '}
            <a href={plan.png} download className="wiki-link">
              PNG
            </a>
            {' · '}
            <a href={plan.svg} download className="wiki-link">
              SVG
            </a>
          </p>
          <h3 className="wiki-heading mt-4 text-[16px]">Por medio de transporte</h3>
          <ul className="mt-2 grid grid-cols-2 gap-2 min-[360px]:grid-cols-4">
            {MODE_POSTERS.map((view) => (
              <li key={view}>
                <ModePlan view={view} slug={MODE_PLAN_ARTICLES[view]} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </PortalBox>
  );
}

function ModePlan({ view, slug }: { view: PosterId; slug: string }) {
  const theme = useCurrentTheme();
  return (
    <WikiLink slug={slug} hash={MODE_PLAN_ANCHOR} className="group block rounded-sm focus-ring">
      <span className="block overflow-hidden rounded-md border bg-white transition-shadow group-hover:shadow-md dark:bg-background">
        <img
          src={diagramFiles(view, theme).svg}
          alt=""
          width={1190}
          height={1684}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full"
        />
      </span>
      <span className="mt-1 block text-[12px] font-medium leading-tight group-hover:underline">
        <span className="sr-only">Plano de </span>
        {POSTERS[view].label}
      </span>
    </WikiLink>
  );
}

function RecentChangesBox({ articles, className }: { articles: ArticleMeta[]; className?: string }) {
  return (
    <PortalBox
      id="cambios-recientes"
      title="Cambios recientes"
      className={className}
      footer={
        <p>
          <WikiLink slug={RECENT_CHANGES_SLUG} className="wiki-link">
            Todos los cambios
          </WikiLink>
          <Dot />
          <a
            href={`${REPO_BASE}/commits/main/src/wiki/articles`}
            target="_blank"
            rel="noopener noreferrer"
            className="wiki-link"
          >
            Historial en GitHub
            <ExternalLink className="ml-0.5 inline size-3 align-[-0.1em]" aria-hidden />
          </a>
        </p>
      }
    >
      <ul className="-my-1 divide-y">
        {articles.map((article) => (
          <li key={article.slug} className="flex items-baseline justify-between gap-4">
            <ArticleLink article={article} />
            <time dateTime={article.updated} className="shrink-0 whitespace-nowrap text-[12px] text-muted-foreground">
              {shortDate(article.updated)}
            </time>
          </li>
        ))}
      </ul>
    </PortalBox>
  );
}

/** Todas las categorías con sus artículos; el nombre de cada una lleva a su página. */
function CategoriesBox({ className }: { className?: string }) {
  return (
    <PortalBox id="categorias" title="Categorías" className={className}>
      <div className="grid gap-x-8 gap-y-6 py-1 sm:grid-cols-2 xl:grid-cols-3">
        {SECTIONS.map((section) => {
          const items = articlesIn(section.id);
          if (items.length === 0) return null;
          return (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-titulo`} className="scroll-mt-6">
              <h3 id={`${section.id}-titulo`} className="flex items-baseline justify-between gap-2">
                <WikiLink slug={categorySlug(section.id)} className="wiki-heading rounded-sm text-[17px] leading-snug hover:underline focus-ring">
                  {section.label}
                </WikiLink>
                <span className="whitespace-nowrap text-[12px] text-muted-foreground">
                  {items.length === 1 ? '1 artículo' : `${items.length} artículos`}
                </span>
              </h3>
              <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{section.description}</p>
              <ul className="mt-2 divide-y border-y">
                {items.map((article) => (
                  <li key={article.slug}>
                    <ArticleLink article={article} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </PortalBox>
  );
}
