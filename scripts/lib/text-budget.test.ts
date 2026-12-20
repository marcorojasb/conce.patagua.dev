import { describe, expect, it } from 'vitest';
import { countSentences, countWords, textExcess, textKey } from './text-budget.ts';

describe('presupuesto de texto', () => {
  it('cuenta como palabra lo que va entre espacios y tiene letra o cifra', () => {
    expect(countWords('Horario 05:00–22:00 · cada 12–13 min')).toBe(5);
    expect(countWords('  ·  ')).toBe(0);
  });

  it('no corta oraciones en las abreviaturas de calles, paraderos y decretos', () => {
    expect(countSentences('Dejan el recorrido después de Lientur esq. Freire y lo retoman en O’Higgins esq. Orompello.')).toBe(1);
    expect(countSentences('a Pta. Los Leones')).toBe(1);
    expect(countSentences('Term. Collao ↔ Michaihue')).toBe(1);
    expect(countSentences('Adjudicación · D.Ex. 1875/2023 (11 may 2023)')).toBe(1);
    expect(countSentences('DTPR · Res. Ex. 2211/2022')).toBe(1);
    expect(countSentences('a Pobl. Porvenir')).toBe(1);
  });

  it('cuenta las oraciones de una explicación', () => {
    expect(countSentences('4 son por ferias libres de hoy. Puede no haber aviso oficial.')).toBe(2);
    expect(countSentences('No pasa por Bulgaria esq. Grecia Poniente. Lo muestran 5 micros; otras 12 líneas hacen lo mismo. Puede no haber aviso oficial.')).toBe(3);
    expect(countSentences('Con tarjeta Conecta, desde el 2 ene 2026. Con transbordo en Concepción se paga un solo pasaje.')).toBe(2);
    expect(countSentences('')).toBe(0);
  });

  it('una frase de estado cabe en la pantalla; una explicación no', () => {
    expect(textExcess({ text: 'Ninguna micro con GPS ahora', zone: 'pantalla' })).toBeNull();
    expect(textExcess({ text: 'Feria libre · Av. Central · 07:00–16:00', zone: 'pantalla' })).toBeNull();
    expect(textExcess({ text: '9 de cada 10 dejan el recorrido después de Grecia esq. Atenas Sur y lo retoman en Grecia esq. Atenas Norte; las demás siguen pasando.', zone: 'pantalla' })).toMatchObject({ words: 25 });
    expect(textExcess({ text: 'Sin GPS en la mayoría de las líneas. El mapa estima las micros.', zone: 'pantalla' })).toMatchObject({ sentences: 2 });
  });

  it('la lectura y el wiki tienen más lugar', () => {
    const paragraph = Array.from({ length: 50 }, (_, i) => `palabra${i}`).join(' ');
    expect(textExcess({ text: paragraph, zone: 'pantalla' })).not.toBeNull();
    expect(textExcess({ text: paragraph, zone: 'lectura' })).toBeNull();
    expect(textExcess({ text: paragraph, zone: 'wiki' })).toBeNull();
  });

  it('la clave en la base no cambia con las cifras', () => {
    const a = textKey('avisos-tacos', { text: 'A 4 km/h; lo común a esta hora, 56 km/h.', zone: 'pantalla' });
    const b = textKey('avisos-tacos', { text: 'A 11 km/h; lo común a esta hora, 28 km/h.', zone: 'pantalla' });
    expect(a).toBe(b);
  });
});
