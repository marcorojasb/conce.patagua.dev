import { describe, expect, it } from 'vitest';
import { chileWallTime } from '@/lib/chile-time';
import { count, dayLabel, dayStory, dayTitle, dayVideoTexts, sceneAt, type DayStory } from './day-story';
import { ALT_MAX, LOOKS_LIKE_LINK, VISOR_SITE, X_MAX, xLength } from './social-posts';

const at = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return chileWallTime(day, h * 60 + m).getTime();
};

/** La curva de un rato cada 5 min desde `from`, con las micros que da `micros` según la hora de Chile en minutos. */
function series(from: string, to: string, micros: (minutes: number) => number) {
  const [h0, m0] = from.split(':').map(Number);
  const [h1, m1] = to.split(':').map(Number);
  const out: Array<{ t: number; micros: number }> = [];
  for (let minutes = h0 * 60 + m0; minutes <= h1 * 60 + m1; minutes += 5) out.push({ t: (minutes - h0 * 60 - m0) * 60, micros: Math.round(micros(minutes)) });
  return out;
}

// Como el sábado 12 dic 2026: casi nada a las 05:30, sube rápido de 06:00 a 08:00 y sigue subiendo lento.
const saturday = series('05:30', '13:00', (min) => (min < 360 ? 3 + (min - 330) * 1.3 : min < 480 ? 42 + (min - 360) * 3.15 : 420 + (min - 480) * 0.85));
const FROM = at('2026-12-12', '05:30');

describe('dayLabel y count', () => {
  it('escriben la fecha y las cifras como el visor', () => {
    expect(dayLabel('2026-12-12')).toBe('Sábado 12 dic 2026');
    expect(dayLabel('2026-12-08')).toBe('Martes 8 dic 2026');
    expect(count(919)).toBe('919');
    expect(count(1042.4)).toBe('1.042');
  });
});

describe('dayTitle', () => {
  it('dice el día de la semana y la parte del día por la hora del medio del rato', () => {
    expect(dayTitle('2026-12-12', 1, at('2026-12-12', '05:30'), at('2026-12-12', '13:00'))).toBe('Un sábado por la mañana');
    expect(dayTitle('2026-12-13', 2, at('2026-12-13', '14:00'), at('2026-12-13', '19:00'))).toBe('Un domingo por la tarde');
    expect(dayTitle('2026-12-11', 0, at('2026-12-11', '20:00'), at('2026-12-11', '23:30'))).toBe('Un viernes por la noche');
    expect(dayTitle('2026-12-11', 0, at('2026-12-11', '01:00'), at('2026-12-11', '05:00'))).toBe('Un viernes de madrugada');
  });

  it('nombra el festivo que no cae en domingo, y un rato largo es solo el día', () => {
    expect(dayTitle('2026-12-08', 2, at('2026-12-08', '06:00'), at('2026-12-08', '12:00'))).toBe('Un martes festivo por la mañana');
    expect(dayTitle('2026-12-12', 1, at('2026-12-12', '05:00'), at('2026-12-12', '23:00'))).toBe('Un sábado');
  });
});

