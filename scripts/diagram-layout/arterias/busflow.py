# Recorridos de micro por arco de la red vial (cada sentido de cada línea cuenta
# una vez por arco). Se guarda junto al flujo de autos.
import json, math, os, numpy as np, collections
from scipy.spatial import cKDTree
D = os.environ.get('WORK', '/tmp/diagram-layout/')
LAT0=-36.85; KX=111.32*math.cos(math.radians(LAT0)); KY=110.57
def xy(lat,lon): return ((lon+73.0)*KX,(lat-LAT0)*KY)
f=np.load(D+'flow.npz'); E,P=f['E'],f['P']
und={}
for k,(u,v) in enumerate(E): und.setdefault((min(u,v),max(u,v)),k)
keys=list(und)
# puntos cada 20 m sobre cada arco, con su índice
pts=[];lab=[];dirs=[]
for ki,(u,v) in enumerate(keys):
    a,b=P[u],P[v]; L=np.hypot(*(b-a)); n=max(1,int(L/0.02))
    d=(b-a)/max(L,1e-9)
    for t in np.linspace(0,1,n+1): pts.append(a+(b-a)*t); lab.append(ki); dirs.append(d)
tree=cKDTree(np.array(pts)); lab=np.array(lab); dirs=np.array(dirs)
routes=json.load(open(D+'routes.json'))
cnt=collections.defaultdict(set)  # arco -> {(ref, sentido)}
for r in routes:
    pass
    for d in r['dirs']:
        Pp=np.array([xy(a,b) for a,b in d['path']])
        for a,b in zip(Pp,Pp[1:]):
            L=np.hypot(*(b-a)); n=max(1,int(L/0.02)); dv=(b-a)/max(L,1e-9)
            Q=np.array([a+(b-a)*t for t in np.linspace(0,1,n,endpoint=False)])
            dd,ii=tree.query(Q, k=4, distance_upper_bound=0.03)
            for row_d,row_i in zip(dd,ii):
                for dist,i in zip(row_d,row_i):
                    if not np.isfinite(dist): break
                    if abs(np.dot(dirs[i],dv))>0.8:
                        cnt[lab[i]].add((r['ref'], d['dir'])); break
bus=np.zeros(len(keys))
for ki,s in cnt.items():
    # por sentido: el mayor de los dos sentidos del arco no se distingue aquí; se cuenta recorridos-sentido
    bus[ki]=len(s)
np.savez_compressed(D+'busflow.npz', keys=np.array(keys), bus=bus)
print('arcos con micros', (bus>0).sum(), 'máx', bus.max())
