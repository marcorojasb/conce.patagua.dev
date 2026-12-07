import { StrictMode, lazy, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { TooltipProvider } from '@/components/ui/tooltip';
import { onChunkPreloadError } from '@/lib/chunk-reload';
import './index.css';

const App = lazy(() => import('./App'));
const WikiApp = lazy(() => import('./wiki/wiki-app'));
const ManualPrint = lazy(() => import('./wiki/manual-print'));

window.addEventListener('vite:preloadError', (event) => onChunkPreloadError(event));

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');

// Tiny path-based switch: /wiki and /wiki/* render the wiki, everything
// else renders the visor. Both are lazy chunks so users only download the
// app they actually opened. Internal navigation between visor and wiki
// uses regular <a href="/"> / <a href="/wiki">, full reload is fine
// because they're independent products.
function pickApp(): ReactNode {
  // Edición impresa del manual de normas gráficas, de la que sale su PDF
  // (scripts/build-manual-pdf.ts): sin cabecera ni índice del wiki.
  if (window.location.pathname.replace(/\/$/, '') === '/wiki/sistema-grafico/imprimir') {
    return <ManualPrint />;
  }
  if (window.location.pathname.startsWith('/wiki')) {
    return <WikiApp />;
  }
  return <App />;
}

createRoot(rootElement).render(
  <StrictMode>
    <TooltipProvider delayDuration={200}>
      <Suspense fallback={<div className="grid h-full place-items-center text-sm text-muted-foreground">Cargando…</div>}>
        {pickApp()}
      </Suspense>
    </TooltipProvider>
  </StrictMode>,
);
