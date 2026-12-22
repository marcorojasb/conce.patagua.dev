import { StrictMode, lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { loadPage, onChunkPreloadError, scriptLoaded } from '@/lib/chunk-reload';
import { keepDocumentInPlace } from '@/lib/document-scroll';
import './fonts.css';
import './index.css';

const page = (load: () => Promise<{ default: ComponentType }>) => lazy(() => loadPage(load).catch(() => ({ default: PageUnavailable })));
const App = page(() => import('./App'));
const WikiApp = page(() => import('./wiki/wiki-app'));
const ManualPrint = page(() => import('./wiki/manual-print'));

scriptLoaded();
window.addEventListener('vite:preloadError', (event) => onChunkPreloadError(event));

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');

/** Los archivos de la página no llegaron, después de varios intentos o sin red (chunk-reload.ts). */
function PageUnavailable() {
  return (
    <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 text-cuerpo leading-5">
      No se pudo cargar
      <Button variant="outline" onClick={() => window.location.reload()}>
        Reintentar
      </Button>
    </div>
  );
}

// Tiny path-based switch: /wiki and /wiki/* render the wiki, everything
// else renders the visor. Both are lazy chunks so users only download the
// app they actually opened. Internal navigation between visor and wiki
// uses regular <a href="/"> / <a href="/wiki">, full reload is fine
// because they're independent products.
function pickApp(): ReactNode {
  // Edición impresa del manual de normas gráficas, de la que sale su PDF
  // (scripts/build-manual-pdf.ts): sin cabecera ni índice del wiki. Es la
  // única página cuyo documento se desplaza.
  if (window.location.pathname.replace(/\/$/, '') === '/wiki/sistema-grafico/imprimir') {
    return <ManualPrint />;
  }
  keepDocumentInPlace();
  if (window.location.pathname.startsWith('/wiki')) {
    return <WikiApp />;
  }
  return <App />;
}

createRoot(rootElement).render(
  <StrictMode>
    <TooltipProvider delayDuration={200}>
      <Suspense fallback={<div className="grid h-full place-items-center text-cuerpo leading-5 text-muted-foreground">Cargando…</div>}>
        {pickApp()}
      </Suspense>
    </TooltipProvider>
  </StrictMode>,
);
