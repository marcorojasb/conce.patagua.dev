# Esqueleto general a la escala del dibujo: los ejes se engruesan con la lupa
# ya aplicada, se unen y se adelgazan a una línea. Dos calles que en el dibujo
# quedarían a menos de 2·BUF se vuelven una (Ruta 160 y el camino viejo junto a
# ella, calzadas dobles, enlaces); en el centro, agrandado por la lupa, quedan
# separadas. Cada tramo toma el nombre y el flujo del eje más cercano.
import json, math, os, sys, collections
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
from skimage.morphology import skeletonize

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lens import Lens, WORK as D, S0, R1, R0  # noqa: E402

LAT0 = -36.85; KX = 111.32 * math.cos(math.radians(LAT0)); KY = 110.57


def kxy(lat, lon):
    return np.array([(lon + 73.0) * KX, (lat - LAT0) * KY])


st = json.load(open(D + os.environ.get('STROKES', 'strokes.json'))); mx = st['mx']; strokes = st['strokes']
tot = sum(r['veh_km'] for r in strokes)
SHARE = float(os.environ.get('SHARE', '0.004')); BUSMIN = float(os.environ.get('BUSMIN', '4'))
BUF = float(os.environ.get('BUF', '0.2')); H = 0.04
OUT = os.environ.get('OUT', 'skeleton.json')
sel = [r for r in strokes if (r['km'] >= 1.0 and r['veh_km'] / tot >= SHARE) or (r['km'] >= float(os.environ.get('MINKM', '0.3')) and max(r.get('segbus', [0]) or [0]) >= BUSMIN)]
lens = Lens(S0, R1, R0)


def name(r):
    return r['names'][0] if r['names'] else ''


if os.environ.get('RAIL', '1') == '1':
    # la vía del Biotrén entra al mismo esqueleto: junto a una calle se vuelve
    # el mismo trazo; donde va sola (puente ferroviario) queda como tramo propio
    rail = json.load(open(D + 'rail.json'))
    for nm, tr in rail.items():
        pts = [kxy(la, lo).tolist() for la, lo in tr]
        sel.append({'names': ['vía del Biotrén'], 'pts': pts, 'segflow': [0.0] * (len(pts) - 1), 'segname': ['vía del Biotrén'] * (len(pts) - 1), 'flow': 0, 'km': 0, 'veh_km': 0, 'rail': True})
if os.environ.get('ROUTES', '1') == '1':
    # cada recorrido entra con su propio trazado (calles de barrio que no son
    # arterias); el damero del centro queda como área, sin calles adentro
    CENK = np.array([kxy(a_, b_) for a_, b_ in ((-36.82702, -73.06071), (-36.83404, -73.05616), (-36.82723, -73.0398), (-36.82041, -73.04411))])
    def in_cen(p):
        sg = None
        for i in range(4):
            a_, b_ = CENK[i], CENK[(i + 1) % 4]; c = (b_[0] - a_[0]) * (p[1] - a_[1]) - (b_[1] - a_[1]) * (p[0] - a_[0])
            if sg is None:
                sg = c > 0
            elif (c > 0) != sg:
                return False
        return True
    nroute = 0
    for rt in json.load(open(D + 'routes.json')):
        for d in rt['dirs']:
            run = []
            for pt in d['path'] + [None]:
                p = kxy(pt[0], pt[1]) if pt is not None else None
                if p is None or in_cen(p):
                    if len(run) >= 2:
                        sel.append({'names': [''], 'pts': [q.tolist() for q in run], 'segflow': [0.0] * (len(run) - 1), 'segname': [''] * (len(run) - 1), 'flow': 0, 'km': 0, 'veh_km': 0, 'busroute': True})
                        nroute += 1
                    run = []
                else:
                    run.append(p)
    print('trazados de recorridos sumados', nroute)
lines = []
for si, r in enumerate(sel):
    lines.append(np.array([lens(np.array(p)) for p in r['pts']]))
