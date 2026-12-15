import json, numpy as np
from PIL import Image, ImageDraw, ImageFont
SS=4
import os
REF=os.path.join(os.path.dirname(__file__),'..','..','.references','')
FONT=os.path.join(os.path.dirname(__file__),'serif400.ttf'); SIZE=340
def mask(ch, W=500,H=400, font=None):
    f=ImageFont.truetype(font or FONT, SIZE*SS)
    im=Image.new('L',(W*SS,H*SS),0); d=ImageDraw.Draw(im)
    d.text((250*SS,300*SS),ch,font=f,fill=255,anchor='ms')
    return im
def hela(ch):
    d=json.load(open(REF+'U%04X.json'%ord(ch)))
    return [np.array([[p['x'],p['y']] for p in s],float) for s in d['strokes']]
COLORS=[(230,0,0),(0,0,230),(0,150,0),(200,0,200)]
def overlay(ch, size=250):
    m=mask(ch).resize((500,400)); im=Image.merge('RGB',[m.point(lambda v:255-v*0.3)]*3)
    d=ImageDraw.Draw(im)
    try: st=hela(ch)
    except Exception: st=[]
    if st:
        allp=np.vstack(st); hb=(allp.min(0),allp.max(0))
        arr=np.array(m)>128; ys,xs=np.nonzero(arr); gb=(np.array([xs.min(),ys.min()]),np.array([xs.max(),ys.max()]))
        sc=(gb[1]-gb[0]-16)/(hb[1]-hb[0])
        for k,s in enumerate(st):
            p=(s-hb[0])*sc+gb[0]+8
            d.line([tuple(q) for q in p],fill=COLORS[k%4],width=2)
            d.ellipse([p[0][0]-5,p[0][1]-5,p[0][0]+5,p[0][1]+5],fill=COLORS[k%4])
    for y in (100,300): d.line([(0,y),(500,y)],fill=(200,200,240))
    d.text((5,5),ch+' %04X'%ord(ch),fill=0)
    return im.resize((size,int(size*0.8)))
def sheet(chars,out,cols=6,size=250):
    ims=[overlay(c,size) for c in chars]; h=int(size*0.8)
    S=Image.new('RGB',(cols*size,((len(ims)+cols-1)//cols)*h),'white')
    for i,im in enumerate(ims): S.paste(im,((i%cols)*size,(i//cols)*h))
    S.save(out)
