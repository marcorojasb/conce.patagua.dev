# Modelo simple de cómo se mueven los autos en el Gran Concepción:
# red vial de OSM (autopistas a terciarias), población WorldPop 2025 (100 m),
# destinos = población + comercio, oficinas, colegios, salud e industria de OSM.
# Viajes por gravedad (restricción en el origen) y asignación todo o nada
# al camino más rápido. Devuelve flujo por arco dirigido.
#
# Rehace data/diagram-layout/arterias.json (no lo corre npm: las entradas son
# grandes y se bajan a mano a la carpeta WORK):
#   roads.json  Overpass: way[highway~"motorway|trunk|primary|secondary|tertiary"]
#               (y sus _link) en (-37.11,-73.24,-36.60,-72.86), con geometría.
#   pois.json   Overpass: shop, office, amenity=school|university|hospital|clinic,
#               landuse=industrial|commercial|retail en la misma caja (centros).
#   pop.npz     WorldPop 2025, Chile, 100 m, recortado a la caja: a (habitantes
#               por celda), res (grados), lat_top, lon_left.
#   routes.json node --experimental-strip-types scripts/diagram-layout/inputs.ts $WORK
# Después: python model.py 0.1 && python busflow.py
#          && python strokes.py 0.15 4 arterias.json --centro
#          y copiar $WORK/arterias.json a data/diagram-layout/.
import json, math, os, sys, collections
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra, connected_components
from scipy.spatial import cKDTree

D = os.environ.get('WORK', '/tmp/diagram-layout/')
LAT0 = -36.85
KX = 111.32 * math.cos(math.radians(LAT0)); KY = 110.57
def xy(lat, lon): return ((lon + 73.0) * KX, (lat - LAT0) * KY)

SPEED = {'motorway': 80, 'motorway_link': 45, 'trunk': 60, 'trunk_link': 40, 'primary': 40, 'primary_link': 30,
         'secondary': 35, 'secondary_link': 30, 'tertiary': 30, 'tertiary_link': 25}

ways = [e for e in json.load(open(D + 'roads.json'))['elements'] if e['type'] == 'way']
node_xy = {}; edges = []  # (u, v, length_km, minutes, way_index)
for wi, w in enumerate(ways):
    t = w.get('tags', {}); h = t.get('highway')
    if h not in SPEED: continue
    sp = SPEED[h]
    ms = t.get('maxspeed', '')
    if ms.isdigit(): sp = min(sp, int(ms)) if h not in ('motorway', 'trunk') else int(ms) * 0.9
    ow = t.get('oneway', 'no'); rb = t.get('junction') in ('roundabout', 'circular')
    one = ow in ('yes', '1', 'true') or rb or h in ('motorway', 'motorway_link')
    rev = ow == '-1'
    nodes = w['nodes']; geom = w['geometry']
    for i in range(1, len(nodes)):
        a, b = geom[i - 1], geom[i]
        pa, pb = xy(a['lat'], a['lon']), xy(b['lat'], b['lon'])
        node_xy[nodes[i - 1]] = pa; node_xy[nodes[i]] = pb
        L = math.hypot(pb[0] - pa[0], pb[1] - pa[1]); m = L / sp * 60
        if rev: edges.append((nodes[i], nodes[i - 1], L, m, wi))
        else:
            edges.append((nodes[i - 1], nodes[i], L, m, wi))
            if not one: edges.append((nodes[i], nodes[i - 1], L, m, wi))
ids = list(node_xy); idx = {n: i for i, n in enumerate(ids)}
N = len(ids); P = np.array([node_xy[n] for n in ids])
E = np.array([(idx[u], idx[v]) for u, v, *_ in edges]); Ecost = np.array([e[3] for e in edges]); Elen = np.array([e[2] for e in edges]); Eway = np.array([e[4] for e in edges])
# arcos duplicados: quedarse con el más barato
key = E[:, 0] * N + E[:, 1]
order = np.lexsort((Ecost, key)); keep = np.ones(len(order), bool); keep[1:] = key[order][1:] != key[order][:-1]
sel = order[keep]; E, Ecost, Elen, Eway = E[sel], Ecost[sel], Elen[sel], Eway[sel]
G = csr_matrix((Ecost, (E[:, 0], E[:, 1])), shape=(N, N))
nc, lab = connected_components(G, directed=True, connection='strong')
big = np.bincount(lab).argmax(); good = lab == big
print('nodos', N, 'arcos', len(E), 'en la componente grande', good.sum(), file=sys.stderr)

