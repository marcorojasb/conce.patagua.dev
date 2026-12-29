# Escribe el trazado (octi.json) como src/data/network-diagram-skeleton.generated.ts.
import json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lens import Lens, C, CENTER, FOCI, KX, KY, LAT0, WORK as D, S0 as lens_s0, R1 as lens_r1  # noqa: E402

REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
oc = json.load(open(D + os.environ.get('OCTI', 'octi.json')))
OUT = os.environ.get('OUT', os.path.join(REPO, 'src/data/network-diagram-skeleton.generated.ts'))
lens = Lens(lens_s0, lens_r1, oc['R0'])
G = oc['G']; x0 = oc['x0']; y0 = oc['y0']


def dp(P, tol):
    P = np.asarray(P, float)
    if len(P) <= 2:
        return list(range(len(P)))
    keep = [0, len(P) - 1]; st = [(0, len(P) - 1)]
    while st:
        i0, i1 = st.pop(); v = P[i1] - P[i0]; L = math.hypot(*v)
        if i1 - i0 < 2:
            continue
        q = P[i0 + 1:i1] - P[i0]
        d = np.abs(v[0] * q[:, 1] - v[1] * q[:, 0]) / L if L > 1e-12 else np.hypot(*q.T)
        m = int(np.argmax(d))
        if d[m] > tol:
            k = i0 + 1 + m; keep.append(k); st += [(i0, k), (k, i1)]
    return sorted(keep)


def cell(p):
    return (int(round((p[0] - x0) / G)), int(round((p[1] - y0) / G)))


edges = oc['edges']; sel = oc['sel']
cells = {}
for e in edges:
    for p in e['path']:
        cells[cell(p)] = True
ci = [c[0] for c in cells]; cj = [c[1] for c in cells]
i0, i1, j0, j1 = min(ci), max(ci), min(cj), max(cj)


def g(p):
    i, j = cell(p)
    return [i - i0, j1 - j]   # fila 0 arriba


# Calles sueltas: un pedazo de calle que toca el resto solo por la vía del tren
# (o por nada) no lo puede recorrer una micro de punta a punta. Se deja fuera,
# salvo que tenga un lugar clave.
def _is_road(e):
    r = sel[e['line']]
    return not r.get('geo') and not r.get('rail')


_root = {}


def _find(x):
    while _root.setdefault(x, x) != x:
        _root[x] = _root[_root[x]]
        x = _root[x]
    return x


for e in edges:
    if _is_road(e):
        _root[_find(e['u'])] = _find(e['v'])
_groups = {}
for e in edges:
    if _is_road(e):
        _groups.setdefault(_find(e['u']), set()).update((e['u'], e['v']))
_main = max(_groups, key=lambda k: len(_groups[k])) if _groups else None
_place_keys = set(oc.get('places', {}).values())
_keep = {k for k, ns in _groups.items() if k == _main or ns & _place_keys}
_dropped = [e for e in edges if _is_road(e) and _find(e['u']) not in _keep]
if _dropped:
    print('calles sueltas fuera:', len(_dropped), sorted({sel[e['line']].get('street') or '' for e in _dropped}))
edges = [e for e in edges if not (_is_road(e) and _find(e['u']) not in _keep)]

nodes = {}
for e in edges:
    for key, p in ((e['u'], e['path'][0]), (e['v'], e['path'][-1])):
        nodes.setdefault(key, g(p))
