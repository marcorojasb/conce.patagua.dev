"""Contornea la palabra del logotipo («conce» y «.patagua.dev») en Archivo.

Escribe src/brand/wordmark.ts: los trazos a 100 unidades de cuerpo, con la
línea base en y = 0, para que los SVG de public/brand y las piezas no dependan
de tener la letra instalada. Archivo es de Omnibus-Type (SIL Open Font
License 1.1) y sale de @fontsource-variable/archivo.

    pip install fonttools brotli uharfbuzz
    python3 scripts/outline-wordmark.py && npm run brand:build
"""

import io
import pathlib

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT = ROOT / 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2'
OUT = ROOT / 'src/brand/wordmark.ts'

# Palabra, peso y espaciado (en milésimas del cuerpo).
PARTS = {
    'CONCE': ('conce', 700, -15),
    'DOMAIN': ('.patagua.dev', 500, -5),
}
BODY = 100


def fmt(n: float) -> str:
    r = round(n * 100) / 100
    return str(int(r)) if r == int(r) else f'{r:.2f}'.rstrip('0')


def outline(text: str, weight: int, tracking: int):
    font = TTFont(FONT)
    upem = font['head'].unitsPerEm
    static = instantiateVariableFont(font, {'wght': weight}, inplace=False)
    glyphs = static.getGlyphSet()

    # HarfBuzz no lee WOFF2: se le pasa la misma letra como TTF.
    ttf = io.BytesIO()
    font.flavor = None
    font.save(ttf)
    face = hb.Face(hb.Blob(ttf.getvalue()))
    hbfont = hb.Font(face)
    hbfont.set_variations({'wght': weight})
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hbfont, buf, {'kern': True, 'liga': False})

    scale = BODY / upem
    order = static.getGlyphOrder()
    svg = SVGPathPen(glyphs, ntos=fmt)
    bounds = BoundsPen(glyphs)
    x = 0.0
    n = len(buf.glyph_infos)
    for i, (info, pos) in enumerate(zip(buf.glyph_infos, buf.glyph_positions)):
        name = order[info.codepoint]
        t = (scale, 0, 0, -scale, (x + pos.x_offset) * scale, -pos.y_offset * scale)
        glyphs[name].draw(TransformPen(svg, t))
        glyphs[name].draw(TransformPen(bounds, t))
        x += pos.x_advance + (tracking * upem / 1000 if i < n - 1 else 0)
    x0, y0, x1, y1 = bounds.bounds
    return svg.getCommands(), x * scale, (y0, y1), static['OS/2'].sxHeight * scale


def main():
    out = []
    xh = None
    for key, (text, weight, tracking) in PARTS.items():
        d, width, (y0, y1), x_height = outline(text, weight, tracking)
        xh = xh or x_height
        out.append(
            f'export const WORDMARK_{key} = {{\n'
            f'  width: {fmt(width)},\n'
            f'  /** Caja de la tinta: de y0 (arriba) a y1, con la línea base en 0. */\n'
            f'  ink: {{ y0: {fmt(y0)}, y1: {fmt(y1)} }},\n'
            f"  d: '{d}',\n"
            f'}};\n'
        )
    head = (
        '// Logotipo contorneado: «conce» en Archivo 700 (espaciado −0,015 em) y\n'
        '// «.patagua.dev» en Archivo 500 (−0,005 em), a 100 unidades de cuerpo con la\n'
        '// línea base en y = 0. Archivo (Omnibus-Type, SIL Open Font License 1.1),\n'
        '// contorneada con fontTools y HarfBuzz por scripts/outline-wordmark.py: los\n'
        '// SVG de public/brand no dependen de que la letra esté instalada.\n\n'
        f'export const WORDMARK_X_HEIGHT = {fmt(xh)};\n\n'
    )
    OUT.write_text(head + '\n'.join(out))
    print(f'escrito {OUT.relative_to(ROOT)}')


main()
