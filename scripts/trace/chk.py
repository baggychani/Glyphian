import json, re, sys, numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0,'.')
from lib import mask
def sample(ps):
    n=list(map(float,re.findall(r'-?\d+\.?\d*',ps))); cur=np.array(n[:2]); pts=[cur]
    for i in range(2,len(n),6):
        c1,c2,e=np.array(n[i:i+2]),np.array(n[i+2:i+4]),np.array(n[i+4:i+6])
        for t in np.linspace(0,1,12)[1:]:
            pts.append((1-t)**3*cur+3*(1-t)**2*t*c1+3*(1-t)*t*t*c2+t**3*e)
        cur=e
    return [tuple(p) for p in pts]
def check(d,out,cols=6,cuts=None):
    ims=[]
    for ch,paths in d.items():
        m=mask(ch).resize((500,400)); im=Image.merge('RGB',[m.point(lambda v:255-v*0.2)]*3); dr=ImageDraw.Draw(im)
        for k,ps in enumerate(paths):
            pts=sample(ps); dr.line(pts,fill=[(200,0,0),(0,0,200),(0,140,0)][k%3],width=4)
            dr.ellipse([pts[0][0]-6,pts[0][1]-6,pts[0][0]+6,pts[0][1]+6],fill=(0,0,0))
            if cuts and ch in cuts:
                P=np.array(pts); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]
                for f in cuts[ch][k][:-1]:
                    q=P[np.searchsorted(L,f*L[-1])]; dr.ellipse([q[0]-7,q[1]-7,q[0]+7,q[1]+7],outline=(255,140,0),width=4)
        dr.text((8,8),ch,fill=0)
        ims.append(im.resize((250,200)))
    S=Image.new('RGB',(250*cols,200*((len(ims)+cols-1)//cols)),'white')
    for i,im in enumerate(ims): S.paste(im,((i%cols)*250,(i//cols)*200))
    S.save(out)
if __name__=='__main__': check(json.load(open(sys.argv[1])),sys.argv[2])
