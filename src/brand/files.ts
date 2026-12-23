// Archivos SVG de la marca y de los pictogramas que se publican en public/
// (rutas relativas a public/). Los escribe `npm run brand:build` y
// brand-files.test.ts comprueba que sigan al día con la geometría.

import { appIconSvg, faviconSvg, isotipoSvg, logotipoSvg } from './logo.ts';
import { PICTOGRAM_IDS, pictogramSvg } from './pictograms.ts';
import { BRAND_COLORS } from './isotipo.ts';

export function brandSvgFiles(): Record<string, string> {
  const files: Record<string, string> = {
    // Favicon: la placa sola, de borde a borde, para que se lea a 16 px.
    'icon.svg': faviconSvg(32),
    // Fuente de los PNG de iOS y de la PWA (los recorta el sistema).
    'apple-touch-icon.svg': appIconSvg({ size: 180, radius: 0 }),
    'brand/icono-app.svg': appIconSvg({ size: 512 }),
    'brand/isotipo-positivo.svg': isotipoSvg('positivo'),
    'brand/isotipo-negativo.svg': isotipoSvg('negativo'),
    'brand/isotipo-color.svg': isotipoSvg('color'),
    'brand/isotipo-color-negativo.svg': isotipoSvg('color', 48, true),
    // A color; «positivo» y «negativo» dicen el fondo (claro u oscuro). El completo lleva la dirección; el corto es la insignia sola.
    'brand/logotipo-positivo.svg': logotipoSvg({ tone: 'color', domain: true }),
    'brand/logotipo-negativo.svg': logotipoSvg({ tone: 'color', dark: true, domain: true }),
    'brand/logotipo-corto-positivo.svg': logotipoSvg({ tone: 'color', domain: false }),
    'brand/logotipo-corto-negativo.svg': logotipoSvg({ tone: 'color', dark: true, domain: false }),
    // Para imprimir con una sola tinta (timbres, fotocopias, grabados).
    'brand/logotipo-una-tinta.svg': logotipoSvg({ tone: 'positivo', domain: true }),
  };
  for (const id of PICTOGRAM_IDS) files[`brand/pictogramas/${id}.svg`] = pictogramSvg(id, BRAND_COLORS.tinta);
  for (const name of Object.keys(files)) files[name] += '\n';
  return files;
}

/** PNG que se rasterizan desde un SVG de arriba (o desde la tarjeta para redes), con su lado en px. */
export const BRAND_PNGS: ReadonlyArray<{ file: string; from: string; width: number; height: number }> = [
  { file: 'apple-touch-icon.png', from: 'apple-touch-icon.svg', width: 180, height: 180 },
  { file: 'pwa-icon-192.png', from: 'apple-touch-icon.svg', width: 192, height: 192 },
  { file: 'pwa-icon-512.png', from: 'apple-touch-icon.svg', width: 512, height: 512 },
  { file: 'brand/tarjeta-redes.png', from: 'og', width: 1200, height: 630 },
];
