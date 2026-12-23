// Citas de un artículo del wiki, como en un wiki: en el texto, una llamada
// chica y numerada ([3]) que abre la referencia; al pie, «Referencias» con la
// lista numerada y «Enlaces externos» con lo que el texto enlaza sin citar.
//
// Las fuentes de una sección (<Sources>, en articles/_components.tsx) van
// como llamadas pegadas al último párrafo; las del texto (<SourceLink>
// suelto) quedan como enlaces y entran a «Enlaces externos». El número de
// cada fuente sale del orden en que aparece en el artículo ya dibujado
// (`readCitations`, en src/wiki/article-page.tsx): una fuente citada dos
// veces lleva el mismo número. Fuera de la página de un artículo (la edición
// impresa del manual) no hay números y la llamada es un enlace con su nombre.

import { Children, createContext, Fragment, isValidElement, use, type MouseEvent, type ReactNode } from 'react';
import { Tooltip } from '@/components/ui/tooltip';
import { isPlainClick } from './navigation';

export interface CitedSource {
  href: string;
  label: string;
  host: string;
}

export interface CitationIndex {
  /** Número de una fuente citada, o null mientras el artículo no termina de dibujarse. */
  numberOf: (href: string) => number | null;
  /** Lleva a la referencia `n` de «Referencias»; `from` es la llamada, para volver a ella. */
  open: (n: number, from: HTMLElement) => void;
}

export const Citations = createContext<CitationIndex | null>(null);

export function hostOf(href: string): string {
  try {
    return new URL(href, 'https://conce.patagua.dev').hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Una llamada a una fuente: «[3]», con el nombre de la fuente al pasar encima. */
export function CiteMark({ href, label }: { href: string; label: string }) {
  const index = use(Citations);
  if (!index) {
    return (
      <span className="wiki-cite">
        (
        <a href={href} target="_blank" rel="noopener noreferrer" data-source={href} data-cite="" data-label={label}>
          {label}
        </a>
        )
      </span>
    );
  }
  const n = index.numberOf(href);
  const host = hostOf(href);
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event) || n === null) return;
    event.preventDefault();
    index.open(n, event.currentTarget);
  };
  return (
    <sup className="wiki-cite">
      <Tooltip
        side="top"
        content={
          <span className="block max-w-[18rem] text-[12px] leading-snug">
            {label}
            {host && !label.toLowerCase().includes(host.split('.')[0]) && <span className="text-muted-foreground"> · {host}</span>}
          </span>
        }
      >
        <a
          href={n === null ? href : `#ref-${n}`}
          onClick={onClick}
          data-source={href}
          data-cite=""
          data-cite-n={n ?? undefined}
          data-label={label}
          aria-label={n === null ? label : `Referencia ${n}: ${label}`}
          className={n === null ? 'invisible' : undefined}
        >
          [{n ?? 0}]
        </a>
      </Tooltip>
    </sup>
  );
}

/** Varias llamadas seguidas, sin espacio entre ellas: «[3][4]». */
export function CiteMarks({ sources }: { sources: Array<{ href: string; label: string }> }) {
  return (
    <>
      {sources.map((source) => (
        <CiteMark key={source.href} href={source.href} label={source.label} />
      ))}
    </>
  );
}

/** El texto de un nodo de React (el nombre de una fuente escrito con <em> o cifras adentro). */
export function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/**
 * Las fuentes que trae un bloque <Sources>: cada elemento con `href` (los
 * <SourceLink>, también dentro de un fragmento o de un `map`), con su nombre.
 */
export function sourcesIn(children: ReactNode): Array<{ href: string; label: string }> {
  const out: Array<{ href: string; label: string }> = [];
  const visit = (node: ReactNode) => {
    for (const child of Children.toArray(node)) {
      if (!isValidElement<{ href?: unknown; children?: ReactNode }>(child)) continue;
      if (child.type === Fragment) {
        visit(child.props.children);
        continue;
      }
      if (typeof child.props.href === 'string') {
        out.push({ href: child.props.href, label: textOf(child.props.children).replace(/\s+/g, ' ').trim() });
        continue;
      }
      visit(child.props.children);
    }
  };
  visit(children);
  return out;
}

/**
 * Las citas del artículo ya dibujado: las llamadas numeradas en el orden en
 * que aparecen (una fuente repetida, una vez) y los enlaces a fuentes del
 * texto que no se citan con número.
 */
export function readCitations(body: HTMLElement): { cited: CitedSource[]; external: CitedSource[] } {
  const cited = new Map<string, CitedSource>();
  const external = new Map<string, CitedSource>();
  for (const a of body.querySelectorAll<HTMLAnchorElement>('a[data-source]')) {
    const raw = a.dataset.source || a.getAttribute('href') || '';
    let href: string;
    try {
      href = new URL(raw, window.location.href).href;
    } catch {
      continue;
    }
    const host = hostOf(href);
    if (!host) continue;
    // Las de la cronología iban entre paréntesis: «(BioBioChile)».
    const label = (a.dataset.label ?? a.textContent ?? '').trim().replace(/^\((.*)\)$/, '$1') || host;
    const target = a.hasAttribute('data-cite') ? cited : external;
    if (!target.has(href)) target.set(href, { href, label, host });
  }
  for (const href of cited.keys()) external.delete(href);
  return { cited: [...cited.values()], external: [...external.values()] };
}
