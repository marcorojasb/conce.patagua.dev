// Portada del wiki: buscador, el plano de la red, por dónde empezar, las
// categorías con sus artículos y lo último que se actualizó. Cada categoría
// tiene ancla (/wiki#interurbanos), a la que llevan las migas de los artículos.

import { useEffect, type ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { DIAGRAM_VIEWS, diagramFiles, type DiagramView } from '@/brand/network-diagram-files';
import { ARTICLES, articlesIn, findArticle, SECTIONS, type ArticleMeta } from './articles';
import { ArticleLink, goToSection, REPO_BASE } from './article-page';
import { readableDate } from './article-context';
import { followWikiLink, navigateTo, wikiPath } from './navigation';
import { WikiSearch } from './wiki-search';

/** Para quien llega sin saber qué buscar: un artículo por modo y el pago. */
const START_HERE = ['micros-urbanas-gran-concepcion', 'biotren', 'recorridos-interurbanos', 'buspay'];

const RECENT_COUNT = 5;

const SECTION_HEADING = 'border-b pb-1.5 text-[19px] font-semibold tracking-tight md:text-[20px]';
const LINK = 'rounded-sm underline underline-offset-2 focus-ring';

/** El artículo del plano y, por medio, el artículo que lleva su plano (sección «Plano esquemático»). */
const PLAN_SLUG = 'plano-red-gran-concepcion';
const MODE_PLANS: ReadonlyArray<{ view: DiagramView; slug: string }> = [
  { view: 'biotren', slug: 'biotren' },
  { view: 'urbanos', slug: 'micros-urbanas-gran-concepcion' },
  { view: 'interurbanos', slug: 'recorridos-interurbanos' },
];
const MODE_PLAN_ANCHOR = '#plano-esquematico';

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

/**
 * El plano esquemático como imagen destacada, que lleva a su artículo, y los
 * planos de cada medio. Son los afiches publicados en public/plano/ (SVG
 * livianos), siempre en papel, también en el tema oscuro.
 */
function NetworkPlan() {
  const plan = diagramFiles('red');
  return (
    <section aria-labelledby="plano-de-la-red" className="mt-10">
      <h2 id="plano-de-la-red" className={SECTION_HEADING}>
        Plano de la red
      </h2>
      <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-8">
        <WikiLink
          slug={PLAN_SLUG}
          className="block self-start overflow-hidden rounded-md border bg-white shadow-sm transition-shadow focus-ring hover:shadow-md"
        >
          <img
            src={plan.svg}
            alt="Plano esquemático de la red de transporte público del Gran Concepción: Biotrén, micros urbanas e interurbanos."
            width={1190}
            height={1684}
            decoding="async"
            className="block h-auto w-full"
          />
        </WikiLink>
        <div>
          <p className="text-[15px] leading-relaxed md:text-[16px]">
            Las dos líneas del Biotrén, los corredores por donde pasan más micros urbanas y los interurbanos a Santa
            Juana, Lota, Tomé y Dichato, en una sola hoja. Es esquemático: no está a escala, muestra cómo se conecta la
            red y dónde se combina.
          </p>
          <p className="mt-3 text-[14px] leading-relaxed">
            <WikiLink slug={PLAN_SLUG} className={`${LINK} font-medium`}>
              Ver el plano y cómo leerlo
            </WikiLink>
            <span className="text-muted-foreground">
              {' · '}Descargar{' '}
              <a href={plan.pdf} download className={LINK}>
                PDF
              </a>
              {' · '}
              <a href={plan.png} download className={LINK}>
                PNG
              </a>
            </span>
          </p>
          <h3 className="mt-6 text-[15px] font-semibold">Por medio de transporte</h3>
          <ul className="mt-2 grid grid-cols-3 gap-3">
            {MODE_PLANS.map(({ view, slug }) => (
              <li key={view}>
                <WikiLink slug={slug} hash={MODE_PLAN_ANCHOR} className="group block rounded-md focus-ring">
                  <span className="block overflow-hidden rounded-md border bg-white shadow-sm transition-shadow group-hover:shadow-md">
                    <img
                      src={diagramFiles(view).svg}
                      alt=""
                      width={1190}
                      height={1684}
                      loading="lazy"
                      decoding="async"
                      className="block h-auto w-full"
                    />
                  </span>
                  <span className="mt-1.5 block text-[13px] font-medium leading-snug group-hover:underline">
                    <span className="sr-only">Plano de </span>
                    {DIAGRAM_VIEWS[view].label}
                  </span>
                </WikiLink>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function WikiHome() {
  const start = START_HERE.map((slug) => findArticle(slug)).filter((a): a is ArticleMeta => a !== null);
  const recent = [...ARTICLES].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, RECENT_COUNT);
  // Las migas de un artículo llevan a su categoría: /wiki#interurbanos.
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    if (hash) goToSection(hash);
  }, []);
  return (
    <div className="mx-auto w-full max-w-[960px] px-4 pb-16 pt-6 md:px-8 md:pt-10">
      <header className="max-w-[680px]">
        <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight md:text-[36px]">
          El wiki del transporte del Gran Concepción
        </h1>
        <p className="mt-3 text-[16px] leading-relaxed text-muted-foreground md:text-[17px]">
          Cómo funcionan las micros, el Biotrén, los buses interurbanos y el pago electrónico: quién los
          opera, cuánto cuestan, bajo qué contrato y de dónde salen los datos del visor. Cada artículo cita
          sus fuentes.
        </p>
        <p className="mt-2 text-[12px] text-muted-foreground">
          {ARTICLES.length} artículos · el último cambio, el {readableDate(recent[0]?.updated ?? '')}
        </p>
        <WikiSearch large className="mt-4" onSelect={(slug) => navigateTo(slug)} />
      </header>

      <NetworkPlan />

      <section aria-labelledby="para-empezar" className="mt-10">
        <h2 id="para-empezar" className={SECTION_HEADING}>
          Para empezar
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {start.map((article) => (
            <li key={article.slug}>
              <WikiLink
                slug={article.slug}
                className="group flex h-full flex-col rounded-md border bg-card p-4 transition-colors focus-ring hover:bg-accent/50"
              >
                <span className="text-[16px] font-semibold leading-snug group-hover:underline">{article.title}</span>
                <span className="mt-1 line-clamp-3 text-[13px] leading-snug text-muted-foreground">{article.summary}</span>
              </WikiLink>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="categorias" className="mt-10">
        <h2 id="categorias" className={SECTION_HEADING}>
          Categorías
        </h2>
        <div className="mt-4 grid gap-x-10 gap-y-8 md:grid-cols-2">
          {SECTIONS.map((section) => {
            const items = articlesIn(section.id);
            if (items.length === 0) return null;
            return (
              <section key={section.id} id={section.id} aria-labelledby={`${section.id}-titulo`} className="scroll-mt-6">
                <h3 id={`${section.id}-titulo`} className="flex items-baseline justify-between gap-2 text-[16px] font-semibold">
                  {section.label}
                  <span className="text-[12px] font-normal text-muted-foreground">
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
      </section>

      <section aria-labelledby="actualizados" className="mt-10">
        <h2 id="actualizados" className={SECTION_HEADING}>
          Actualizados hace poco
        </h2>
        <ul className="mt-1 divide-y">
          {recent.map((article) => (
            <li key={article.slug} className="flex items-baseline justify-between gap-4">
              <ArticleLink article={article} />
              <span className="shrink-0 whitespace-nowrap text-[12px] text-muted-foreground">
                {readableDate(article.updated)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-10 rounded-md border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        Este wiki es <strong className="text-foreground">contribuido, no oficial</strong>. Cada artículo cita sus
        fuentes y se corrige cuando una fuente oficial cambia. Cómo se escribe y cómo sumar un artículo, en{' '}
        <WikiLink slug="sobre-este-wiki" className={`${LINK} text-foreground`}>
          Sobre este wiki
        </WikiLink>
        ; los artículos están en{' '}
        <a
          href={`${REPO_BASE}/tree/main/src/wiki/articles`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm text-foreground underline underline-offset-2 focus-ring"
        >
          GitHub
          <ExternalLink className="ml-0.5 inline size-3 align-[-0.1em]" aria-hidden />
        </a>
        .
      </p>
    </div>
  );
}
