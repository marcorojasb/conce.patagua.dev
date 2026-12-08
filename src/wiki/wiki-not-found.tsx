// Una dirección del wiki que no existe («/wiki/no-existe»): antes abría la
// portada sin decir nada y un enlace roto pasaba inadvertido. Ahora lo dice,
// ofrece el buscador y los artículos que más se le parecen (o los destacados
// de la portada) y un enlace a la portada.

import { ARTICLES, findArticle, type ArticleMeta } from './articles';
import { ArticleLink } from './article-page';
import { followWikiLink, navigateTo, wikiPath } from './navigation';
import { FEATURED_ARTICLES } from './portal';
import { similarArticles } from './search';
import { WikiSearch } from './wiki-search';

export function WikiNotFound({ slug }: { slug: string }) {
  const similar = similarArticles(slug);
  const featured = FEATURED_ARTICLES.map((f) => findArticle(f.slug)).filter((a): a is ArticleMeta => a !== null);
  const suggestions = similar.length > 0 ? similar : featured.slice(0, 5);
  return (
    <div className="mx-auto w-full max-w-[760px] px-4 pb-16 pt-5 md:px-8 md:pt-8" data-wiki-not-found>
      <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight md:text-[34px]">No encontramos esta página</h1>
      <p className="mt-2.5 text-[16px] leading-relaxed text-muted-foreground">
        En el wiki no hay un artículo en{' '}
        <span className="break-all font-mono text-[14px] text-foreground">{wikiPath(decodeURIComponent(slug))}</span>. Puede que
        el enlace esté mal escrito o que el artículo haya cambiado de nombre. Búscalo entre sus {ARTICLES.length} artículos:
      </p>
      <WikiSearch large className="mt-4" onSelect={(next) => navigateTo(next)}>
        <section aria-label={similar.length > 0 ? 'Artículos parecidos' : 'Artículos destacados'} className="mt-6">
          <h2 className="text-[16px] font-semibold leading-snug tracking-tight">
            {similar.length > 0 ? 'Quizás buscabas' : 'Para empezar'}
          </h2>
          <ul className="mt-1 divide-y">
            {suggestions.map((article) => (
              <li key={article.slug}>
                <ArticleLink article={article} withSummary />
              </li>
            ))}
          </ul>
        </section>
      </WikiSearch>
      <p className="mt-6 text-[14px]">
        <a
          href={wikiPath(null)}
          onClick={(event) => followWikiLink(event, () => navigateTo(null))}
          className="font-medium underline underline-offset-2 hover:opacity-80 focus-ring"
        >
          Ir a la portada del wiki
        </a>
      </p>
    </div>
  );
}
