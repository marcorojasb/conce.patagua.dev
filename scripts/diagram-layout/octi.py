# Esquema octilineal por caminos en una grilla (método de Bast, Brosi y Storandt,
# «Metro maps on octilinear grid graphs», 2020), escrito aquí desde cero:
# cada tramo se traza como el camino más barato en una grilla de 8 direcciones,
# sin pasar dos veces por un mismo punto ni cruzar otro tramo, y en cada
# cruce los tramos salen en el mismo orden de giro que en la ciudad.
# El río y la costa entran como tramos más, así que nada cambia de orilla.
import json, math, os, sys, collections, heapq
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lens import Lens, WORK as D, S0 as LENS_S0, R1 as LENS_R1  # noqa: E402
sc = json.load(open(D + os.environ.get('SCHEM', 'skeleton.json')))
G = float(os.environ.get('GRID', '0.43'))
TOLC = float(os.environ.get('TOLC', '0.5'))
RAD = int(os.environ.get('RAD', '3'))
OUT = os.environ.get('OUT', 'octi.json')
C_BEND = [0.0, 1.0, 2.0, 5.0]          # recto, 45°, 90°, 135°
W_DISP = float(os.environ.get('W_DISP', '1.0'))
W_DIR = float(os.environ.get('W_DIR', '0.6'))
BIG = 1000.0

P = [np.array(p, float) for p in sc['P0']]
names = list(sc['nodes'])
# ---------- grafo de entrada ----------
edges = []  # (a, b, line)
for li, (l, r) in enumerate(zip(sc['lines'], sc['sel'])):
    for a, b in zip(l, l[1:]):
        if a != b:
            edges.append([names.index(a), names.index(b), li])
isgeo = [bool(r.get('geo')) for r in sc['sel']]


def inter(p1, p2, q1, q2):
    d1 = p2 - p1; d2 = q2 - q1
    den = d1[0] * d2[1] - d1[1] * d2[0]
    if abs(den) < 1e-12:
        return None
    w = q1 - p1
    t = (w[0] * d2[1] - w[1] * d2[0]) / den
    u = (w[0] * d1[1] - w[1] * d1[0]) / den
    if 1e-6 < t < 1 - 1e-6 and 1e-6 < u < 1 - 1e-6:
        return t, u
    return None


STUB = float(os.environ.get('STUB', '0.4'))
for it in range(3):
    adj0 = collections.defaultdict(list)
    for k, (a, b, li) in enumerate(edges):
        if not isgeo[li]:
            adj0[a].append(k); adj0[b].append(k)
    israil = [bool(r.get('rail') or r.get('hasrail')) for r in sc['sel']]
    drop = set()
    for n in list(adj0):
        if len(adj0[n]) != 1:
            continue
        # recorrer la punta hasta un nudo de grado distinto de 2
        seq = [n]; k = adj0[n][0]; L = 0; cur = n; ks = []
        while True:
            a, b, li = edges[k]; nx = b if a == cur else a
            L += float(np.hypot(*(P[nx] - P[cur]))); ks.append(k); cur = nx
            if len(adj0[cur]) != 2:
                break
            k = [x for x in adj0[cur] if x != k][0]
        if L < STUB and len(adj0[cur]) >= 3 and not any(israil[edges[x][2]] for x in ks):
            drop.update(ks)
    # componentes sueltas y cortas
    seen_c = set()
    for n0 in list(adj0):
        if n0 in seen_c:
            continue
        comp = {n0}; st = [n0]; ks = set()
        while st:
            x = st.pop()
            for k in adj0[x]:
                ks.add(k); a, b, li = edges[k]; y = b if a == x else a
                if y not in comp:
                    comp.add(y); st.append(y)
        seen_c |= comp
        L = sum(float(np.hypot(*(P[edges[k][0]] - P[edges[k][1]]))) for k in ks)
        if L < 3 * STUB:
            drop.update(ks)
    if not drop:
        break
    edges = [e for k, e in enumerate(edges) if k not in drop]
    print('puntas cortas quitadas', len(drop))
