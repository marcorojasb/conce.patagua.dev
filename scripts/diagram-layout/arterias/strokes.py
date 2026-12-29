# Corredores: tramos con mucho flujo, calzadas dobles juntadas, cadenas unidas
# por continuidad de ángulo (trazos), ordenados por flujo × largo.
import json, math, os, numpy as np, collections, sys
from scipy.spatial import cKDTree
D = os.environ.get('WORK', '/tmp/diagram-layout/')
LAT0=-36.85; KX=111.32*math.cos(math.radians(LAT0)); KY=110.57
f=np.load(D+'flow.npz'); E,flow,Eway,Elen,P=f['E'],f['flow'],f['Eway'],f['Elen'],f['P']
ways=[e for e in json.load(open(D+'roads.json'))['elements'] if e['type']=='way']
THR=float(sys.argv[1]) if len(sys.argv)>1 else 0.15
MERGE=0.09  # km: calzadas y nudos a menos de 90 m son un solo punto
def nm(t): return t.get('name') or ('Ruta '+t['ref'] if t.get('ref') else '')
und=collections.defaultdict(float); info={}
for k,(u,v) in enumerate(E):
    key=(min(u,v),max(u,v)); und[key]+=flow[k]; info[key]=(Eway[k],Elen[k])
mx=max(und.values())
BUSK=float(sys.argv[2]) if len(sys.argv)>2 else 1e9
bf=np.load(D+'busflow.npz'); busof={tuple(k):b for k,b in zip(bf['keys'].tolist(), bf['bus'])}
sel=[(key,fl) for key,fl in und.items() if fl>=THR*mx or busof.get(key,0)>=BUSK]
# el damero del centro es un área: sus calles no forman corredores
def kxy(lat,lon): return np.array([(lon+73.0)*KX,(lat-LAT0)*KY])
CENTRO=np.array([kxy(-36.82702,-73.06071),kxy(-36.83404,-73.05616),kxy(-36.82723,-73.0398),kxy(-36.82041,-73.04411)])
def inside(p, poly=CENTRO, margin=0.03):
    # dentro del cuadrilátero convexo, con margen hacia adentro
    for i in range(4):
        a,b=poly[i],poly[(i+1)%4]; e=b-a; n=np.array([e[1],-e[0]])/np.hypot(*e)
        c=poly.mean(axis=0)
        if np.dot(c-a,n)<0: n=-n
        if np.dot(p-a,n)<margin: return False
    return True
if '--centro' in sys.argv:
    sel=[(key,fl) for key,fl in sel if not (inside(P[key[0]]) and inside(P[key[1]]))]
nodes=sorted({n for (u,v),_ in sel for n in (u,v)})
pts=P[nodes]
# unión de nodos cercanos
parent=list(range(len(nodes)))
def find(i):
    while parent[i]!=i: parent[i]=parent[parent[i]]; i=parent[i]
    return i
for i,j in cKDTree(pts).query_pairs(MERGE): parent[find(i)]=find(j)
cid={n:find(i) for i,n in enumerate(nodes)}
cl=collections.defaultdict(list)
for i,n in enumerate(nodes): cl[find(i)].append(pts[i])
cpos={c:np.mean(v,axis=0) for c,v in cl.items()}
# aristas entre grupos: flujo sumado (las dos calzadas suman los dos sentidos)
ce=collections.defaultdict(lambda:[0.0,0.0,collections.Counter(),0.0])
for (u,v),fl in sel:
    a,b=cid[u],cid[v]
    if a==b: continue
    key=(min(a,b),max(a,b)); w,L=info[(u,v)]
    e=ce[key]; e[0]+=fl*L; e[1]+=L; e[2][nm(ways[w].get('tags',{}))]+=L; e[3]=max(e[3],busof.get((u,v),0))
# flujo medio de la arista = (flujo·largo)/largo, pero dos calzadas: el largo cuenta doble → dividir por el largo geométrico
adj=collections.defaultdict(set)
for (a,b) in ce: adj[a].add(b); adj[b].add(a)
def glen(a,b): return float(np.hypot(*(cpos[a]-cpos[b])))
# segmentos: cadenas entre nodos de grado != 2
deg={n:len(s) for n,s in adj.items()}
seen=set(); segs=[]
for a in adj:
    if deg[a]==2: continue
    for b in adj[a]:
        if (a,b) in seen: continue
        chain=[a,b]; seen.add((a,b)); seen.add((b,a))
        while deg[chain[-1]]==2:
            nxt=[x for x in adj[chain[-1]] if x!=chain[-2]]
            if not nxt: break
            seen.add((chain[-1],nxt[0])); seen.add((nxt[0],chain[-1])); chain.append(nxt[0])
            if chain[-1]==a: break
        segs.append(chain)
