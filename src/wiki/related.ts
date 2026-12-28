// «Véase también» de cada artículo: pares de temas que se leen juntos. Cada
// fila vale en los dos sentidos (si A lleva a B, B lleva a A), así que un
// artículo nuevo se suma con una sola fila. Lo que no está acá lo cubren los
// demás artículos de su categoría, al pie de cada artículo.

import { ARTICLES, findArticle, type ArticleMeta } from './articles';

const SEE_ALSO: Array<[string, string[]]> = [
  ['seremitt-dtpr-biobio', ['perimetro-exclusion-gran-concepcion-2024', 'subsidio-ley-20378', 'gtfs-gran-concepcion', 'corredores-transporte-publico-mop-biobio']],
  ['perimetro-exclusion-gran-concepcion-2024', ['perimetro-exclusion-tome', 'buspay', 'micros-urbanas-gran-concepcion', 'subsidio-ley-20378']],
  ['perimetro-exclusion-tome', ['concepcion-tome', 'buspay', 'corredores-transporte-publico-mop-biobio']],
  ['buspay', ['ruta-201-santa-juana', 'micros-urbanas-gran-concepcion', 'taxis-colectivos-gran-concepcion']],
  ['corredores-transporte-publico-mop-biobio', ['concepcion-coronel-lota', 'concepcion-tome', 'biotren-extensiones-proyectos']],
  ['subsidio-ley-20378', ['ruta-201-santa-juana', 'concepcion-florida']],
  ['servicios-rurales-subsidiados', ['ruta-201-santa-juana', 'concepcion-florida', 'subsidio-ley-20378']],
  ['recorridos-interurbanos', ['ruta-201-santa-juana', 'concepcion-tome', 'concepcion-coronel-lota', 'concepcion-florida', 'concepcion-yumbel', 'gtfs-gran-concepcion']],
  ['ruta-201-santa-juana', ['gtfs-gran-concepcion']],
  ['concepcion-florida', ['concepcion-yumbel']],
  ['concepcion-tome', ['biotren-extensiones-proyectos']],
  ['concepcion-coronel-lota', ['biotren', 'biotren-extensiones-proyectos']],
  ['micros-urbanas-gran-concepcion', ['gtfs-gran-concepcion', 'taxis-colectivos-gran-concepcion']],
  ['ferias-libres', ['micros-urbanas-gran-concepcion', 'como-calcula-el-planificador', 'openstreetmap-fuente-visor', 'seremitt-dtpr-biobio']],
  ['recorrido-80tc-las-galaxias', ['micros-alto-estandar', 'micros-urbanas-gran-concepcion', 'buspay']],
  ['viaducto-chacabuco', ['micros-urbanas-gran-concepcion', 'corredores-transporte-publico-mop-biobio', 'seremitt-dtpr-biobio']],
  ['micros-alto-estandar', ['micros-urbanas-gran-concepcion', 'buspay', 'perimetro-exclusion-gran-concepcion-2024', 'concepcion-coronel-lota']],
  ['biotren', ['biotren-extensiones-proyectos', 'ruta-201-santa-juana', 'openstreetmap-fuente-visor']],
  ['plano-red-gran-concepcion', ['biotren', 'micros-urbanas-gran-concepcion', 'recorridos-interurbanos']],
  ['gtfs-gran-concepcion', ['openstreetmap-fuente-visor', 'perimetro-exclusion-gran-concepcion-2024']],
  ['sistema-grafico', ['sistema-grafico-interfaz', 'sistema-grafico-piezas', 'sistema-grafico-ir']],
  ['sistema-grafico-ir', ['sistema-grafico-interfaz', 'como-calcula-el-planificador']],
  ['sistema-grafico-piezas', ['editor-de-avisos']],
  ['sobre-este-wiki', ['gtfs-gran-concepcion', 'openstreetmap-fuente-visor']],
  ['privacidad', ['sobre-este-wiki', 'openstreetmap-fuente-visor', 'buspay']],
  ['contacto', ['privacidad', 'sobre-este-wiki', 'openstreetmap-fuente-visor', 'sistema-grafico']],
  ['como-calcula-el-planificador', ['gtfs-gran-concepcion', 'openstreetmap-fuente-visor', 'biotren', 'buspay', 'privacidad']],
];

/** Todos los slugs que nombra la tabla, para la prueba. */
export const SEE_ALSO_SLUGS = [...new Set(SEE_ALSO.flatMap(([slug, others]) => [slug, ...others]))];

/** Hasta `limit` artículos relacionados, en el orden de la tabla. */
export function relatedArticles(slug: string, limit = 6): ArticleMeta[] {
  const out: string[] = [];
  for (const [from, to] of SEE_ALSO) {
    if (from === slug) out.push(...to);
    else if (to.includes(slug)) out.push(from);
  }
  return [...new Set(out)]
    .map((s) => findArticle(s))
    .filter((a): a is ArticleMeta => a !== null)
    .slice(0, limit);
}

/** Los demás artículos de su categoría que no están ya entre los relacionados. */
export function sameSectionArticles(article: ArticleMeta, exclude: ArticleMeta[]): ArticleMeta[] {
  const skip = new Set([article.slug, ...exclude.map((a) => a.slug)]);
  return ARTICLES.filter((a) => a.section === article.section && !skip.has(a.slug));
}