# cortar en cada cruce: un puente es un punto del río y de la calle a la vez
changed = True
while changed:
    changed = False
    for i in range(len(edges)):
        a, b, li = edges[i]
        for j in range(i + 1, len(edges)):
            c, d, lj = edges[j]
            if len({a, b, c, d}) < 4:
                continue
            r = inter(P[a], P[b], P[c], P[d])
            if r is None:
                continue
            t, u = r
            P.append(P[a] + (P[b] - P[a]) * t); names.append(f'x{len(P)}'); n = len(P) - 1
            edges[i] = [a, n, li]; edges.append([n, b, li])
            edges[j] = [c, n, lj]; edges.append([n, d, lj])
            changed = True
            break
        if changed:
            break
print('cruces convertidos en nudos', sum(1 for n in names if str(n).startswith('x')))

# lugares clave: cada uno es un nudo del esquema, en el punto del esqueleto
# más cercano (así una micro que termina ahí termina en un nudo)
place_node = {}
if os.environ.get('PLACES', 'places.json'):
    _lp = Lens(LENS_S0, LENS_R1, sc['R0'])
    for pl in json.load(open(D + os.environ.get('PLACES', 'places.json'))):
        if pl['id'] == 'centro':
            continue
        q = _lp.ll(*pl['at']); best = None
        for k, (a, b, li) in enumerate(edges):
            if isgeo[li]:
                continue
            pa, pb = P[a], P[b]; v = pb - pa; L2 = float(v @ v)
            t = min(1.0, max(0.0, float((q - pa) @ v) / L2)) if L2 > 0 else 0.0
            c = pa + v * t; d = float(np.hypot(*(q - c)))
            if best is None or d < best[0]:
                best = (d, k, t, c)
        d, k, t, c = best
        a, b, li = edges[k]
        if t < 0.05:
            n = a
        elif t > 0.95:
            n = b
        else:
            P.append(np.array(c, float)); names.append(f"p{pl['id']}"); n = len(P) - 1
            edges[k] = [a, n, li]; edges.append([n, b, li])
        if n in place_node.values():
            print('  dos lugares en el mismo punto:', pl['id'])
        place_node[pl['id']] = n
    print('lugares puestos', len(place_node))
place_set = set(place_node.values())

# cadenas: los nudos de grado 2 con el mismo eje a ambos lados se simplifican
adj = collections.defaultdict(list)
for k, (a, b, li) in enumerate(edges):
    adj[a].append(k); adj[b].append(k)


def other(k, n):
    a, b, _ = edges[k]
    return b if a == n else a


def keepnode(n):
    if len(adj[n]) != 2 or n in place_set:
        return True
    return edges[adj[n][0]][2] != edges[adj[n][1]][2]


seen = set(); chains = []
for n in list(adj):
    if not keepnode(n):
        continue
    for k in adj[n]:
        if k in seen:
            continue
        seq = [n]; cur = n; kk = k
        while True:
            seen.add(kk); nx = other(kk, cur); seq.append(nx)
            if keepnode(nx):
                break
            kk = adj[nx][0] if adj[nx][1] == kk else adj[nx][1]; cur = nx
        chains.append((seq, edges[k][2]))
# anillos sin nudos (no debería haber)


def dp(seq, tol):
    if len(seq) <= 2:
        return seq
    a, b = P[seq[0]], P[seq[-1]]; v = b - a; L = np.hypot(*v)
    best, bi = -1, -1
    for i in range(1, len(seq) - 1):
        q = P[seq[i]] - a
        dd = abs(v[0] * q[1] - v[1] * q[0]) / L if L > 1e-9 else np.hypot(*q)
        if dd > best:
            best, bi = dd, i
    if best <= tol:
        return [seq[0], seq[-1]]
    return dp(seq[:bi + 1], tol)[:-1] + dp(seq[bi:], tol)



# ---------- generalizar: nudos muy juntos se vuelven uno ----------
# En la grilla, dos cruces a menos de MERGE quedan a uno o dos puntos y el
# trazado se llena de quiebres: se juntan antes, como hace un plano a mano.
# Un grupo no junta dos puntos del agua (dos puentes) ni pasa de 8 tramos.
MERGE = float(os.environ.get('MERGE', '0.5'))


def clen(seq):
    return sum(float(np.hypot(*(P[a] - P[b]))) for a, b in zip(seq, seq[1:]))