DREACH = float(os.environ.get('DREACH', '0.8'))
if DREACH > 0:
    # Un recorrido entra al esqueleto solo donde se aleja de las arterias y
    # corredores (salidas de más de DREACH, en unidades del dibujo): ramas a
    # sus puntas o a barrios lejos de todo corredor. Las vueltas cortas por
    # calles de barrio junto a un corredor se dibujan sobre el corredor.
    core = [i for i, r in enumerate(sel) if not r.get('busroute')]
    cp = np.vstack([lines[i] for i in core])
    cx0, cy0 = cp.min(0) - 3; cx1, cy1 = cp.max(0) + 3
    CH = 0.05
    cimg = Image.new('L', (int((cx1 - cx0) / CH) + 1, int((cy1 - cy0) / CH) + 1), 0); cdr = ImageDraw.Draw(cimg)
    for i in core:
        q = [((p[0] - cx0) / CH, (cy1 - p[1]) / CH) for p in lines[i]]
        cdr.line(q, fill=255, width=max(1, int(round(2 * BUF / CH))), joint='curve')
    cmask = np.array(cimg) > 0
    cdist = ndimage.distance_transform_edt(~cmask) * CH

    def dcore(p):
        i = int(round((cy1 - p[1]) / CH)); j = int(round((p[0] - cx0) / CH))
        if 0 <= i < cdist.shape[0] and 0 <= j < cdist.shape[1]:
            return cdist[i, j]
        return 99.0

    nsel = []; nlines = []; kept = 0; dropped = 0
    for r, l in zip(sel, lines):
        if not r.get('busroute'):
            nsel.append(r); nlines.append(l); continue
        # densificar para medir bien
        pts = [l[0]]
        for a, b in zip(l, l[1:]):
            n = max(1, int(np.hypot(*(b - a)) / 0.05))
            for t in np.linspace(0, 1, n + 1)[1:]:
                pts.append(a + (b - a) * t)
        pts = np.array(pts); dd = np.array([dcore(p) for p in pts])
        out = dd > 1e-9
        i = 0
        while i < len(pts):
            if not out[i]:
                i += 1; continue
            j = i
            while j < len(pts) and out[j]:
                j += 1
            if dd[i:j].max() >= DREACH:
                a = max(0, i - 1); b = min(len(pts), j + 1)
                piece = pts[a:b]
                nsel.append({**r, 'pts': None}); nlines.append(piece); kept += 1
            else:
                dropped += 1
            i = j
    sel = nsel; lines = nlines
    print('salidas de recorridos al esqueleto', kept, 'quitadas (vueltas junto a un corredor)', dropped)
# agua como en schem2
geo = json.load(open(D + 'geo.json')); GB = (-37.11, -73.24, -36.6, -72.86)


def inb(la, lo):
    return GB[0] < la < GB[2] and GB[1] < lo < GB[3]


geolines = []
riv = [p for r in geo['rivers'] if r['name'] == 'Río Biobío' for p in r['line']]
riv = [p for p in riv if inb(*p)]
if riv:
    geolines.append(('rio', riv))
cur = []; runs = []
for p in geo['sea'][0]:
    if inb(*p):
        cur.append(p)
    else:
        if len(cur) > 3:
            runs.append(cur)
        cur = []
if len(cur) > 3:
    runs.append(cur)
for k, run in enumerate(runs):
    geolines.append((f'costa{k}', run))
gk = 0
geoP = {nm: np.array([lens(kxy(la, lo)) for la, lo in line]) for nm, line in geolines}


def dp2(P, i0, i1, tol):
    if i1 - i0 < 2:
        return [i0, i1]
    v = P[i1] - P[i0]; L = np.hypot(*v); q = P[i0 + 1:i1] - P[i0]
    d = np.abs(v[0] * q[:, 1] - v[1] * q[:, 0]) / L if L > 1e-9 else np.hypot(*q.T)
    m = int(np.argmax(d))
    if d[m] <= tol:
        return [i0, i1]
    return dp2(P, i0, i0 + 1 + m, tol)[:-1] + dp2(P, i0 + 1 + m, i1, tol)


simp = {nm: P[dp2(P, 0, len(P) - 1, 0.15 if nm == 'rio' else 0.3)] for nm, P in geoP.items()}

allp = np.vstack(lines)
x0, y0 = allp.min(0) - 1; x1, y1 = allp.max(0) + 1
NX = int((x1 - x0) / H) + 1; NY = int((y1 - y0) / H) + 1


def px(p):
    return ((p[0] - x0) / H, (y1 - p[1]) / H)


img = Image.new('L', (NX, NY), 0); dr = ImageDraw.Draw(img); wpx = 2 * BUF / H
for l in lines:
    q = [px(p) for p in l]
    dr.line(q, fill=255, width=int(round(wpx)), joint='curve')
    for a in (q[0], q[-1]):
        rr = wpx / 2; dr.ellipse([a[0] - rr, a[1] - rr, a[0] + rr, a[1] + rr], fill=255)
mask = np.array(img) > 0
# agujeros chicos (triángulos de enlaces, rotondas) se rellenan
holes = ndimage.binary_fill_holes(mask) & ~mask
lab, n = ndimage.label(holes)
if n:
    sizes = ndimage.sum(holes, lab, range(1, n + 1))
    small = np.isin(lab, 1 + np.nonzero(sizes * H * H < float(os.environ.get('HOLE', '0.05')))[0])
    mask |= small
