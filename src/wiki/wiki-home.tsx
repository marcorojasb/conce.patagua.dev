// Portada del wiki, en cajas como la portada de un wiki: bienvenida con el
// buscador y, desde xl, dos columnas. A la izquierda el artículo destacado,
// «¿Sabías que…?» y las categorías; a la derecha el plano de la red, por
// dónde empezar y los cambios recientes. En una columna (teléfono, tableta) el
// plano va primero, antes del artículo destacado. Cada categoría tiene ancla
// (/wiki#interurbanos), a la que llevan las migas de los artículos.

import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { diagramFiles, MODE_POSTERS, POSTERS, type PosterId } from '@/brand/network-diagram-files';
import { useCurrentTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';
import { ARTICLES, articlesIn, findArticle, SECTION_LABELS, SECTIONS, type ArticleMeta } from './articles';
import { ArticleLink, goToSection, REPO_BASE } from './article-page';
import { readableDate } from './article-context';
import { followWikiLink, navigateTo, wikiPath } from './navigation';
import {
  chileDayNumber,
  DID_YOU_KNOW,
  DID_YOU_KNOW_PER_DAY,
  FEATURED_ARTICLES,
  forDay,
  splitLink,
  type FeaturedArticle,
} from './portal';
import { WikiSearch } from './wiki-search';

/** Para quien llega sin saber qué buscar: un artículo por modo y el pago. */
const START_HERE = ['micros-urbanas-gran-concepcion', 'biotren', 'recorridos-interurbanos', 'buspay'];

const RECENT_COUNT = 5;

const LINK = 'rounded-sm underline underline-offset-2 focus-ring';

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
      <div className="mt-6 flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="contents xl:flex xl:flex-col xl:gap-6">
          {featured && <FeaturedArticleBox featured={featured} className="order-2" />}
          <DidYouKnowBox day={day} skip={featured?.slug} className="order-3" />
          <CategoriesBox className="order-6" />
        </div>
        <div className="contents xl:flex xl:flex-col xl:gap-6">
          <NetworkPlanBox className="order-1" />
          <StartHereBox className="order-4" />
          <RecentChangesBox articles={recent} className="order-5" />
        </div>
      </div>

      <p className="mt-8 rounded-md border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        Este wiki es <strong className="text-foreground">contribuido, no oficial</strong>. Cada artículo cita sus
        fuentes y se corrige cuando una fuente oficial cambia. Cómo se escribe y cómo sumar un artículo, en{' '}
        <WikiLink slug="sobre-este-wiki" className={cn(LINK, 'text-foreground')}>
          Sobre este wiki
        </WikiLink>
        ; los artículos están en{' '}
        <a
          href={`${REPO_BASE}/tree/main/src/wiki/articles`}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(LINK, 'text-foreground')}
        >
          GitHub
          <ExternalLink className="ml-0.5 inline size-3 align-[-0.1em]" aria-hidden />
        </a>
        .
      </p>
    </div>
  );
}

/**
 * Las migas de un artículo llevan a su categoría (/wiki#interurbanos) y el
 * índice a «Cambios recientes»: al abrir la portada con ancla, o al cambiar el
 * ancla con la portada abierta, baja a esa caja.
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

/** Enlace a un artículo (o a una sección suya) sin recargar la página. */
function WikiLink({ slug, hash = '', className, children }: { slug: string; hash?: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={`${wikiPath(slug)}${hash}`}
      onClick={(event) => followWikiLink(event, () => navigateTo(slug, hash))}
      className={className}
    >
      {children}
    </a>
  );
}

/** Una caja de la portada: título en una franja y el contenido debajo. */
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
    <section id={id} aria-labelledby={`${id}-titulo`} className={cn('min-w-0 scroll-mt-4 rounded-lg border bg-card', className)}>
      <h2
        id={`${id}-titulo`}
        className="rounded-t-lg border-b bg-muted/50 px-4 py-2.5 text-[16px] font-semibold leading-snug tracking-tight md:px-5"
      >
        {title}
      </h2>
      <div className="px-4 py-3.5 md:px-5">{children}</div>
      {footer && <div className="border-t px-4 py-2.5 text-[13px] leading-relaxed text-muted-foreground md:px-5">{footer}</div>}
    </section>
  );
}

function Welcome({ lastUpdate }: { lastUpdate: string }) {
  const categories = SECTIONS.filter((section) => articlesIn(section.id).length > 0).length;
  return (
    <header className="rounded-lg border bg-muted/40 px-4 py-5 md:px-7 md:py-6">
      <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight md:text-[34px]">
        El wiki del transporte del Gran Concepción
      </h1>
      <p className="mt-2.5 max-w-[760px] text-[16px] leading-relaxed text-muted-foreground md:text-[17px]">
        Cómo funcionan las micros, el Biotrén, los buses interurbanos y el pago electrónico: quién los opera, cuánto
        cuestan, bajo qué contrato y de dónde salen los datos del visor. Cada artículo cita sus fuentes.
      </p>
      <p className="mt-2 text-[12px] text-muted-foreground">
        {ARTICLES.length} artículos en {categories} categorías · el último cambio, el{' '}
        <span className="whitespace-nowrap">{readableDate(lastUpdate)}</span>
      </p>
      <WikiSearch large className="mt-4 max-w-[760px]" onSelect={(slug) => navigateTo(slug)} />
    </header>
  );
}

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
        <>
          Otros destacados:{' '}
          {others.map((other, i) => (
            <span key={other.slug}>
              {i > 0 && ' · '}
              <WikiLink slug={other.slug} className={cn(LINK, 'text-foreground')}>
                {shortTitle(other)}
              </WikiLink>
            </span>
          ))}
        </>
      }
    >
      <h3 className="text-[19px] font-semibold leading-snug tracking-tight md:text-[20px]">
        <WikiLink slug={article.slug} className="rounded-sm focus-ring hover:underline">
          {article.title}
        </WikiLink>
      </h3>
      <p className="mt-0.5 text-[12px] text-muted-foreground">
        {SECTION_LABELS[article.section]} · actualizado el{' '}
        <span className="whitespace-nowrap">{readableDate(article.updated)}</span>
      </p>
      <p className="mt-2.5 text-[15px] leading-relaxed md:text-[16px]">{featured.blurb}</p>
      <p className="mt-3 text-[14px]">
        <WikiLink slug={article.slug} className={cn(LINK, 'font-medium')}>
          Leer el artículo
        </WikiLink>
      </p>
    </PortalBox>
  );
}

