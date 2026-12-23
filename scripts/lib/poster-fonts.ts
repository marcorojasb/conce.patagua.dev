// Letras de los afiches de la red (plano esquemático, por medio, rurales y
// sobre la ciudad) para el PNG y el PDF: van dentro de la página que imprime
// Chromium, así el afiche sale igual en cualquier máquina. Las mismas del
// sistema gráfico: Roboto Condensed 700 en los títulos (la de los títulos del
// visor y del logotipo), Inter en el texto y las cifras, y JetBrains Mono en
// las insignias.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const FONTS: ReadonlyArray<[family: string, weight: number, style: 'normal' | 'italic', file: string]> = [
  ['Roboto Condensed', 700, 'normal', '@fontsource/roboto-condensed/files/roboto-condensed-latin-700-normal.woff2'],
  ['Inter', 400, 'normal', 'inter-ui/web/Inter-Regular.woff2'],
  ['Inter', 400, 'italic', 'inter-ui/web/Inter-Italic.woff2'],
  ['Inter', 500, 'normal', 'inter-ui/web/Inter-Medium.woff2'],
  ['Inter', 500, 'italic', 'inter-ui/web/Inter-MediumItalic.woff2'],
  ['Inter', 600, 'normal', 'inter-ui/web/Inter-SemiBold.woff2'],
  ['Inter', 700, 'normal', 'inter-ui/web/Inter-Bold.woff2'],
  ['JetBrains Mono', 500, 'normal', '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2'],
];

/** Las `@font-face` con cada letra embebida, para el `<style>` de la página que imprime el afiche. */
export function posterFontFaces(): string {
  return FONTS.map(
    ([family, weight, style, file]) =>
      `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};font-display:block;` +
      `src:url(data:font/woff2;base64,${readFileSync(require.resolve(file)).toString('base64')}) format('woff2')}`,
  ).join('');
}