nid = {k: n for n, k in enumerate(nodes)}
out_e = []
mx = oc['mx']
for e in edges:
    r = sel[e['line']]
    name = r.get('street') or (r.get('names') or [''])[0] or ''
    if r.get('geo'):
        kind = 'river' if name == 'rio' or r.get('names', [''])[0] == 'rio' else 'coast'
    else:
        kind = 'rail' if r.get('rail') else 'road'
    f = (r.get('flow') or 0) / mx
    level = 2 if f >= 0.45 else 1 if f >= 0.25 else 0
    path = [g(p) for p in e['path']]
    # sin puntos repetidos ni intermedios en línea recta
    clean = [path[0]]
    for p in path[1:]:
        if p != clean[-1]:
            clean.append(p)
    path = [clean[0]] + [p for a, p, b in zip(clean, clean[1:], clean[2:]) if (p[0] - a[0], p[1] - a[1]) != (b[0] - p[0], b[1] - p[1])] + [clean[-1]] if len(clean) > 2 else clean
    item = {'a': nid[e['u']], 'b': nid[e['v']], 'kind': kind, 'path': path}
    poly = np.array(e['poly'])
    item['line'] = [[round(float(poly[k][0]), 3), round(float(poly[k][1]), 3)] for k in dp(poly, 0.02 if kind in ('road', 'rail') else 0.1)]
    if kind in ('road', 'rail'):
        if kind == 'road':
            item['level'] = level
            if name and name != 'vía del Biotrén':
                item['name'] = name
            if r.get('hasrail'):
                item['rail'] = True
    out_e.append(item)
places = {k: nid[v] for k, v in oc.get('places', {}).items() if v in nid}
data = {'size': [i1 - i0 + 1, j1 - j0 + 1], 'nodes': list(nodes.values()), 'places': places, 'edges': out_e}
print('nudos', len(nodes), 'tramos', len(out_e), 'grilla', data['size'], 'tipos', {k: sum(1 for e in out_e if e['kind'] == k) for k in ('road', 'rail', 'river', 'coast')})


def js(v):
    return json.dumps(v, ensure_ascii=False, separators=(',', ':'))


_foci = (', foci: [' + ', '.join(f'{{ center: [{la}, {lo}], s: {fs}, r: {fr} }}' for la, lo, fs, fr in FOCI) + ']') if FOCI else ''
lines = [f"  lens: {{ s0: {lens_s0}, r1: {lens_r1}, r0: {oc['R0']}, center: [{CENTER[0]}, {CENTER[1]}]{_foci} }},", f"  size: {js(data['size'])},", f"  nodes: {js(data['nodes'])},", f"  places: {js(places)},", '  edges: [']
for e in out_e:
    lines.append('    ' + js(e).replace('"a":', 'a:').replace('"b":', 'b:').replace('"kind":', 'kind:').replace('"path":', 'path:').replace('"line":', 'line:').replace('"level":', 'level:').replace('"name":', 'name:').replace('"rail":', 'rail:') + ',')
lines.append('  ],')
# Toda la red de calles y vía debe quedar de una pieza: si un pedazo queda
# suelto (pasó con Palomares y el km 10 al cambiar la lupa), sus micros no
# tienen por dónde llegar.
_adj = {}
for e in out_e:
    if e['kind'] in ('road', 'rail'):
        _adj.setdefault(e['a'], set()).add(e['b']); _adj.setdefault(e['b'], set()).add(e['a'])
_seen = set(); _parts = []
for _n in _adj:
    if _n in _seen:
        continue
    _stack = [_n]; _part = set()
    while _stack:
        _x = _stack.pop()
        if _x not in _part:
            _part.add(_x); _stack.extend(_adj[_x] - _part)
    _seen |= _part; _parts.append(_part)
if len(_parts) > 1:
    _byid = {v: k for k, v in places.items()}
    _loose = sorted(_byid[n] for p in sorted(_parts, key=len)[:-1] for n in p if n in _byid)
    sys.exit(f'El esqueleto quedó en {len(_parts)} pedazos; sueltos: {_loose or "sin lugares"}')

HEADER = '''// AUTO-GENERATED by scripts/diagram-layout/layout.py. No editar a mano.
// Esqueleto del plano esquemático de la red: arterias, corredores de micros,
// vía del Biotrén, río y costa, en una grilla de 8 direcciones.
// Re-generate: `npm run diagram:layout`.

import type { DiagramSkeleton } from '@/lib/network-diagram-match';

export const DIAGRAM_SKELETON: DiagramSkeleton = {'''
open(OUT, 'w').write(HEADER + '\n' + '\n'.join(lines) + '\n};\n')
json.dump(data, open(D + 'network-diagram-skeleton.json', 'w'))