# El río no se cruza sino donde lo cruza una calle o la vía de verdad (un
# puente): las calles de las dos riberas que en el dibujo quedan a menos de
# 2·BUF no se unen por encima del agua (la Ruta de la Madera frente a Hualqui).
if 'rio' in simp and os.environ.get('RIVERCUT', '1') == '1':
    R = simp['rio']
    bar = Image.new('L', (NX, NY), 0); bd = ImageDraw.Draw(bar)
    bd.line([px(p) for p in R], fill=255, width=3)
    gap = Image.new('L', (NX, NY), 0); gd = ImageDraw.Draw(gap); rr = 1.5 * BUF / H
    ncross = 0
    for l in lines:
        for p1, p2 in zip(l, l[1:]):
            for q1, q2 in zip(R, R[1:]):
                d1 = p2 - p1; d2 = q2 - q1; den = d1[0] * d2[1] - d1[1] * d2[0]
                if abs(den) < 1e-12:
                    continue
                w = q1 - p1
                t = (w[0] * d2[1] - w[1] * d2[0]) / den; u = (w[0] * d1[1] - w[1] * d1[0]) / den
                if 0 <= t <= 1 and 0 <= u <= 1:
                    c = px(p1 + d1 * t); gd.ellipse([c[0] - rr, c[1] - rr, c[0] + rr, c[1] + rr], fill=255); ncross += 1
    cut = (np.array(bar) > 0) & ~(np.array(gap) > 0)
    print('cruces reales del río', ncross, 'píxeles cortados', int((mask & cut).sum()))
    mask &= ~cut
sk = skeletonize(mask)
# grafo de píxeles
ys, xs = np.nonzero(sk); idx = {(y, x): k for k, (y, x) in enumerate(zip(ys, xs))}
nb = collections.defaultdict(list)
for (y, x), k in idx.items():
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if (dy or dx) and (y + dy, x + dx) in idx:
                nb[k].append(idx[(y + dy, x + dx)])
# quitar diagonales redundantes (esquinas en L) para que el grado sea limpio
for k in list(nb):
    y, x = ys[k], xs[k]
    keep = []
    for j in nb[k]:
        dy, dx = ys[j] - y, xs[j] - x
        if dy and dx and ((y + dy, x) in idx or (y, x + dx) in idx):
            continue
        keep.append(j)
    nb[k] = keep
deg = {k: len(v) for k, v in nb.items()}


def trace():
    seen = set(); chains = []
    nodes = [k for k in nb if deg[k] != 2]
    for s in nodes:
        for j in nb[s]:
            if (s, j) in seen:
                continue
            seq = [s, j]; seen.add((s, j)); seen.add((j, s)); prev, cur = s, j
            while deg.get(cur, 0) == 2:
                nx = [t for t in nb[cur] if t != prev][0]
                seen.add((cur, nx)); seen.add((nx, cur)); seq.append(nx); prev, cur = cur, nx
            chains.append(seq)
    return chains


def topt(k):
    return np.array([x0 + xs[k] * H, y1 - ys[k] * H])


chains = trace()
# podar puntas cortas que deja el adelgazado (una vez, y repetir)
for it in range(3):
    dcount = collections.Counter()
    for c in chains:
        dcount[c[0]] += 1; dcount[c[-1]] += 1
    keep = []
    for c in chains:
        L = len(c) * H
        if (dcount[c[0]] == 1 or dcount[c[-1]] == 1) and not (dcount[c[0]] == 1 and dcount[c[-1]] == 1) and L < 2.5 * BUF:
            continue
        keep.append(c)
    chains = keep
    # unir cadenas que ahora pasan por nudos de grado 2
    dcount = collections.Counter()
    for c in chains:
        dcount[c[0]] += 1; dcount[c[-1]] += 1
    changed = True
    while changed:
        changed = False
        for n, c in list(dcount.items()):
            if c != 2:
                continue
            two = [ch for ch in chains if ch[0] == n or ch[-1] == n]
            if len(two) != 2 or two[0] is two[1]:
                continue
            a, b = two
            a2 = a if a[-1] == n else a[::-1]; b2 = b if b[0] == n else b[::-1]
            chains.remove(a); chains.remove(b); chains.append(a2 + b2[1:]); del dcount[n]; changed = True
            break
# nombre y flujo del eje más cercano, por muestras
samp = []; sid = []; sflow = []; sname = []
for si, (l, r) in enumerate(zip(lines, sel)):
    segf = r['segflow']; segn = r.get('segname') or []
    for i, (a, b) in enumerate(zip(l, l[1:])):
        n = max(1, int(np.hypot(*(b - a)) / 0.05))
        for t in np.linspace(0, 1, n, endpoint=False):
            samp.append(a + (b - a) * t); sid.append(si); sflow.append(segf[i] if i < len(segf) else r['flow'])
            sname.append(segn[i] if i < len(segn) else name(r))
