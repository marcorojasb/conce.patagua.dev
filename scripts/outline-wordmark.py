"""Contornea las palabras del logotipo en Roboto Condensed, la letra de la insignia.

Escribe src/brand/wordmark.ts: «conce» (700, el código de la insignia),
«Gran» y «Concepción» (500, el nombre en dos renglones) y la dirección
«conce.patagua.dev» (500), a 100 unidades de cuerpo y con la línea base en
y = 0, para que los SVG de public/brand y las piezas no dependan de tener la
letra instalada. Roboto Condensed (Google, SIL Open Font License 1.1) sale de
@fontsource/roboto-condensed, la misma que usa el visor.

    pip install fonttools brotli uharfbuzz
    python3 scripts/outline-wordmark.py && npm run brand:build
"""

import io
import pathlib

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = ROOT / 'node_modules/@fontsource/roboto-condensed/files'
OUT = ROOT / 'src/brand/wordmark.ts'

# Palabra, peso y espaciado (en milésimas del cuerpo), como en la insignia del visor (route-badge.tsx).
PARTS = {
    'CONCE': ('conce', 700, -10),
    'GRAN': ('Gran', 500, 0),
    'CONCEPCION': ('Concepción', 500, 0),
    'DOMAIN': ('conce.patagua.dev', 500, 0),
}
BODY = 100


def fmt(n: float) -> str:
    r = round(n * 100) / 100
    return str(int(r)) if r == int(r) else f'{r:.2f}'.rstrip('0')


def load(weight: int) -> TTFont:
    return TTFont(FONTS / f'roboto-condensed-latin-{weight}-normal.woff2')


def outline(text: str, weight: int, tracking: int):
    font = load(weight)
    upem = font['head'].unitsPerEm
    glyphs = font.getGlyphSet()

    # HarfBuzz no lee WOFF2: se le pasa la misma letra como TTF.
    ttf = io.BytesIO()
    font.flavor = None
    font.save(ttf)
    face = hb.Face(hb.Blob(ttf.getvalue()))
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hb.Font(face), buf, {'kern': True, 'liga': False})

    scale = BODY / upem
    order = font.getGlyphOrder()
    svg = SVGPathPen(glyphs, ntos=fmt)
    bounds = BoundsPen(glyphs)
    x = 0.0
    n = len(buf.glyph_infos)
    for i, (info, pos) in enumerate(zip(buf.glyph_infos, buf.glyph_positions)):
        name = order[info.codepoint]
        assert name != '.notdef', f'falta una letra de «{text}»'
        t = (scale, 0, 0, -scale, (x + pos.x_offset) * scale, -pos.y_offset * scale)
        glyphs[name].draw(TransformPen(svg, t))
        glyphs[name].draw(TransformPen(bounds, t))
        x += pos.x_advance + (tracking * upem / 1000 if i < n - 1 else 0)
    x0, y0, x1, y1 = bounds.bounds
    return svg.getCommands(), x * scale, (y0, y1)


def metrics(weight: int):
    font = load(weight)
    k = BODY / font['head'].unitsPerEm
    return font['OS/2'].sxHeight * k, font['OS/2'].sCapHeight * k


def main():
    out = []
    for key, (text, weight, tracking) in PARTS.items():
        d, width, (y0, y1) = outline(text, weight, tracking)
        out.append(
            f'/** «{text}», Roboto Condensed {weight}. */\n'
            f'export const WORDMARK_{key} = {{\n'
            f'  width: {fmt(width)},\n'
            f'  /** Caja de la tinta: de y0 (arriba) a y1, con la línea base en 0. */\n'
            f'  ink: {{ y0: {fmt(y0)}, y1: {fmt(y1)} }},\n'
            f"  d: '{d}',\n"
            f'}};\n'
        )
    x_height, _ = metrics(700)
    _, cap_height = metrics(500)
    head = (
        '// Palabras del logotipo contorneadas en Roboto Condensed, la letra de la\n'
        '// insignia: «conce» en 700 (espaciado −0,01 em), «Gran» / «Concepción» y la\n'
        '// dirección en 500, a 100 unidades de cuerpo con la línea base en y = 0.\n'
        '// Roboto Condensed (Google, SIL Open Font License 1.1), contorneada con\n'
        '// fontTools y HarfBuzz por scripts/outline-wordmark.py: los SVG de\n'
        '// public/brand no dependen de que la letra esté instalada.\n\n'
        '/** Altura de x de la 700 («conce» no tiene astas: su tinta es su altura de x). */\n'
        f'export const WORDMARK_X_HEIGHT = {fmt(x_height)};\n'
        '/** Altura de mayúscula de la 500 (la «G» y la «C» del nombre). */\n'
        f'export const WORDMARK_CAP_HEIGHT = {fmt(cap_height)};\n\n'
    )
    OUT.write_text(head + '\n'.join(out))
    print(f'escrito {OUT.relative_to(ROOT)}')


main()