def seginfo(ch):
    fl=0; L=0; names=collections.Counter()
    for a,b in zip(ch,ch[1:]):
        e=ce[(min(a,b),max(a,b))]; g=glen(a,b); fl+=e[0]/max(e[1],1e-9)*g; L+=g; names.update(e[2])
    return fl, L, names
def heading(ch, end):  # dirección saliendo del nodo end hacia dentro del segmento, con ~400 m
    pts=[cpos[n] for n in (ch if end==0 else ch[::-1])]
    acc=0; q=pts[0]
    for p in pts[1:]:
        acc+=np.hypot(*(p-q)); q=p
        if acc>0.4: break
    d=q-pts[0]; return math.atan2(d[1],d[0])
# trazos: en cada nodo, emparejar segmentos con el menor quiebre (< 40°) y flujos parecidos
ends=collections.defaultdict(list)
for i,ch in enumerate(segs): ends[ch[0]].append((i,0)); ends[ch[-1]].append((i,1))
link={}
for n,lst in ends.items():
    cand=[]
    for x in range(len(lst)):
        for y in range(x+1,len(lst)):
            (i,ei),(j,ej)=lst[x],lst[y]
            if i==j: continue
            h1=heading(segs[i] if ei==0 else segs[i], ei); h2=heading(segs[j], ej)
            dev=abs(((h1-h2)%(2*math.pi))-math.pi)  # 0 = sigue derecho
            if dev<math.radians(40): cand.append((dev,lst[x],lst[y]))
    used=set()
    for dev,p,q in sorted(cand):
        if p in used or q in used: continue
        used.add(p); used.add(q); link[p]=q; link[q]=p
strokes=[]; done=set()
for i in range(len(segs)):
    if i in done: continue
    # ir al inicio del trazo
    cur=(i,0); start=(i,0); guard=0
    while cur in link and guard<500:
        j,ej=link[cur]; nxt=(j,1-ej)
        if nxt[0]==i: break
        cur=nxt; guard+=1
    # cur es un extremo libre: recorrer
    j,ej=cur; order=[]; guard=0
    while True:
        done.add(j); order.append((j,ej))
        other=(j,1-ej)
        if other not in link or guard>500: break
        k,ek=link[other]
        if k in done: break
        j,ej=k,ek; guard+=1
    strokes.append(order)
res=[]
for st in strokes:
    pts=[]; ids=[]; fl=0; L=0; names=collections.Counter(); segflow=[]; segbus=[]; segname=[]
    for j,ej in st:
        ch=segs[j] if ej==0 else segs[j][::-1]
        a,b,c=seginfo(ch); fl+=a; L+=b; names.update(c)
        add=ch if not ids else ch[1:]
        ids.extend(int(n) for n in add); pts.extend([cpos[n].tolist() for n in add])
        for x,y in zip(ch,ch[1:]):
            e=ce[(min(x,y),max(x,y))]; segflow.append(e[0]/max(e[1],1e-9)); segbus.append(e[3])
            segname.append((e[2].most_common(1)[0][0] if e[2] else '') if hasattr(e[2],'most_common') else (collections.Counter(e[2]).most_common(1)[0][0] if e[2] else ''))
    res.append({'flow':fl/max(L,1e-9),'veh_km':fl,'km':L,'names':[n for n,_ in names.most_common(6) if n],'pts':pts,'ids':ids,'segflow':segflow,'segbus':segbus,'segname':segname})
res.sort(key=lambda r:-r['veh_km'])
tot=sum(r['veh_km'] for r in res)
for r in res[:40]:
    print(f"{r['km']:5.1f} km  {100*r['veh_km']/tot:5.1f}%  flujo {r['flow']/mx:4.2f}  {' / '.join(r['names'][:4])}")
json.dump({'mx':mx,'strokes':res}, open(D+(sys.argv[3] if len(sys.argv)>3 else 'strokes.json'),'w'))