samp = np.array(samp); sid = np.array(sid); sflow = np.array(sflow); tree = cKDTree(samp)
israil_s = np.array([bool(sel[j].get('rail')) for j in sid])
rail_tree = cKDTree(samp[israil_s]) if israil_s.any() else None
out_nodes = {}; out_lines = []; out_sel = []


def nid(k):
    key = f's{k}'
    out_nodes[key] = topt(k).tolist(); return key


for c in chains:
    pts = np.array([topt(k) for k in c])
    dd, ii = tree.query(pts, k=min(40, len(samp)))
    # eje: el de más flujo entre los cercanos (a menos de BUF·1,5)
    own = []
    for row_d, row_i in zip(dd, ii):
        ok = [j for d_, j in zip(row_d, row_i) if d_ < BUF * 1.6]
        own.append(max(ok, key=lambda j: sflow[j]) if ok else row_i[0])
    own = np.array(own)
    # partir donde cambia el eje dominante (tramos de al menos 6 píxeles)
    labs = sid[own]
    cuts = [0]
    for i in range(1, len(c)):
        if labs[i] != labs[cuts[-1]] and i - cuts[-1] >= 6 and np.all(labs[i:i + 6] == labs[i]):
            cuts.append(i)
    cuts.append(len(c) - 1)
    for a, b in zip(cuts, cuts[1:]):
        if b <= a:
            continue
        part = c[a:b + 1]; lab = collections.Counter(labs[a:b + 1]).most_common(1)[0][0]
        fl = float(np.median(sflow[own[a:b + 1]]))
        # simplificar
        P = np.array([topt(k) for k in part])

        def dp(i0, i1):
            if i1 - i0 < 2:
                return [i0, i1]
            v = P[i1] - P[i0]; L = np.hypot(*v)
            q = P[i0 + 1:i1] - P[i0]
            d = np.abs(v[0] * q[:, 1] - v[1] * q[:, 0]) / L if L > 1e-9 else np.hypot(*q.T)
            m = int(np.argmax(d))
            if d[m] <= 0.08:
                return [i0, i1]
            return dp(i0, i0 + 1 + m)[:-1] + dp(i0 + 1 + m, i1)
        keep = dp(0, len(part) - 1)
        out_lines.append([nid(part[i]) for i in keep])
        r = sel[lab]
        street = collections.Counter(sname[j] for j in own[a:b + 1] if sid[j] == lab).most_common(1)
        hasrail = bool(rail_tree is not None and (rail_tree.query(P)[0] < BUF * 1.2).mean() >= 0.5)
        out_sel.append({'names': r['names'], 'street': street[0][0] if street else name(r), 'flow': fl, 'km': len(part) * H, 'stroke': int(lab), 'segbus': r.get('segbus'), 'geo': False, 'rail': bool(r.get('rail')), 'hasrail': hasrail})
print('tramos del esqueleto', len(out_lines))
ids_of = {}
for nm, P in simp.items():
    ids = []
    for p in P:
        key = f'g{gk}'; gk += 1; out_nodes[key] = p.tolist(); ids.append(key)
    ids_of[nm] = ids
# el río termina en la costa, en un punto que es de los dos
if 'rio' in simp:
    R = simp['rio']; done = False
    for i in range(len(R) - 1):
        a, b = R[i], R[i + 1]
        for nm in [n for n in simp if n.startswith('costa')]:
            Cp = simp[nm]
            for j in range(len(Cp) - 1):
                c, d = Cp[j], Cp[j + 1]
                d1 = b - a; d2 = d - c; den = d1[0] * d2[1] - d1[1] * d2[0]
                if abs(den) < 1e-12:
                    continue
                w = c - a; t = (w[0] * d2[1] - w[1] * d2[0]) / den; u = (w[0] * d1[1] - w[1] * d1[0]) / den
                if 0 <= t <= 1 and 0 <= u <= 1:
                    key = f'g{gk}'; gk += 1; out_nodes[key] = (a + d1 * t).tolist()
                    ids_of['rio'] = ids_of['rio'][:i + 1] + [key]
                    ids_of[nm] = ids_of[nm][:j + 1] + [key] + ids_of[nm][j + 1:]
                    done = True; break
            if done:
                break
        if done:
            break
    print('río unido a la costa' if done else 'el río no toca la costa')
for nm, ids in ids_of.items():
    out_lines.append(ids); out_sel.append({'names': [nm], 'flow': 0, 'km': 0, 'geo': True})
nodes = list(out_nodes)
json.dump({'nodes': nodes, 'P0': [out_nodes[n] for n in nodes], 'X': [out_nodes[n] for n in nodes], 'lines': out_lines, 'sel': out_sel, 'mx': mx, 'R0': R0}, open(D + OUT, 'w'))