describe('dayStory', () => {
  const story = dayStory(saturday, FROM, 919);

  it('cuenta cómo empieza, cuándo más se sumaron y, al final, lo más que hubo', () => {
    expect(story.scenes.map((s) => s.text)).toEqual([
      '05:30. Salen las primeras micros.',
      `De 06:00 a 08:00 se sumaron ${saturday[30].micros - saturday[6].micros} micros, una cada 19 segundos.`,
    ]);
    // Lo más cae al final del rato: lo dice solo el cuadro del final.
    expect(story.closing).toBe(`Lo más: ${saturday.at(-1)!.micros} micros a las 13:00. En todo el rato anduvieron 919 distintas.`);
    // La frase de cuándo más se sumaron sale cuando terminan esas dos horas.
    expect(story.scenes[1].t).toBe(saturday[30].t);
  });

  it('con micros ya en la calle al comienzo lo dice, y lo más que hubo en medio del rato es una escena', () => {
    const evening = series('17:00', '23:00', (min) => (min < 1140 ? 500 + (min - 1020) * 1.5 : 680 - (min - 1140) * 2.5));
    const { scenes, closing } = dayStory(evening, at('2026-12-11', '17:00'), 1042);
    expect(scenes[0].text).toBe('17:00. Ya hay 500 micros en la calle.');
    expect(scenes.map((s) => s.text)).toContain('19:00. 680 micros en la calle, lo más del rato.');
    expect(closing).toBe('Lo más: 680 micros a las 19:00. En todo el rato anduvieron 1.042 distintas.');
  });

  it('dice el ritmo en minutos cuando se suma menos de una micro por minuto y medio', () => {
    const slow = series('06:00', '10:00', (min) => 100 + (min - 360) * 0.4);
    expect(dayStory(slow, at('2026-12-13', '06:00'), 200).scenes.map((s) => s.text)).toContain('De 06:00 a 08:00 se sumaron 48 micros, una cada 3 minutos.');
  });

  it('no deja dos frases tan juntas que no se alcancen a leer: queda la que viene después', () => {
    // Lo más llega 20 min después de terminar la subida, en un rato de 6 h.
    const quick = series('06:00', '12:00', (min) => (min < 480 ? 20 + (min - 360) * 4 : min < 500 ? 500 + (min - 480) : 520 - (min - 500) * 0.5));
    const texts = dayStory(quick, at('2026-12-10', '06:00'), 600).scenes.map((s) => s.text);
    expect(texts).toContain('08:20. 520 micros en la calle, lo más del rato.');
    expect(texts.some((t) => t.startsWith('De 06:00 a 08:00'))).toBe(false);
  });

  it('sceneAt da la frase de la última escena que empezó', () => {
    expect(sceneAt(story.scenes, 0)).toBe(story.scenes[0].text);
    expect(sceneAt(story.scenes, story.scenes[1].t - 1)).toBe(story.scenes[0].text);
    expect(sceneAt(story.scenes, story.scenes[1].t)).toBe(story.scenes[1].text);
    expect(sceneAt([], 10)).toBe('');
  });
});

describe('dayVideoTexts', () => {
  const story = dayStory(saturday, FROM, 919);
  const input = { title: 'Un sábado por la mañana', day: '2026-12-12', from: FROM, to: at('2026-12-12', '13:00'), story };

  it('X: 280 caracteres o menos como los cuenta X, con las frases del video y el visor al final', () => {
    const { x } = dayVideoTexts(input);
    expect(xLength(x)).toBeLessThanOrEqual(X_MAX);
    expect(x.startsWith('Un sábado por la mañana en el Gran Concepción: el 12 dic 2026, de 05:30 a 13:00, según el GPS de las micros.')).toBe(true);
    expect(x).toContain(story.scenes[1].text);
    expect(x).toContain(story.closing);
    expect(x.endsWith(` ${VISOR_SITE}`)).toBe(true);
  });

  it('X: si no cabe, deja fuera las frases del medio y nunca corta una', () => {
    const long: DayStory = { ...story, scenes: [story.scenes[0], { t: 9000, text: `${story.scenes[1].text} ${'Y otra frase larga que no cabe.'.repeat(3)}` }] };
    const { x } = dayVideoTexts({ ...input, story: long });
    expect(xLength(x)).toBeLessThanOrEqual(X_MAX);
    expect(x).not.toContain('se sumaron');
    expect(x).toContain(story.closing);
  });

  it('Instagram: sin enlaces, cada frase en su renglón y el enlace del perfil', () => {
    const { instagram } = dayVideoTexts(input);
    expect(instagram.match(LOOKS_LIKE_LINK)).toBeNull();
    expect(instagram.split('\n\n')[0]).toBe('Un sábado por la mañana · 12 dic 2026');
    for (const scene of story.scenes) expect(instagram.split('\n')).toContain(scene.text);
    expect(instagram.endsWith('enlace en el perfil.')).toBe(true);
  });

  it('texto alternativo: dice qué se ve y lo que dicen las frases, sin pasarse del largo', () => {
    const { alt } = dayVideoTexts(input);
    expect(alt.length).toBeLessThanOrEqual(ALT_MAX);
    expect(alt).toContain('cuadrados verdes');
    for (const scene of story.scenes) expect(alt).toContain(scene.text);
    expect(alt.endsWith(story.closing)).toBe(true);
    expect(alt).not.toContain('…');
  });
});
