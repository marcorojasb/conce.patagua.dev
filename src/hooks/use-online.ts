import { useSyncExternalStore } from 'react';

// Si el equipo tiene red, según el navegador. `navigator.onLine` solo es
// seguro cuando dice false: con true puede igual faltar internet (un wifi sin
// salida), y eso lo dicen las consultas que fallan. Por eso «sin conexión» se
// muestra solo con false.

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const getOnline = () => navigator.onLine;

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, getOnline, () => true);
}