# Zonas de ~1 km con población; destinos
pop = np.load(D + 'pop.npz'); A = pop['a']; res = float(pop['res']); lat_top = float(pop['lat_top']); lon_left = float(pop['lon_left'])
B = 9  # 9 celdas de 100 m ≈ 0,9 km
h, w = A.shape; A = A[: h // B * B, : w // B * B]
Z = A.reshape(h // B, B, w // B, B).sum(axis=(1, 3))
zr, zc = np.nonzero(Z > 80)
zlat = lat_top - (zr + 0.5) * B * res; zlon = lon_left + (zc + 0.5) * B * res
zpop = Z[zr, zc]
# centroide ponderado dentro de la zona
zxy = np.array([xy(a, b) for a, b in zip(zlat, zlon)])
pois = json.load(open(D + 'pois.json'))['elements']
W = {'office': 4, 'school': 6, 'university': 40, 'college': 10, 'hospital': 40, 'clinic': 6, 'bank': 3, 'marketplace': 8,
     'courthouse': 6, 'townhall': 10, 'doctors': 2, 'kindergarten': 2, 'restaurant': 1, 'fast_food': 1, 'cafe': 1, 'pharmacy': 1}
attr_pts = []; attr_w = []
for e in pois:
    t = e.get('tags', {}); c = e.get('center') or ({'lat': e['lat'], 'lon': e['lon']} if 'lat' in e else None)
    if not c: continue
    if 'shop' in t: wgt = 1
    elif 'office' in t: wgt = W['office']
    elif t.get('landuse') in ('industrial', 'port'): wgt = 15
    elif t.get('landuse') in ('commercial', 'retail'): wgt = 10
    else: wgt = W.get(t.get('amenity'), 0)
    if t.get('shop') in ('mall', 'department_store'): wgt = 60
    if t.get('shop') == 'supermarket': wgt = 8
    if wgt: attr_pts.append(xy(c['lat'], c['lon'])); attr_w.append(wgt)
zt = cKDTree(zxy)
_, near = zt.query(np.array(attr_pts)); poi = np.bincount(near, weights=attr_w, minlength=len(zxy))
prod = zpop.astype(float)
attr = 0.5 * prod / prod.sum() + 0.5 * poi / poi.sum()
print('zonas', len(zxy), 'población', int(prod.sum()), file=sys.stderr)

# conectores: cada zona a los 3 nodos buenos más cercanos
gi = np.nonzero(good)[0]; gt = cKDTree(P[gi])
dd, nn = gt.query(zxy, k=3)
CONN_SPEED = 20.0
# Dijkstra desde nodos de acceso de cada zona: costo zona->nodo = conector
Zn = len(zxy)
access = [(gi[nn[z]], dd[z] / CONN_SPEED * 60) for z in range(Zn)]
# Para costos zona-zona y árbol: usar como fuente el nodo más cercano de cada zona (simple)
src = np.array([a[0][0] for a in access]); src_c = np.array([a[1][0] for a in access])
dist, pred = dijkstra(G, directed=True, indices=src, return_predecessors=True)
cost = dist[:, src] + src_c[:, None] + src_c[None, :]
np.fill_diagonal(cost, np.inf)
# gravedad con restricción en el origen; beta para un viaje medio de ~16 min
def trips(beta):
    f = np.exp(-beta * cost); f[~np.isfinite(cost)] = 0
    m = attr[None, :] * f; m /= m.sum(axis=1, keepdims=True)
    return prod[:, None] * m
for beta in (0.06, 0.08, 0.1, 0.12, 0.15):
    T = trips(beta); mc = (T * np.where(np.isfinite(cost), cost, 0)).sum() / T.sum()
    print('beta', beta, 'minutos medios', round(mc, 1), file=sys.stderr)
beta = float(sys.argv[1]) if len(sys.argv) > 1 else 0.1
T = trips(beta)
# asignación todo o nada por árbol
arc = {}  # (u,v) -> índice de arco
for k, (u, v) in enumerate(E): arc[(u, v)] = k
flow = np.zeros(len(E))
dest_node = src
for o in range(Zn):
    load = np.zeros(N)
    np.add.at(load, dest_node, T[o])
    load[src[o]] = 0
    d = dist[o]; pr = pred[o]
    reach = np.nonzero(np.isfinite(d) & (load >= 0))[0]
    orderd = reach[np.argsort(-d[reach])]
    for n in orderd:
        if load[n] == 0: continue
        p = pr[n]
        if p < 0: continue
        flow[arc[(p, n)]] += load[n]
        load[p] += load[n]
np.savez_compressed(D + 'flow.npz', E=E, flow=flow, Eway=Eway, Elen=Elen, P=P, zxy=zxy, prod=prod, attr=attr)
print('listo', file=sys.stderr)