/** «BusPay · pago electrónico del Gran Concepción» → «BusPay». */
function shortTitle(article: ArticleMeta): string {
  return article.title.split(' · ')[0].replace(/ del Gran Concepción$| de la provincia de Concepción$/, '');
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
      <ul className="-my-1 divide-y">
        {items.map((item) => {
          const { before, link, after } = splitLink(item.text);
          return (
            <li key={item.text} className="py-2.5 text-[15px] leading-relaxed">
              {before}
              <WikiLink slug={item.slug} className={cn(LINK, 'font-medium')}>
                {link}
              </WikiLink>
              {after}
            </li>
          );
        })}
      </ul>
    </PortalBox>
  );
}

function CategoriesBox({ className }: { className?: string }) {
  return (
    <PortalBox id="categorias" title="Categorías" className={className}>
      <div className="grid gap-x-8 gap-y-6 py-1 sm:grid-cols-2">
        {SECTIONS.map((section) => {
          const items = articlesIn(section.id);
          if (items.length === 0) return null;
          return (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-titulo`} className="scroll-mt-6">
              <h3 id={`${section.id}-titulo`} className="flex items-baseline justify-between gap-2 text-[16px] font-semibold">
                {section.label}
                <span className="whitespace-nowrap text-[12px] font-normal text-muted-foreground">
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

/**
 * El plano esquemático de la red, que lleva a su artículo, y los planos de
 * cada medio. Son los afiches publicados en public/plano/ (SVG livianos, sin
 * cargar el dibujo ni sus datos), en papel o sobre tinta según el tema.
 * Entre sm y xl el plano va al lado del texto; desde xl, en su columna, arriba.
 */
function NetworkPlanBox({ className }: { className?: string }) {
  const theme = useCurrentTheme();
  const plan = diagramFiles('red');
  return (
    <PortalBox id="plano-de-la-red" title="Plano de la red" className={className}>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] sm:gap-6 xl:grid-cols-1 xl:gap-4">
        <WikiLink
          slug={PLAN_SLUG}
          className="block self-start overflow-hidden rounded-md border bg-white transition-shadow focus-ring hover:shadow-md dark:bg-background"
        >
          <img
            src={diagramFiles('red', theme).svg}
            alt="Plano esquemático de la red de transporte público del Gran Concepción: Biotrén, micros urbanas e interurbanos."
            width={1190}
            height={1684}
            decoding="async"
            className="block h-auto w-full"
          />
        </WikiLink>
        <div>
          <p className="text-[15px] leading-relaxed">
            <WikiLink slug={PLAN_SLUG} className={cn(LINK, 'font-semibold')}>
              Plano esquemático de la red
            </WikiLink>
            : las dos líneas del Biotrén, los corredores por donde pasan más micros urbanas y los interurbanos a Santa
            Juana, Lota, Tomé y Dichato, en una sola hoja. No está a escala: muestra cómo se conecta la red y dónde se
            combina.
          </p>
          <p className="mt-2 text-[13px] text-muted-foreground">
            Descargar{' '}
            <a href={plan.pdf} download className={LINK}>
              PDF
            </a>
            {' · '}
            <a href={plan.png} download className={LINK}>
              PNG
            </a>
            {' · '}
            <a href={plan.svg} download className={LINK}>
              SVG
            </a>
          </p>
          <h3 className="mt-4 text-[14px] font-semibold">Por medio de transporte</h3>
          <ul className="mt-2 grid grid-cols-4 gap-2">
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
    <WikiLink slug={slug} hash={MODE_PLAN_ANCHOR} className="group block rounded-md focus-ring">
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

function StartHereBox({ className }: { className?: string }) {
  const start = START_HERE.map((slug) => findArticle(slug)).filter((a): a is ArticleMeta => a !== null);
  return (
    <PortalBox id="para-empezar" title="Para empezar" className={className}>
      <ul className="-my-1 divide-y">
        {start.map((article) => (
          <li key={article.slug}>
            <ArticleLink article={article} withSummary />
          </li>
        ))}
      </ul>
    </PortalBox>
  );
}

function RecentChangesBox({ articles, className }: { articles: ArticleMeta[]; className?: string }) {
  return (
    <PortalBox
      id="cambios-recientes"
      title="Cambios recientes"
      className={className}
      footer={
        <a
          href={`${REPO_BASE}/commits/main/src/wiki/articles`}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(LINK, 'text-foreground')}
        >
          Historial completo en GitHub
          <ExternalLink className="ml-0.5 inline size-3 align-[-0.1em]" aria-hidden />
        </a>
      }
    >
      <ul className="-my-1 divide-y">
        {articles.map((article) => (
          <li key={article.slug} className="flex items-baseline justify-between gap-4">
            <ArticleLink article={article} />
            <span className="shrink-0 whitespace-nowrap text-[12px] text-muted-foreground">{readableDate(article.updated)}</span>
          </li>
        ))}
      </ul>
    </PortalBox>
  );
}