if MERGE > 0:
    par = {}

    def find(x):
        while par.get(x, x) != x:
            par[x] = par.get(par[x], par[x]); x = par[x]
        return x

    ends_geo = set()
    for seq, li in chains:
        if isgeo[li]:
            ends_geo.update((seq[0], seq[-1]))
    members = collections.defaultdict(set)
    for seq, li in chains:
        for n in (seq[0], seq[-1]):
            members[n].add(n)

    def group_degree(ga, gb):
        g = members[ga] | members[gb]
        return sum((seq[0] in g) + (seq[-1] in g) for seq, li in chains if not ((seq[0] in g) and (seq[-1] in g) and clen(seq) < MERGE))

    def try_union(a, b):
        ra, rb = find(a), find(b)
        if ra == rb:
            return False
        g = members[ra] | members[rb]
        if g & ends_geo or len(g & place_set) > 1:
            return False
        if group_degree(ra, rb) > 8:
            return False
        par[rb] = ra; members[ra] = g
        return True

    for seq, li in sorted(chains, key=lambda c: clen(c[0])):
        if isgeo[li] or seq[0] == seq[-1]:
            continue
        if clen(seq) >= MERGE:
            break
        try_union(seq[0], seq[-1])
    # punto de cada grupo: el del agua si tiene uno (el puente queda en el río);
    # si no, el promedio pesado por el flujo de lo que llega
    groups = collections.defaultdict(list)
    for n in list(members):
        groups[find(n)].append(n)
    rep = {}
    flow_li = [r.get('flow', 0) or 0 for r in sc['sel']]
    for r, g in groups.items():
        if len(g) == 1:
            rep[g[0]] = g[0]; continue
        geo = [n for n in g if n in ends_geo]
        pls = [n for n in g if n in place_set]
        if geo:
            p = P[geo[0]]
        elif pls:
            p = P[pls[0]]
        else:
            w = np.array([1.0 + sum(flow_li[li] for seq, li in chains if n in (seq[0], seq[-1])) for n in g])
            p = (np.array([P[n] for n in g]) * w[:, None]).sum(0) / w.sum()
        P.append(np.array(p, float)); names.append(f'm{len(P)}'); nn = len(P) - 1
        for n in g:
            rep[n] = nn
    newc = []; nmerged = 0
    for seq, li in chains:
        a, b = rep.get(seq[0], seq[0]), rep.get(seq[-1], seq[-1])
        if a == b and seq[0] != seq[-1] and clen(seq) < MERGE * 2.5:
            nmerged += 1; continue   # quedó adentro del grupo
        newc.append(([a] + seq[1:-1] + [b], li))
    # tramos paralelos entre los mismos dos nudos: queda el de más flujo
    best = {}
    out_c = []
    for seq, li in newc:
        key = (min(seq[0], seq[-1]), max(seq[0], seq[-1]), isgeo[li])
        if seq[0] != seq[-1] and not isgeo[li]:
            if key in best:
                j = best[key]; sj, lj = out_c[j]
                if abs(clen(seq) - clen(sj)) < max(clen(seq), clen(sj)) * 0.5 + MERGE:
                    israil_l = bool(sc['sel'][li].get('rail') or sc['sel'][li].get('hasrail'))
                    if israil_l and not (sc['sel'][lj].get('rail') or sc['sel'][lj].get('hasrail')):
                        out_c[j] = (seq, li)
                    elif flow_li[li] > flow_li[lj] and not (sc['sel'][lj].get('rail') or sc['sel'][lj].get('hasrail')):
                        out_c[j] = (seq, li)
                    nmerged += 1; continue
            best[key] = len(out_c)
        out_c.append((seq, li))
    chains = out_c
    print('grupos', sum(1 for g in groups.values() if len(g) > 1), 'tramos absorbidos', nmerged)
    place_node = {k: rep.get(n, n) for k, n in place_node.items()}

E = []  # tramos a trazar: (u, v, line, poly)
fixed = []
for seq, li in chains:
    if seq[0] == seq[-1]:
        if isgeo[li] or len(seq) < 4:
            continue   # rulo del agua: se deja fuera
        m = len(seq) // 2
        fixed += [(seq[:m + 1], li), (seq[m:], li)]
    else:
        fixed.append((seq, li))
chains = fixed
for seq, li in chains:
    tol = TOLC * (1.6 if isgeo[li] else 1.0)
    s = dp(seq, tol)
    for u, v in zip(s, s[1:]):
        i0, i1 = seq.index(u), seq.index(v)
        E.append((u, v, li, [P[x] for x in seq[i0:i1 + 1]]))
