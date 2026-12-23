// Páginas del wiki que no son artículos: la de cada categoría
// (/wiki/categoria:urbanos, con sus artículos de la A a la Z y el resumen de
// cada uno) y «Cambios recientes» (/wiki/cambios-recientes, todos los
// artículos agrupados por el día de su último cambio, con el historial de
// cada uno en GitHub). Salen de `articles.ts`: un artículo nuevo entra solo.

import type { ReactNode } from 'react';
import { ExternalLink, History } from 'lucide-react';
import { ARTICLES, articlesIn, SECTION_LABELS, SECTIONS, type ArticleMeta } from './articles';
import { ArticleLink, CrumbLink, goToSection, InlineLink, NavboxDot, NavboxRow, REPO_BASE } from './article-page';
import { readableDate } from './article-context';
import { categorySlug, followArticleLinks, navigateTo, wikiPath } from './navigation';

type SectionId = ArticleMeta['section'];

const PAGE = 'mx-auto w-full max-w-[1140px] px-4 pb-16 pt-4 md:px-8 md:pt-6';

const BY_TITLE = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Las migas y el título, como en un artículo. */
function PageHeader({ title, crumb }: { title: string; crumb?: { label: string; href: string; onGo: () => void } }) {
  return (
    <header className="mb-6">
      <nav aria-label="Migas de pan" className="text-[13px] text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-x-1.5">
          <li>
            <CrumbLink href="/wiki" onGo={() => navigateTo(null)}>
              Wiki
            </CrumbLink>
          </li>
          {crumb && (
            <>
              <li aria-hidden className="text-muted-foreground/70">
                ›
              </li>
              <li>
                <CrumbLink href={crumb.href} onGo={crumb.onGo}>
                  {crumb.label}
                </CrumbLink>
              </li>
            </>
          )}
        </ol>
      </nav>
      <h1 className="wiki-title mt-1">{title}</h1>
    </header>
  );
}

function PageFrame({ children }: { children: ReactNode }) {
  return (
    <div className={PAGE}>
      {/* Un clic en un enlace a un artículo cambia de página sin recargar, como en el artículo. */}
      <div className="prose-wiki min-w-0" onClick={(event) => followArticleLinks(event, goToSection)}>
        {children}
      </div>
    </div>
  );
}

/** La página de una categoría: su descripción y sus artículos, de la A a la Z, con su resumen. */
export function CategoryPage({ id }: { id: SectionId }) {
  const label = SECTION_LABELS[id];
  const description = SECTIONS.find((s) => s.id === id)?.description ?? '';
  const articles = [...articlesIn(id)].sort((a, b) => BY_TITLE.compare(a.title, b.title));
  return (
    <PageFrame>
      <PageHeader
        title={label}
        crumb={{ label: 'Categorías', href: '/wiki#categorias', onGo: () => navigateTo(null, '#categorias') }}
      />
      <p className="text-[16px] leading-relaxed text-muted-foreground md:text-[17px]">{description}</p>
      <section aria-labelledby="articulos-de-la-categoria" className="mt-6">
        <h2 id="articulos-de-la-categoria" className="flex items-baseline justify-between gap-3">
          <span className="wiki-h2">Artículos</span>
          <span className="whitespace-nowrap text-[13px] text-muted-foreground">
            {articles.length === 1 ? '1 artículo' : `${articles.length} artículos`}
          </span>
        </h2>
        <ul className="mt-2 divide-y border-y">
          {articles.map((article) => (
            <li key={article.slug}>
              <ArticleLink article={article} withSummary />
            </li>
          ))}
        </ul>
      </section>
      <CategoriesNavbox current={id} />
      <PageFooter />
    </PageFrame>
  );
}

/** Todas las categorías en una tarjeta, como la del pie de un artículo. */
function CategoriesNavbox({ current }: { current?: SectionId }) {
  return (
    <nav aria-label="Categorías del wiki" className="wiki-box mt-10 overflow-hidden text-[13px]">
      <NavboxRow label="Categorías">
        {SECTIONS.filter((s) => articlesIn(s.id).length > 0).map((s, i) => (
          <span key={s.id}>
            {i > 0 && <NavboxDot />}
            {s.id === current ? (
              <strong className="font-semibold" aria-current="page">
                {s.label}
              </strong>
            ) : (
              <InlineLink href={wikiPath(categorySlug(s.id))} onGo={() => navigateTo(categorySlug(s.id))}>
                {s.label}
              </InlineLink>
            )}
          </span>
        ))}
      </NavboxRow>
    </nav>
  );
}

function PageFooter() {
  return (
    <p className="mt-8 text-[12px] leading-relaxed text-muted-foreground">
      Wiki contribuido, no oficial. El texto está disponible bajo la licencia{' '}
      <InlineLink href={`${wikiPath('contacto')}#licencia`} onGo={() => navigateTo('contacto', '#licencia')}>
        CC BY 4.0
      </InlineLink>
      .
    </p>
  );
}

/** Todos los artículos por el día de su último cambio, el más reciente primero. */
export function RecentChangesPage() {
  const articles = [...ARTICLES].sort((a, b) => b.updated.localeCompare(a.updated) || BY_TITLE.compare(a.title, b.title));
  const days = new Map<string, ArticleMeta[]>();
  for (const article of articles) days.set(article.updated, [...(days.get(article.updated) ?? []), article]);
  return (
    <PageFrame>
      <PageHeader title="Cambios recientes" />
      <p className="wiki-link-zone text-[16px] leading-relaxed text-muted-foreground md:text-[17px]">
        Los {articles.length} artículos del wiki, del último corregido al más antiguo. Lo que cambió en cada uno, y
        cuándo, está en su{' '}
        <a href={`${REPO_BASE}/commits/main/src/wiki/articles`} target="_blank" rel="noopener noreferrer">
          historial en GitHub
          <ExternalLink className="ml-0.5 inline size-3 align-[-0.1em]" aria-hidden />
        </a>
        .
      </p>
      <div className="mt-6 space-y-6">
        {[...days].map(([day, list]) => (
          <section key={day} aria-labelledby={`cambios-${day}`}>
            <h2 id={`cambios-${day}`} className="wiki-heading text-[18px] leading-snug">
              {readableDate(day)}
            </h2>
            <ul className="mt-1.5 divide-y border-y">
              {list.map((article) => (
                <li key={article.slug} className="flex items-center justify-between gap-4">
                  <span className="min-w-0">
                    <ArticleLink article={article} />
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-[12px] text-muted-foreground">
                    <span className="max-sm:hidden">{SECTION_LABELS[article.section]}</span>
                    <a
                      href={`${REPO_BASE}/commits/main/src/wiki/articles/${article.slug}.tsx`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Historial de ${article.title}`}
                      className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-ring"
                    >
                      <History className="size-3.5" aria-hidden />
                      <span className="max-sm:hidden">Historial</span>
                    </a>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <CategoriesNavbox />
      <PageFooter />
    </PageFrame>
  );
}
