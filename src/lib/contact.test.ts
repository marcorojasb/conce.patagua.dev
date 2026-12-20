import { describe, expect, it } from 'vitest';
import { CONTACT_EMAIL, contactMailto, routeReportMailto } from './contact';

describe('contacto', () => {
  it('sin asunto ni cuerpo es solo la dirección', () => {
    expect(contactMailto()).toBe(`mailto:${CONTACT_EMAIL}`);
  });

  it('los espacios y saltos van como %20 y %0A, no como «+»', () => {
    const href = contactMailto({ subject: 'Hola qué tal', body: 'línea 1\nlínea 2' });
    expect(href).toBe(`mailto:${CONTACT_EMAIL}?subject=Hola%20qu%C3%A9%20tal&body=l%C3%ADnea%201%0Al%C3%ADnea%202`);
    expect(href).not.toContain('+');
  });

  it('el reporte de un recorrido nombra la línea y lleva su enlace', () => {
    const href = routeReportMailto('30QE');
    const url = new URL(href);
    expect(url.protocol).toBe('mailto:');
    expect(url.pathname).toBe(CONTACT_EMAIL);
    const subject = decodeURIComponent(href.match(/subject=([^&]*)/)![1]);
    const body = decodeURIComponent(href.match(/body=([^&]*)/)![1]);
    expect(subject).toBe('Recorrido 30QE: problema en conce.patagua.dev');
    expect(body).toContain('https://conce.patagua.dev/?route=30QE');
  });
});
