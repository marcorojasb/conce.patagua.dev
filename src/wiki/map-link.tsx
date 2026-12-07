// Componente <MapLink>, disponible para artículos del wiki que quieran
// enlazar a una vista enfocada del visor. Renderiza un anchor con la URL
// `/` + `?focus=<kind>:<id>` que el visor reconoce en su primer render
// (ver `parseView` en `src/lib/view-state.ts`).
//
// Uso típico desde un artículo:
//
//   import { MapLink } from '@/wiki/map-link';
//
//   <MapLink corridor="ruta-201">Ver corredor en el mapa →</MapLink>
//   <MapLink route="10A">Trazado 10A en el visor →</MapLink>
//   <MapLink terminal="osm-way-135488014">Estación Intermodal →</MapLink>
//   <MapLink project="biotren-extension-coronel-lota">Tramo futuro →</MapLink>
//   <MapLink rural="CTR0402">Bus rural Lota–Patagual–Santa Juana →</MapLink>
//
// El componente NO valida que la entidad exista, eso es decisión del
// autor del artículo. El visor sí hace fallback graceful: si el id no
// se encuentra, abre la vista por defecto sin centrar nada.

import { MapPin } from 'lucide-react';
import { mapFocusUrl } from '@/wiki/map-links';

type Props = {
  children?: React.ReactNode;
  className?: string;
} & (
  | { route: string }
  | { corridor: string }
  | { terminal: string }
  | { stop: string }
  | { poi: string }
  | { project: string }
  | { rural: string }
);

function resolveTarget(props: Props): {
  kind: 'route' | 'corridor' | 'terminal' | 'stop' | 'poi' | 'project' | 'rural';
  id: string;
} {
  if ('route' in props) return { kind: 'route', id: props.route };
  if ('corridor' in props) return { kind: 'corridor', id: props.corridor };
  if ('terminal' in props) return { kind: 'terminal', id: props.terminal };
  if ('stop' in props) return { kind: 'stop', id: props.stop };
  if ('project' in props) return { kind: 'project', id: props.project };
  if ('rural' in props) return { kind: 'rural', id: props.rural };
  return { kind: 'poi', id: props.poi };
}

export function MapLink(props: Props) {
  const { kind, id } = resolveTarget(props);
  const href = mapFocusUrl(kind, id);
  const label =
    props.children ?? 'Ver en el mapa →';
  return (
    <a
      href={href}
      className={
        props.className ??
        // 40×40 px en el teléfono, para el dedo (medía 31×17). El margen
        // negativo deja fuera del flujo lo que pasa de una línea de texto: ni
        // la línea ni el chip de FactStrip crecen con el enlace.
        'inline-flex min-h-10 min-w-10 -my-3 items-center justify-center rounded-sm text-[13px] underline underline-offset-2 focus-ring hover:text-foreground md:my-0 md:min-h-0 md:min-w-0'
      }
    >
      {/* Ícono y texto en una misma línea: la línea base del enlace es la del
          texto (con el ícono como primer hijo flex era el borde del ícono, 2 px
          más abajo que la letra de al lado). */}
      <span>
        <MapPin className="mr-1 inline size-3 align-[-0.125em]" aria-hidden />
        {label}
      </span>
    </a>
  );
}
