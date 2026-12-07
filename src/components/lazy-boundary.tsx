import { Component, Suspense, type ReactNode } from 'react';
import { reloadingForNewDeploy } from '@/lib/chunk-reload';

interface Props {
  children: ReactNode;
  /** Qué se muestra (la ficha o el panel): al cambiar, se vuelve a intentar. */
  resetKey: string;
  /** Se llama una vez si el chunk no carga (p. ej. sin red o tras un nuevo despliegue). */
  onError: () => void;
}

interface State {
  failed: boolean;
}

/**
 * Las fichas y herramientas se cargan con import() diferido. Si ese chunk
 * falla, sin un límite de error React desmonta toda la app y el mapa queda en
 * blanco; así solo se cierra lo que no cargó. Se reintenta al cambiar
 * `resetKey`, no con cada render: los hijos son un elemento nuevo en cada
 * render del padre y el aviso de onError hace un render, así que reintentar
 * ahí volvía a fallar en bucle hasta que React desmontaba todo.
 */
export class LazyBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(): void {
    // Con la página recargándose por un despliegue nuevo, la ficha vuelve sola.
    if (!reloadingForNewDeploy()) this.props.onError();
  }

  componentDidUpdate(prev: Props): void {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (this.state.failed) return null;
    return <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
