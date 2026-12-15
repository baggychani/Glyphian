import sys, json, numpy as np
sys.path.insert(0,'.')
from lib import *
from skimage.morphology import skeletonize
from scipy.spatial import cKDTree

def resample(p, step):
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
    if d[-1]<1e-6: return p[:1]
    n=max(2,int(round(d[-1]/step))+1); t=np.linspace(0,d[-1],n)
    return np.c_[np.interp(t,d,p[:,0]),np.interp(t,d,p[:,1])]

def seg_int(a,b,c,d):
    def cr(o,p,q): return (p[0]-o[0])*(q[1]-o[1])-(p[1]-o[1])*(q[0]-o[0])
    d1,d2,d3,d4=cr(c,d,a),cr(c,d,b),cr(a,b,c),cr(a,b,d)
    if d1*d2<0 and d3*d4<0:
        t=d1/(d1-d2); return a+(b-a)*t
    return None

def find_loops(p, maxlen=230):
    # small self-intersecting loops; return list of (i,j,X)
    L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
    loops=[]; i=0; n=len(p)
    while i<n-3:
        found=None
        for j in range(i+3,n-1):
            if L[j]-L[i]>maxlen: break
            X=seg_int(p[i],p[i+1],p[j],p[j+1])
            if X is not None: found=(i,j,X)
        if found:
            loops.append(found); i=found[1]+1
        else: i+=1
    return loops

def circle_loop(pts, X):
    c=pts.mean(0); r=max(20,np.mean(np.linalg.norm(pts-c,axis=1)))
    a=pts-c; area=np.sum(a[:-1,0]*a[1:,1]-a[1:,0]*a[:-1,1])
    sgn=1 if area>0 else -1
    a0=np.arctan2(X[1]-c[1],X[0]-c[0])
    t=a0+sgn*np.linspace(0,2*np.pi,48)
    return np.c_[c[0]+r*np.cos(t),c[1]+r*np.sin(t)]

def build(ch):
    m=np.array(mask(ch))>128
    sk=skeletonize(m); ys,xs=np.nonzero(sk); skp=np.c_[xs,ys]/SS
    tree=cKDTree(skp)
    small=np.array(mask(ch).resize((500,400)))>128; yy,xx=np.nonzero(small)
    gb=(np.array([xx.min(),yy.min()]),np.array([xx.max(),yy.max()]))
    st=hela(ch); allp=np.vstack(st); hb=(allp.min(0),allp.max(0))
    sc=(gb[1]-gb[0]-16)/(hb[1]-hb[0])
    out=[]
    for s in st:
        p=resample((s-hb[0])*sc+gb[0]+8, 3)
        loops=find_loops(p)
        keep=np.ones(len(p),bool); pieces=[]; last=0
        segs=[]
        for i,j,X in loops:
            segs.append(('line',p[last:i+1])); segs.append(('loop',circle_loop(p[i+1:j+1],X))); last=j+1
        segs.append(('line',p[last:]))
        res=[]; marks=[]
        for kind,q in segs:
            if not len(q): continue
            if kind=='line':
                d,idx=tree.query(q); s2=q.copy(); ok=d<9
                s2[ok]=skp[idx[ok]]
                res.append(s2)
            else:
                res.append(q); marks.append(len(np.vstack(res))-1)
        q=np.vstack(res)
        Lq=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
        loopf=[Lq[m]/Lq[-1] for m in marks]
        # smooth
        q=resample(q,3)
        k=5; qq=q.copy()
        for _ in range(8):
            qq[1:-1]=(qq[:-2]+qq[1:-1]+qq[2:])/3
        out.append((qq,loopf))
    return out

def to_path(q, step=22):
    q=resample(q,step)
    if len(q)<2: q=np.vstack([q,q])
    P=np.vstack([q[0],q,q[-1]])
    s="M %d %d"%tuple(np.round(q[0]))
    for i in range(1,len(P)-2):
        p0,p1,p2,p3=P[i-1],P[i],P[i+1],P[i+2]
        c1=p1+(p2-p0)/6; c2=p2-(p3-p1)/6
        s+=" C %d %d %d %d %d %d"%tuple(np.round(np.r_[c1,c2,p2]))
    return s
def cusps(q):
    q=resample(q,4); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
    out=[]
    w=4
    for i in range(w,len(q)-w):
        a=q[i]-q[i-w]; b=q[i+w]-q[i]
        c=np.dot(a,b)/(np.linalg.norm(a)*np.linalg.norm(b)+1e-9)
        ang=np.degrees(np.arccos(np.clip(c,-1,1)))
        if ang>95: out.append((ang,L[i]/L[-1]))
    # non-max suppression
    out.sort(reverse=True); sel=[]
    for a,f in out:
        if all(abs(f-g)>0.08 for _,g in sel): sel.append((a,f))
    return sel
def phases(q,loopf,maxn=4):
    sel=[f for f in loopf if 0.03<f<0.5][:1]
    for a,f in cusps(q):
        if 0.12<f<0.9 and all(abs(f-g)>0.15 for g in sel): sel.append(f)
        if len(sel)>=maxn-1: break
    r=resample(q,4); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(r,axis=0),axis=1))]
    if len(sel)<2 and L[-1]>550:
        # split the longest remaining span at its lowest point
        b=[0]+sorted(sel)+[1]; k=int(np.argmax(np.diff(b))); lo,hi=b[k]+0.15,b[k+1]-0.15
        idx=[i for i in range(len(r)) if lo<L[i]/L[-1]<hi]
        if idx:
            i=max(idx,key=lambda i:r[i][1]); sel.append(L[i]/L[-1])
    sel=sorted(sel)
    return [round(f,3) for f in sel]+[1]
if __name__=='__main__':
    res={}; cuts={}
    for ch in sys.argv[1]:
        b=build(ch)
        res[ch]=[to_path(q) for q,_ in b]
        cuts[ch]=[phases(q,lf) for q,lf in b]
    json.dump(res,open(sys.argv[2],'w'),ensure_ascii=False)
    json.dump(cuts,open(sys.argv[3],'w'),ensure_ascii=False)