used_nodes = sorted({x for u, v, _, _ in E for x in (u, v)})
print('nudos', len(used_nodes), 'tramos', len(E))
# nudos muy juntos: el más chico se junta con el otro
# (se deja: la grilla los separa)

# ---------- grilla ----------
pts = np.array([P[n] for n in used_nodes])
x0, y0 = pts.min(0) - 3 * G; x1, y1 = pts.max(0) + 3 * G
NX = int(math.ceil((x1 - x0) / G)) + 1; NY = int(math.ceil((y1 - y0) / G)) + 1
NG = NX * NY
print('grilla', NX, NY)
DIRS = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]


def gid(i, j):
    return i * NY + j


def gxy(g):
    return np.array([x0 + (g // NY) * G, y0 + (g % NY) * G])


# aristas de salto (puerto d de v -> puerto d+4 del vecino)
hop_s = []; hop_t = []; hop_w = []; hop_key = []
for i in range(NX):
    for j in range(NY):
        for d, (dx, dy) in enumerate(DIRS):
            ii, jj = i + dx, j + dy
            if 0 <= ii < NX and 0 <= jj < NY:
                hop_s.append(gid(i, j) * 8 + d); hop_t.append(gid(ii, jj) * 8 + (d + 4) % 8)
                hop_w.append(1.0 if d % 2 == 0 else math.sqrt(2)); hop_key.append((gid(i, j), d))
hop_s = np.array(hop_s); hop_t = np.array(hop_t); hop_w = np.array(hop_w)
hop_idx = {k: n for n, k in enumerate(hop_key)}
hop_extra = np.zeros(len(hop_s))
# aristas de giro dentro de un punto (entra por i, sale por j)
bs = []; bt = []; bw = []; bg = []
for g in range(NG):
    for i in range(8):
        for j in range(8):
            if i == j:
                continue
            turn = abs(((i + 4) % 8) - j); turn = min(turn, 8 - turn)
            bs.append(g * 8 + i); bt.append(g * 8 + j); bw.append(C_BEND[turn]); bg.append(g)
bs = np.array(bs); bt = np.array(bt); bw = np.array(bw); bg = np.array(bg)
node_extra = np.zeros(NG)       # costo por pasar por un punto
occupied = np.zeros(NG, bool)   # punto tomado (nudo o camino)
S = NG * 8; T = NG * 8 + 1; NPN = NG * 8 + 2


def block_hop(g, d):
    k = hop_idx.get((g, d))
    if k is not None:
        hop_extra[k] = BIG
    i, j = divmod(g, NY); dx, dy = DIRS[d]
    k2 = hop_idx.get((gid(i + dx, j + dy), (d + 4) % 8)) if 0 <= i + dx < NX and 0 <= j + dy < NY else None
    if k2 is not None:
        hop_extra[k2] = BIG


# ---------- orden de giro en cada nudo (de la ciudad) ----------
inc = collections.defaultdict(list)
for k, (u, v, li, poly) in enumerate(E):
    inc[u].append(k); inc[v].append(k)


def dir_at(k, n):
    u, v, li, poly = E[k]
    pl = poly if u == n else poly[::-1]
    a = pl[0]
    # dirección hacia un punto a ~0,6 unidades por el trazado
    acc = 0; tgt = pl[-1]
    for p, q in zip(pl, pl[1:]):
        s = np.hypot(*(q - p))
        if acc + s >= 0.6:
            tgt = p + (q - p) * ((0.6 - acc) / s); break
        acc += s
    v2 = tgt - a
    return math.atan2(v2[1], v2[0])


cyc = {}
for n, ks in inc.items():
    cyc[n] = sorted(ks, key=lambda k: dir_at(k, n) % (2 * math.pi))
if max(len(v) for v in cyc.values()) > 8:
    print('nudo con más de 8 tramos'); sys.exit(1)
pos = {}       # nudo -> punto de grilla
port = {}      # (nudo, tramo) -> dirección
paths = {}


SA = []; SB = []; SU = []; SV = []
for k, (u, v, li, poly) in enumerate(E):
    for a, b in zip(poly, poly[1:]):
        SA.append(a); SB.append(b); SU.append(u); SV.append(v)
SA = np.array(SA); SB = np.array(SB); SU = np.array(SU); SV = np.array(SV)


def seg_cross_any(p, q, skip_node):
    d1 = q - p; d2 = SB - SA
    den = d1[0] * d2[:, 1] - d1[1] * d2[:, 0]
    w = SA - p
    with np.errstate(divide='ignore', invalid='ignore'):
        t = (w[:, 0] * d2[:, 1] - w[:, 1] * d2[:, 0]) / den
        u = (w[:, 0] * d1[1] - w[:, 1] * d1[0]) / den
    hit = (np.abs(den) > 1e-12) & (t > 1e-6) & (t < 1 - 1e-6) & (u > 1e-6) & (u < 1 - 1e-6)
    hit &= (SU != skip_node) & (SV != skip_node)
    return bool(hit.any())


cand_cache = {}


def candidates(n):
    if n in cand_cache:
        return cand_cache[n]
    p = P[n]; ci = int(round((p[0] - x0) / G)); cj = int(round((p[1] - y0) / G)); out = []
    for i in range(ci - RAD, ci + RAD + 1):
        for j in range(cj - RAD, cj + RAD + 1):
            if not (0 <= i < NX and 0 <= j < NY):
                continue
            q = np.array([x0 + i * G, y0 + j * G]); dd = np.hypot(*(q - p)) / G
            if dd > RAD + 0.01:
                continue
            # no saltar por encima de una calle, el río o la costa
            if dd > 0.05 and seg_cross_any(p, q, n):
                continue
            out.append((gid(i, j), dd))
    cand_cache[n] = out
    return out


def allowed_ports(n, k):
    ks = cyc[n]; m = len(ks); idx = ks.index(k)
    placed = [(i, port[(n, ks[i])]) for i in range(m) if (n, ks[i]) in port]
    want = dir_at(k, n)
    if not placed:
        res = list(range(8))
    else:
        # el anterior y el siguiente ya puestos, en sentido antihorario
        prev = None; nxt = None
        for s in range(1, m + 1):
            j = (idx - s) % m
            if (n, ks[j]) in port:
                prev = (j, port[(n, ks[j])], s - 1); break
        for s in range(1, m + 1):
            j = (idx + s) % m
            if (n, ks[j]) in port:
                nxt = (j, port[(n, ks[j])], s - 1); break
        pp, a_between = prev[1], prev[2]
        qp, b_between = nxt[1], nxt[2]
        gap = (qp - pp) % 8
        if gap == 0:
            gap = 8
        res = [(pp + o) % 8 for o in range(a_between + 1, gap - b_between)]
    usedp = {port[(n, kk)] for kk in ks if (n, kk) in port}
    extra = 0.0
    if not res:
        res = [d for d in range(8) if d not in usedp]; extra = 50.0
        print('  orden imposible en', n)
    out = []
    for d in res:
        ang = d * math.pi / 4
        dev = abs(((ang - want + math.pi) % (2 * math.pi)) - math.pi) / (math.pi / 4)
        out.append((d, W_DIR * dev + extra))
    return out


def route(k):
    u, v, li, poly = E[k]
    if u not in pos and v not in pos:
        free = [(dd, g) for g, dd in candidates(u) if not occupied[g]]
        if free:
            pos[u] = min(free)[1]; occupied[pos[u]] = True
    ends = []
    for n in (u, v):
        aps = allowed_ports(n, k)
        if n in pos:
            ends.append([(pos[n], d, c) for d, c in aps])
        else:
            lst = []
            for g, dd in candidates(n):
                if occupied[g]:
                    continue
                for d, c in aps:
                    lst.append((g, d, c + W_DISP * dd))
            ends.append(lst)
    if not ends[0] or not ends[1]:
        for n, lst in zip((u, v), ends):
            if not lst:
                print('  sin salida en', n, 'puesto' if n in pos else 'libre', 'puertos', allowed_ports(n, k), 'candidatos', len(candidates(n)), 'libres', sum(1 for g, _ in candidates(n) if not occupied[g]))
        return False
    # grafo
    hw = hop_w * 1.0 + hop_extra
    bwx = bw + node_extra[bg]
    # no pasar por puntos tomados ni por los candidatos de nudos ya puestos
    endg = np.zeros(NG, bool)
    for lst in ends:
        for g, d, c in lst:
            endg[g] = True
    bwx = bwx + np.where(occupied[bg] | endg[bg], BIG, 0)
    rs = [hop_s, bs]; rt = [hop_t, bt]; rw = [hw, bwx]
    # salida: S -> puerto
    rs.append(np.full(len(ends[0]), S)); rt.append(np.array([g * 8 + d for g, d, c in ends[0]])); rw.append(np.array([c for g, d, c in ends[0]]) + 1e-6)
    rs.append(np.array([g * 8 + d for g, d, c in ends[1]])); rt.append(np.full(len(ends[1]), T)); rw.append(np.array([c for g, d, c in ends[1]]) + 1e-6)
    # un puerto de llegada solo sirve si se entra por él: se usa una copia por punto
    rs = np.concatenate(rs); rt = np.concatenate(rt); rw = np.concatenate(rw)
    M = csr_matrix((rw, (rs, rt)), shape=(NPN, NPN))
    dist, pred = dijkstra(M, directed=True, indices=S, return_predecessors=True)
    if not np.isfinite(dist[T]):
        print('  T inalcanzable', u, v, len(ends[0]), len(ends[1]))
        return False
    seq = []; c = T
    while c != S:
        seq.append(c); c = pred[c]
    seq = seq[::-1][:-1]   # puertos
    # el primer puerto es de salida en el punto de u; el último, de llegada en el de v
    gs = [s // 8 for s in seq]
    pts_g = [gs[0]]
    for g in gs[1:]:
        if g != pts_g[-1]:
            pts_g.append(g)
    if pts_g[0] == pts_g[-1]:
        print('  camino de largo cero', u, v, u in pos, v in pos)
        return False
    d0 = [s % 8 for s in seq if s // 8 == pts_g[0]][-1]
    d1 = [s % 8 for s in seq if s // 8 == pts_g[-1]][0]
    # lo usado queda tomado
    for g in pts_g[1:-1]:
        occupied[g] = True
    for a, b in zip(pts_g, pts_g[1:]):
        ai, aj = divmod(a, NY); bi, bj = divmod(b, NY)
        d = DIRS.index((bi - ai, bj - aj)); block_hop(a, d)
        if d % 2 == 1:   # diagonal: bloquear la otra diagonal del cuadro
            dx, dy = DIRS[d]
            c1 = gid(ai + dx, aj); c2 = gid(ai, aj + dy)
            dd = DIRS.index((-dx, dy)); block_hop(c1, dd)
    for n, g, d in ((u, pts_g[0], d0), (v, pts_g[-1], d1)):
        if n not in pos:
            pos[n] = g; occupied[g] = True
        port[(n, k)] = d
    paths[k] = pts_g
    return dist[T]


# orden: primero calles por flujo (desde el nudo con más tramos), al final el agua
flow_of = [r.get('flow', 0) or 0 for r in sc['sel']]


def prio(k):
    u, v, li, poly = E[k]
    return (1 if isgeo[li] else 0, -flow_of[li])


done = set(); total = 0; bad = 0
start = max((n for n in inc if not isgeo[E[inc[n][0]][2]]), key=lambda n: (len(inc[n]), 0))
heap = []
counter = 0


def push_from(n):
    global counter
    for k in inc[n]:
        if k not in done:
            counter += 1; heapq.heappush(heap, (prio(k), counter, k))


remaining = set(range(len(E)))
push_from(start)
while remaining:
    if not heap:
        # otro componente: el tramo más importante que queda
        k = min(remaining, key=prio); counter += 1; heapq.heappush(heap, (prio(k), counter, k))
    _, _, k = heapq.heappop(heap)
    if k in done:
        continue
    r = route(k)
    if r is False:
        print('sin camino', k, sc['sel'][E[k][2]]['names'][:1]); bad += 1
    else:
        total += r
        if r >= BIG:
            bad += 1
    done.add(k); remaining.discard(k)
    for n in E[k][:2]:
        push_from(n)
print('costo', round(total, 1), 'tramos con problemas', bad)
out = {'G': G, 'x0': x0, 'y0': y0, 'NY': NY,
       'nodes': {str(n): gxy(g).tolist() for n, g in pos.items()},
       'P0': {str(n): P[n].tolist() for n in used_nodes},
       'edges': [{'u': str(E[k][0]), 'v': str(E[k][1]), 'line': E[k][2], 'path': [gxy(g).tolist() for g in paths[k]], 'poly': [np.asarray(q).tolist() for q in E[k][3]]} for k in paths],
       'places': {k: str(n) for k, n in place_node.items()},
       'sel': sc['sel'], 'mx': sc['mx'], 'R0': sc['R0']}
json.dump(out, open(D + OUT, 'w'))
