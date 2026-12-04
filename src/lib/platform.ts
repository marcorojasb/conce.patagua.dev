// El atajo del buscador se escribe ⌘K en Mac (y iPad con teclado) y Ctrl K en
// el resto; el listener de la cabecera acepta las dos teclas en todas partes.
// Se mira una sola vez al cargar el módulo: userAgentData no existe en Safari
// ni en Firefox, así que se cae a navigator.platform ("MacIntel", "iPhone").

export function isApplePlatform(platform: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function detectPlatform(): string {
  if (typeof navigator === 'undefined') return '';
  const data = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  return data?.platform || navigator.platform || '';
}

/** Tecla que acompaña a la K del buscador, como se rotula en esta plataforma. */
export const SEARCH_MODIFIER_KEY = isApplePlatform(detectPlatform()) ? '⌘' : 'Ctrl';
