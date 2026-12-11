// Contacto del sitio: una sola dirección para todo el visor y el wiki
// (Contacto y licencia, la hoja de fuentes, privacidad y el «Reportar» de la
// ficha del recorrido). Si cambia, cambia acá.

export const CONTACT_EMAIL = 'conce@patagua.dev';

export const CONTACT_PAGE = '/wiki/contacto';

/**
 * Enlace `mailto:` con el asunto y el cuerpo ya escritos (quien escribe los
 * puede cambiar antes de enviar). Con `encodeURIComponent` y no con
 * URLSearchParams: los programas de correo muestran el «+» de los espacios tal cual.
 */
export function contactMailto({ subject, body }: { subject?: string; body?: string } = {}): string {
  const params = [
    subject ? `subject=${encodeURIComponent(subject)}` : null,
    body ? `body=${encodeURIComponent(body)}` : null,
  ].filter(Boolean);
  return `mailto:${CONTACT_EMAIL}${params.length > 0 ? `?${params.join('&')}` : ''}`;
}

/** Correo para reportar un problema con un recorrido: el asunto dice cuál y el cuerpo lleva su enlace. */
export function routeReportMailto(code: string): string {
  return contactMailto({
    subject: `Recorrido ${code}: problema en conce.patagua.dev`,
    body: `Recorrido: https://conce.patagua.dev/?route=${encodeURIComponent(code)}\n\nQué pasa:\n`,
  });
}
