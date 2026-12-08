// Botón "Ver en el wiki →" que renderiza solo si la entidad tiene
// artículo dedicado. Se usa en las detail sheets del mapa (route,
// terminal, eventualmente paradero) para llevar al usuario al artículo
// correspondiente sin contaminar la sheet con prosa.
//
// La fuente de verdad es `src/wiki/map-links.ts`. Cualquier nuevo
// enlace mapa→wiki se agrega ahí, NO acá.

import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SHEET_TOOL } from '@/components/sheet-context';
import {
  findWikiSlugForCorridor,
  findWikiSlugForProject,
  findWikiSlugForRouteCode,
  findWikiSlugForTerminal,
  wikiUrl,
} from '@/wiki/map-links';

type Props = (
  | { kind: 'route'; code: string }
  | { kind: 'corridor'; corridorId: string }
  | { kind: 'terminal'; terminalId: string }
  | { kind: 'project'; projectId: string }
  | { kind: 'slug'; slug: string }
) & {
  className?: string;
  /** Solo el ícono, para la fila del título de la ficha; el nombre no cambia. */
  iconOnly?: boolean;
};

function resolveSlug(props: Props): string | null {
  switch (props.kind) {
    case 'route':
      return findWikiSlugForRouteCode(props.code);
    case 'corridor':
      return findWikiSlugForCorridor(props.corridorId);
    case 'terminal':
      return findWikiSlugForTerminal(props.terminalId);
    case 'project':
      return findWikiSlugForProject(props.projectId);
    case 'slug':
      return props.slug;
  }
}

export function WikiLinkButton(props: Props) {
  const slug = resolveSlug(props);
  if (!slug) return null;
  if (props.iconOnly) {
    return (
      <Button size="icon" variant="ghost" asChild className={SHEET_TOOL}>
        <a href={wikiUrl(slug)} title="Ver en el wiki" className={props.className}>
          <BookOpen className="size-[18px]" aria-hidden />
          <span className="sr-only">Ver en el wiki</span>
        </a>
      </Button>
    );
  }
  return (
    <Button size="sm" variant="outline" asChild>
      <a href={wikiUrl(slug)} className={props.className}>
        <BookOpen className="size-3.5" />
        Ver en el wiki
      </a>
    </Button>
  );
}
