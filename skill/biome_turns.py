"""Render the side and rear poses of the painted biome enemies. See SKILL.md."""

import argparse
import json
import math
import re
import runpy
from pathlib import Path
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

from roster_floor import ROOT, SIZE, ROSTER

# Pivot, shoulder cut, hip, skull bounds, depth. Traced in the original 160 px grid.
# The near arm goes over the chest. Split the legs below the pelvis.
MOLTEN = [
    ("beast", 34, 81, 111, (51, 44, 109, 130), 40),
    ("walker", 58, 64, 97, (57, 4, 103, 66), 14),
    ("wraith", 59, 67, 82, (60, 4, 100, 68), 10),
    ("walker", 42, 62, 89, (53, 11, 107, 90), 24),
    ("walker", 63, 46, 85, (70, 5, 90, 33), 10),
    ("wing", 60, 69, 106, (67, 49, 93, 80), 13),
    ("walker", 40, 55, 96, (61, 28, 99, 77), 25),
    ("crawler", 53, 109, 131, (64, 97, 96, 139), 36),
    ("mound", 35, 120, 139, (56, 73, 104, 149), 40),
    ("wraith", 61, 52, 84, (65, 18, 96, 75), 12),
    ("beast", 45, 79, 108, (52, 43, 108, 131), 42),
]

Y, X = np.mgrid[:160, :160]
F = np.abs(X - 79.5)
SIDE = 144
COLUMNS = (SIZE[0] - 640) // SIDE


def poly(points):
    im = Image.new("1", (160, 160))
    ImageDraw.Draw(im).polygon(points, 1)
    return np.array(im)


def oval(box):
    x, y, r, b = box
    return ((X - (x+r)/2) / ((r-x)/2))**2 + ((Y - (y+b)/2) / ((b-y)/2))**2 <= 1


def stroke(tile):
    # One pixel of ink where two overlapping limbs meet.
    alpha = tile[:, :, 3] > 90
    edge = alpha & ~nd.binary_erosion(alpha)
    tile[edge, :3] = tile[edge, :3] * .67
    tile[~alpha] = 0
    return tile


class Painter:
    """Orthographic projections of the painted pieces on a jointed rig."""

    def __init__(self, source, view, phase):
        angle = view * math.pi / 4
        self.c, self.s = math.cos(angle), math.sin(angle)
        self.time = phase * math.pi / 3
        self.walk = math.sin(self.time)
        self.lift = math.cos(self.time)
        self.strike = (0, -.32, 1)[phase-5] if phase >= 6 else 0
        if self.strike:
            self.lift = self.walk = 0
        self.source = source
        self.image = Image.new("RGBA", (240, 224))
        self.eyes = []

    def part(self, mask, pivot, z=0, *, scale=1, dy=0, light=1, depth=0,
             swing=0, knee=0, lift=0, cloth=0, texture=None, shift=0):
        # Forward and vertical travel along the chain through shoulder, elbow and wrist.
        # Depth changes the width visible in profile independently from the joint angle.
        x, y = pivot
        source = self.source if texture is None else texture
        mask = mask & (source[:, :, 3] > 65)
        labels,n = nd.label(mask,np.ones((3,3)))
        if n>1:
            sizes=np.bincount(labels.ravel())[1:]
            mask &= np.r_[False,sizes>max(8,sizes.max()*.095)][labels]
        box = Image.fromarray(mask).getbbox()
        if not box:
            return
        left, top, right, bottom = box
        crop = np.array(source[top:bottom, left:right])
        crop[~mask[top:bottom, left:right]] = 0
        height, width = crop.shape[:2]
        rows = np.arange(top, bottom)[:, None]
        chain = np.clip((rows-y) / max(1, bottom-y), 0, 1)
        bend = np.sin(chain*np.pi)
        reach = swing*chain + knee*bend
        if cloth:
            reach = reach + cloth * chain * np.sin(chain*4-self.time)
        factor = np.hypot(self.c, depth*self.s) if depth else 1
        zoom = scale*factor
        extent = max(abs(left-x), abs(right-x))*zoom + np.max(np.abs(reach)) + 2
        half = int(math.ceil(extent))
        dest_x = 120 + (x-80)*self.c - z*self.s + shift
        start = round(dest_x)-half
        col = np.arange(2*half) - half
        u = (col + self.s * reach) / zoom
        if self.c < -1e-6:
            u = -u
        src = np.floor(u+x-left+.5).astype(int)
        good = (src>=0) & (src<width)
        rgba = crop[rows-top, src.clip(0,width-1)]
        rgba[~good] = 0
        rgba[:, :, :3] = np.clip(rgba[:, :, :3] * light, 0, 255)
        im = Image.fromarray(stroke(rgba))
        if lift:
            im = im.resize((im.width, max(2, height-round(lift))), Image.Resampling.NEAREST)
        self.image.alpha_composite(im, (start, 32+top+round(dy)))

    def face(self, mask, box, z, dy, eyes, *, depth=.94, rear=None, snout=0):
        # Wrap the drawing around the brow and project the visible arc.
        x0,y0,x1,y1 = box
        cx,rx = (x0+x1)/2, (x1-x0)/2
        radius = rx*math.hypot(self.c, depth*self.s)
        r = int(math.ceil(radius))
        x = round(120+(cx-80)*self.c-z*self.s)
        y = round(32+y0+dy)
        t = (np.arange(-r,r+1)/radius).clip(-1,1)
        delta = np.arcsin(t)
        # The seam behind the cheek uses the scales on the near side.
        angle = (.54 if abs(self.c)<.01 else .70)*math.atan2(depth*self.s, self.c)
        theta = delta + angle
        side = np.sin(theta)
        front = np.cos(theta)
        u = np.where(front>=0, side, np.sign(side)*(.55+.45*(1+front)))
        ix = np.round(cx+rx*u).astype(int).clip(0,159)
        rows = np.arange(y0,y1)[:,None]
        src = self.source if rear is None or self.c>0 else rear
        part = np.array(src[rows,ix])
        edges = np.maximum(0,1-((rows-(y1+y0)/2)/((y1-y0)/2))**2)
        valid = (t**2 < edges**.56) & mask[rows, np.round(cx+rx*t).astype(int).clip(0,159)]
        part[~valid]=0
        # Dark edge on the trailing side of the jaw.
        part[:,front<-.5,3]=0
        shade = (.58+.55*np.cos(delta))*(.93+.07*front)
        part[:,:,:3] = np.clip(part[:,:,:3]*shade[None,:,None],0,255)
        if snout:
            muzzle = np.clip((rows-y0)/(y1-y0)*2-1,0,1)
            skew = np.rint(snout*self.s*muzzle).astype(int)
            pad = int(abs(snout))
            line = np.arange(part.shape[1]+pad*2)+skew-pad
            part = np.pad(part,((0,0),(pad,pad),(0,0)))[rows-y0,(line+pad).clip(0,2*r+2*pad)]
            r += pad
        self.image.alpha_composite(Image.fromarray(stroke(part)), (x-r,y))
        if self.c < -.01 or eyes is None:
            return
        for a,b in zip(eyes[::2],eyes[1::2]):
            phi=math.asin(max(-1,min(1,(a-cx)/rx)))-angle
            if math.cos(phi)<.22 or (abs(self.c)<.01 and (a-cx)*self.s<0):
                continue
            px=x+radius*math.sin(phi)-snout*self.s*max(0,(b-y0)*2/(y1-y0)-1)
            py=y+(b-y0)
            self.eyes.append((px,py))

    def finish(self, bottom):
        box = self.image.getbbox()
        # Keep one scale for both axes. Leave air around a reaching paw.
        w, h = box[2]-box[0], box[3]-box[1]
        ratio = min(1,156/w,(158-bottom)/h)
        x = round(120-80/ratio)
        x = min(max(x,box[2]+1-round(160/ratio)),box[0]-1)
        y = box[3]-round((160-bottom)/ratio)
        n = round(160/ratio)
        frame = self.image.crop((x,y,x+n,y+n)).resize((SIDE,SIDE),Image.Resampling.LANCZOS)
        eye = []
        for a,b in self.eyes:
            u,v = round((a-x)*160/n),round((b-y)*160/n)
            if 0<=u<160 and 0<=v<160 and frame.getpixel((int(u*SIDE/160),int(v*SIDE/160)))[3]>115:
                eye.extend([u,v])
        return frame,eye


@lru_cache(maxsize=1)
def masters():
    return (Image.open(ROOT/"public/assets/sprites/enemies-v8/biomes/ancient-enemies.webp"),
            json.loads((ROOT/"src/world/ancient-eyes.json").read_text()))


def rigged(mood,i,source,view,phase,rig):
    """Use the posed anatomy as an underpainting. Fit the shell to each pose."""
    sheet,table=masters()
    name=ROSTER[i]
    pose=(0,1,2,3,4,5,7,9)[phase]
    x,y,w,h,*eyes=table[name][pose*8+view]
    spr=sheet.crop((x,y,x+w,y+h))
    rgba=np.array(spr)
    mask=rgba[:,:,3]>92
    yy,xx=np.where(mask)
    top=yy.min()
    foot=yy.max()
    # Transfer darks and highlights separately so claws and wing bones stay pale.
    rgb=source[:,:,:3][source[:,:,3]>128]
    luma=rgba[:,:,:3].mean(2)
    values=rgb[np.argsort(rgb.mean(1))]
    ramp=nd.gaussian_filter1d(np.array(values,dtype=float),max(2,len(values)//58),axis=0)
    order=luma[mask].argsort().argsort()
    rgba[mask,:3]=np.clip(.80*ramp[(order*(len(ramp)-1)/(len(order)-1)).astype(int)]+.2*rgba[mask,:3],0,255)
    if i==10:
        # Lay the tapered, ridged shell over the spine, stopping before the claws.
        start=int(yy.min())
        spine=np.zeros_like(mask)
        for u in range(w):
            rows=np.where(mask[:,u])[0]
            if len(rows)>4:
                spine[rows[0]:rows[0]+min(32,int((rows[-1]-rows[0])*.75)+4),u]=True
        spine=nd.binary_closing(spine,iterations=2)&mask
        v,u=np.where(spine & (np.arange(h)[:,None]<top+42))
        a=(u-u.min())/(u.max()-u.min())
        b=(v-np.argmax(spine,0)[u])/32
        su=(80+(a-.5)*(42 if view in (3,4,5) else 32)).astype(int)
        sv=(47+np.clip(b+.21*np.abs(a-.5),0,1)*52).astype(int)
        rgba[v,u,:3]=np.clip(source[sv,su,:3]*(1.12-.32*b[:,None])+.15*rgba[v,u,:3],0,255)
        # Keep the trailing feet and the edge of the shell out of the orange floor light.
        rim=mask & ~nd.binary_erosion(mask,iterations=2)
        rgba[rim,:3]=rgba[rim,:3]*.29
        rgba[spine,:3]=np.clip((rgba[spine,:3].astype(float)-35)*1.5+25,2,235)
        eyes=[]
    elif i==0:
        # The crown is made of the basalt scales from the drawing.
        v,u=np.where(mask & (np.arange(h)[:,None] < top+23))
        a=(u-u.min())/(u.max()-u.min())
        b=(v-top)/23
        su=(80+(a-.5)*60).astype(int)
        sv=(47+b*43).astype(int)
        color=source[sv,su,:3]
        rgba[v,u,:3]=np.clip(.73*color+.27*rgba[v,u,:3],0,255)
    elif i==5:
        # Mark the fold of each wing with the glowing veins of the local membrane.
        v,u=np.where(mask & (np.arange(h)[:,None]<top+42))
        su=(80+(u/w-.5)*126).astype(int)
        sv=(20+(v-top)*1.45).astype(int)
        mat=source[sv,su]
        use=mat[:,3]>128
        rgba[v[use],u[use],:3]=.72*mat[use,:3]+.28*rgba[v[use],u[use],:3]
    p=Painter(source,view,phase)
    spr=Image.fromarray(rgba)
    scale=min(154/w, (1.32 if i==5 else 1.26))
    sw,sh=round(w*scale),round(h*scale)
    x=120-sw//2
    y=185-round(foot*scale)
    if i==10:
        angle=view*math.pi/4
        d=ImageDraw.Draw(p.image)
        pts=[(round(120+math.sin(angle)*(18+t*49)+math.cos(angle)*17*math.sin(t*3)),round(y+36-19*math.sin(t*3+phase*.15))) for t in np.linspace(0,1,35)]
        d.line(pts,fill=(23,13,9),width=4)
        d.line(pts,fill=(102,72,49),width=2)
    p.image.alpha_composite(spr.resize((sw,sh),Image.Resampling.LANCZOS),(x,y))
    if i==0 and eyes and phase!=7:
        # Retain the shorter jaw and small eyes of the basalt hound.
        px=x+np.mean(eyes[::2])*sw/160
        py=y+np.mean(eyes[1::2])*sh/160
        box=rig[4]
        stamp=Painter(source,view,phase)
        stamp.face(oval(box),box,0,0,[68.5,102,91.5,102],snout=6)
        if stamp.eyes:
            left=round(px-np.mean([e[0] for e in stamp.eyes])*.73)
            top=round(py-np.mean([e[1] for e in stamp.eyes])*.73)
            p.image.alpha_composite(stamp.image.resize((175,164),Image.Resampling.LANCZOS),(left,top))
            p.eyes=[(left+u*.73,top+v*.73) for u,v in stamp.eyes]
            eyes=[]
    for a,b in zip(eyes[::2],eyes[1::2]):
        p.eyes.append((x+a*sw/160,y+b*sh/160))
    return p.finish(19 if i==5 else 5)


def render(mood, i, source, eye, rig, view, phase):
    if mood=="molten" and i in (0,5,10):
        return rigged(mood,i,source,view,phase,rig)
    p = Painter(source,view,phase)
    role, shoulder, sy, hip, skull, muzzle = rig
    front = p.c > .01
    back = p.c < -.01
    profile = abs(p.c)<.01
    beast = role=="beast"
    floating = role in ("wraith","wing")
    molten = mood=="molten"
    lift = (1-p.walk**2)*2 if not floating else 3*p.lift
    strike = p.strike
    bow = 5*strike
    if strike:
        lift=0
    body_y = lift + bow
    reach = (5 if i in (0,3,6,10) else 3)*strike
    head = oval(skull)
    near = 1 if p.s>0 else -1
    foot = 155-int(np.where(source[:,:,3]>70)[0].max())
    # Back and crown share armour, scales or cloth, never teeth and pupils.
    x0,y0,x1,y1=skull
    cx=(x0+x1)//2
    radius=(x1-x0)//2
    dx = np.abs(X-cx)
    side = np.where(X<cx,-1,1)
    def panel(rect, target, curve=0, solid=True):
        # Mirror a patch of the original material about the dorsal ridge.
        l,t,r,b=rect
        a,top,right,bottom=target
        tx=np.clip(abs(X-(a+right)*.5)*2/(right-a),0,1)
        ty=np.clip((Y-top)/(bottom-top)+curve*tx,0,1)
        u=np.rint(l+(r-l)*tx).astype(int)
        v=np.rint(t+(b-t)*ty).astype(int)
        tex=source[v,u].copy()
        if solid:
            empty=tex[:,:,3]<128
            if empty.any():
                idx=nd.distance_transform_edt(empty,return_indices=True,return_distances=False)
                tex[empty]=tex[tuple(idx[:,empty])]
        tex[:,:,:3]=(tex[:,:,:3]*(1-.38*tx**3)[:,:,None]).astype('B')
        return tex
    crown=panel((cx,max(0,y0+2),cx+radius-2,int(y0+(y1-y0)*.39)),skull,.035,False)
    if molten:
        crown=panel([(80,46,105,74),(80,10,97,29),(80,14,99,51),(80,15,99,48),
                     (69,19,58,57),(80,72,89,99),(80,6,106,31),(80,57,94,85),
                     (60,86,43,128),(80,46,92,71),(80,46,102,78)][i],skull,.06,False)
    crown[~head]=0
    arms = (Y>=sy-12) & (F>=np.interp(Y,[sy-12,sy,sy+22,hip+18,155],
                                            [80-shoulder,69-shoulder,72-shoulder,78-shoulder,76-shoulder]))
    leg = (Y>hip-12) & ~arms
    ear = np.zeros_like(head)
    if molten:
        if i==1:
            ear=poly([(12,9),(52,12),(65,28),(61,43),(50,55),(27,42)])
            ear |= ear[:,::-1].copy()
            arms=(Y>=51)&(F>np.interp(Y,[52,64,77,96,121],[22,16,20,30,35]))
            leg=(Y>=88)&~arms&(F<33)
        if i==3:
            ear=poly([(37,3),(50,3),(65,34),(60,54),(48,50)])
            ear |= ear[:,::-1].copy()
            arms=(Y>=44)&~ear&(F>np.interp(Y,[40,60,80,110,140],[36,29,38,43,37]))
            leg=(Y>80)&~arms&(F>11)&(F<40)
        if i==6:
            arms=(Y>=22)&(F>np.interp(Y,[22,42,59,80,108,155],[32,22,29,40,39,41]))
            leg=(Y>=88)&~arms&(F<38)&(F>6)
        if i==4:
            arms=(Y>=25)&(F>np.interp(Y,[27,47,70,95],[16,12,12,20]))
            leg=(Y>=76)&~arms
        if i==0:
            arms=(Y>57)&(F>np.interp(Y,[57,80,95,125],[40,32,42,50]))
            leg=(Y>=97)&~arms
        if i==10:
            arms=(Y>57)&(F<np.interp(Y,[57,80,100,120],[35,43,58,80]))&(F>np.interp(Y,[57,70,90,109,131],[32,21,36,47,51]))
            leg=(Y>=97)&~arms
    if role=="wing":
        arms = (F>14) & ((Y<sy+12+(F-14)*2.5)|(F>36))
    if role=="wraith":
        arms = (Y>=sy-7)&(F>80-shoulder)
    arms &= ~ear
    body = ~arms & ~ear
    if not floating:
        body &= Y<hip+6
    # The shoulders overlap the chest by a few pixels.
    def limb(sign):
        right = (X>=80) if sign>0 else (X<80)
        near_side = sign==near
        lit=1.16 if near_side else (.99 if back else .72)
        root=80+(80-shoulder+4)*sign
        stride=sign*p.walk
        if role=="wing":
            # Sweep on a hinge at the scapula. Thin membranes fold behind the elbow.
            spread=math.cos(p.time)*.45
            p.part(arms & right,(80+sign*14,sy),-3,scale=.93,dy=body_y,light=lit,
                   depth=.63+spread*.54,swing=-15-13*spread,knee=-7,lift=32*spread+24*strike)
        elif role=="wraith":
            p.part(arms & right,(root,sy),3,dy=body_y,light=lit,depth=.92,
                   swing=24+5*stride+reach,cloth=4,lift=12*strike)
        else:
            z=26 if beast else 2
            p.part(arms & right,(root,sy),z,dy=body_y,light=lit,depth=.98,
                   swing=(11 if beast else 9)+stride*18+strike*26,knee=-5+strike*10,
                   lift=(max(0,-sign*p.lift)*9 if beast else 0)+strike*27+body_y)
    def hind(sign):
        right=(X>=80) if sign>0 else (X<80)
        lit=1.03 if sign==near else .61
        root=80+sign*(20 if beast else (80-shoulder)*.57)
        z=-31 if beast else -3
        if beast:
            mask=arms & right
            p.part(mask,(80+sign*(80-shoulder),sy),z,shift=-sign*p.c*20,scale=.8,dy=body_y+7,light=lit*.78,
                   depth=.90,swing=-6-sign*p.walk*13,knee=6,lift=8+max(0,sign*p.lift)*8+body_y)
        else:
            p.part(leg & right,(root,hip),z,dy=body_y,light=lit,
                   depth=.93,swing=1-sign*p.walk*16,knee=8,lift=max(0,sign*p.lift)*10+body_y)
    def chest():
        if floating:
            tex=source.copy()
            tex[head]=crown[head]
            if molten and i==2:
                tex=source.copy()
                if back:
                    hood=panel((61,22,49,71),(60,32,100,86))
                    tex[(F<19)&(Y>=40)&(Y<83)]=hood[(F<19)&(Y>=40)&(Y<83)]
                if profile:
                    tex[(F<17)&(Y>52)&(Y<79)]=source[Y, (X+int(8*p.s)).clip(0,159)][(F<17)&(Y>52)&(Y<79)]
            if i==9:
                tex[head]=source[head]
                if not front:tex[(F<8)&(Y>40)&(Y<59)] = (8,6,8,255)
            if i==5:
                body_mask=body&(F<22)
            else:
                body_mask=body
            p.part(body_mask,(80,sy),-1,depth=.64 if role=="wraith" else .90,dy=body_y,
                   light=.88 if back else 1.12,texture=tex,cloth=5,swing=-16)
            return
        radius=80-shoulder
        top=max(3,min(sy-18,y1-18))
        bottom=hip+13
        if beast:
            top=y0
            radius=37
            bottom=hip+4
        if molten and i==6:
            top=4
            radius=44
        if molten and i==3:
            top=34
            bottom=117
        shape=(80-radius,top,80+radius,bottom)
        if molten:
            patch={0:(115,68,138,112),1:(81,59,97,96),3:(108,46,133,84),
                4:(80,28,92,81),6:(80,6,114,40),10:(80,45,104,100)}[i]
        else:
            patch=(80,sy,80+round(radius*.78),hip)
        tex=panel(patch,shape,-.13)
        if molten and i==6:
            tex[Y<53]=source[Y<53]
            # Layer the shoulder blades over a continuous band of back scales.
            backplate=panel((80,6,113,40),(39,5,121,110),.15)
            edge=(Y>36+(F*.42))&(Y<=104)
            tex[edge]=backplate[edge]
            if front:
                tex[(Y>74)&(F<24)]=source[(Y>74)&(F<24)]
        neck=oval((cx-radius*.52,min(y1-22,sy+6),cx+radius*.52,sy+30))
        p.part(neck,(cx,sy),.45*(muzzle+reach),depth=1.24,dy=body_y,texture=tex)
        torso=oval(shape)
        if molten and i==6:
            torso &= F<np.interp(Y,[5,45,71,110],[26,48,32,22])
            if back:
                for yy in range(38,96,11):
                    plate=oval((69,yy,91,yy+16))
                    bone=panel((82,9,97,19),(69,yy,91,yy+16),.31)
                    tex[plate]=bone[plate]
        if beast:
            torso &= Y<bottom-np.clip(F-10,0,40)*.48
        p.part(torso,(80,sy),-2,depth=1.24 if beast else .83,
               dy=body_y,light=1.05,texture=tex,swing=-reach*.2)
    def ears(sign):
        if ear.any() and (sign==near or not profile):
            p.part(ear & ((X>=80) if sign>0 else (X<80)),(80+sign*(radius-4),y0+20),
                   muzzle+reach-7,depth=.84,dy=body_y,light=1 if sign==near else .65,
                   swing=-4,shift=math.copysign(8,p.s) if profile else 0)
    def skull_layer():
        if molten and i==5 and not back:
            p.face(head,skull,10+reach,body_y,eye,depth=1.03)
            return
        if molten and i in (2,9):
            if i==9 and not back:
                p.face(head,skull,6+reach*.35,body_y,eye)
            return
        if back:
            if molten and i==6:
                return
            p.part(head,(cx,y0),muzzle*.07+reach*.20,dy=body_y,depth=.9,texture=crown,light=.88)
        else:
            p.face(head,skull,muzzle+reach,body_y,eye,depth=1.06,snout=9 if beast or i in (1,3) else 2)
    if role=="mound":
        # The skirt trails the heavy, bone-filled leading edge.
        tex=panel((55,78,21,152),(6,62,154,155),-.18,False)
        tex[(F>=32)|(Y>140)]=source[(F>=32)|(Y>140)]
        tex[(F<=28)&(Y<82)]=source[(F<=28)&(Y<82)]
        p.part((Y>=60)&(Y<=154)&(source[:,:,3]>110),(80,80),-3,depth=.96,texture=tex,light=.96,cloth=3)
        if not back:
            p.face(head,skull,muzzle+reach,body_y,eye,depth=1.05)
    elif role=="crawler":
        for sign in (-near,near):
            if sign==near:
                p.part(oval((51,52,109,105)),(80,85),-14,depth=1.28,dy=body_y)
                p.part(oval((52,71,108,109)),(80,98),10,depth=1.05,dy=body_y)
                if not back:p.face(head,skull,28+reach,body_y,eye)
            for j in range(4):
                # Eight two-link legs. Alternate tetrapods carry the abdomen.
                step=(-1)**j*sign
                def joint(x,y,z):
                    return (round(120+sign*x*p.c-z*p.s),32+round(y))
                root=joint(12,96+body_y+j*3,-10+6*j)
                bend=joint(42-j*4,78+body_y+j*12-strike*j*10,-39+j*26+step*p.walk*4)
                foot_pos=joint(74-4*j-j*j*3,145+3*j-max(0,step*p.lift)*9-strike*j*13,-60+40*j+step*p.walk*10)
                draw=ImageDraw.Draw(p.image)
                for w,color in [(10,(9,7,6)),(7,(53,39,29)),(5,(83,62,45)),(3,(35,26,20))]:
                    draw.line([root,bend],fill=color,width=w)
                for k in range(26):
                    t=k/25
                    x,y=(round((1-t)*b+t*f) for b,f in zip(bend,foot_pos))
                    r=5.2-t*4
                    draw.ellipse((x-r,y-r,x+r,y+r),fill=(19,14,11),outline=(8,6,5))
                    draw.arc((x-r+1,y-r+1,x+r-1,y+r-1),193,293,fill=(140,109,81) if k%8==0 else (66,48,34),width=2)
    else:
        if back:
            ears(-near)
        if molten and i in (3,10):
            # Tapered tail, with the orange ember curling out behind the heels.
            points=[]
            for t in np.linspace(0,1,36):
                points.append((120+round((11+57*t)*p.s+13*p.c*math.sin(t*4)),32+round((104+40*math.sin(t*2) if i==3 else 86-31*math.sin(t*2))+4*math.sin(p.time+6*t))))
            d=ImageDraw.Draw(p.image)
            for j,(x,y) in enumerate(points):
                r=(4-j/19) if i==3 else (3-j/21)
                d.ellipse((x-r,y-r,x+r,y+r),fill=(47+j,31,24),outline=(28,17,13))
            if i==3:d.ellipse((x-2,y-2,x+2,y+2),fill=(200,83,44))
        limb(-near)
        if not floating:
            hind(-near)
            if front and beast:hind(near)
        if front:ears(-near)
        chest()
        if not floating and (not front or not beast):hind(near)
        if not back or (not floating and not beast):skull_layer()
        if back and not floating:
            limb(-near)
        ears(near)
        limb(near)
    return p.finish(max(3,5+foot))


def inputs(src,mood):
    key=mood+"-enemies.webp"
    sheet=Image.open(src/"sprites/enemies-v8/biomes"/key).convert("RGBA")
    relief=Image.open(src/"textures/relief"/key).convert("RGBA")
    assert sheet.size==(640,3520)
    eyes=(ROOT/"src/world/EnemyEyes.ts").read_text().split("  "+mood+": {")[1].split("  },")[0]
    marks={k:json.loads(f) for k,f in re.findall(r'"([^"]+)": (\[.*\]),',eyes)}
    return sheet,relief,marks


def build(src,out,mood,preview):
    sheet,normal,eyes=inputs(src,mood)
    out.mkdir(exist_ok=True,parents=True)
    review=Image.new("RGB",(8*160,11*160),"#383533")
    color=Image.new("RGBA",SIZE)
    normals=Image.new("RGBA",(2048,2048))
    relief=runpy.run_path(str(ROOT / "scripts/bake-relief.py"))["relief"]
    records=[]
    poses=[(1,0),(2,1),(3,0),(4,1),(6,4),(7,2),(2,7)]
    for i,name in enumerate(ROSTER):
        tile=sheet.crop((0,i*320,160,i*320+160))
        review.paste(tile,(0,160*i),tile)
        rig=MOLTEN[i]
        marks=[]
        for v,f in (poses if preview else [(v,f) for f in range(8) for v in range(1,8)]):
            cell,pts=render(mood,i,np.array(tile),next(iter(eyes[name]),None),rig,v,f)
            if (v,f) in poses:
                review.paste(cell,(160*(poses.index((v,f))+1)+8,160*i+8),cell)
            if preview:
                continue
            # Keep the original front strip intact. Pose-major order, seven other views.
            slot=(8*i+f)*7+v-1
            x=640+slot%COLUMNS*SIDE
            y=slot//COLUMNS*SIDE
            assert x+SIDE<=SIZE[0] and y+SIDE<=SIZE[1]
            assert not pts or v in (1,2,6,7)
            if v in (1,2,6,7):
                marks.append(pts[:4])
            cell=cell.filter(ImageFilter.UnsharpMask(radius=1,percent=54,threshold=3))
            cell.putalpha(cell.getchannel("A").point(lambda a: 255 if a>100 else 0))
            color.paste(cell,(x,y))
            sample=np.array(cell.resize((SIDE//2,SIDE//2),Image.Resampling.BOX))
            shape=relief(sample/255,10*SIDE/160,2.3 if i in (2,9,10) else 4.1)
            data=np.rint(shape.clip(0,1)*15).astype('B')*17
            if i==10:
                data[~nd.binary_erosion(sample[:,:,3]>96,iterations=2)]=(128,128,255,205)
            data[sample[:,:,3]==0]=0
            normals.paste(Image.fromarray(data),(x//2,y//2))
        records.append(marks)
    review.save(out/(mood+"-check.png"))
    if preview:
        return
    alpha=color.getchannel("A")
    color=color.convert("RGB").quantize(256,dither=Image.Dither.NONE).convert("RGBA")
    color.putalpha(alpha)
    color.paste(sheet)
    normals.paste(normal)
    key=mood+"-enemies.webp"
    files=[out/"sprites/enemies-v8/biomes"/key,out/"textures/relief"/key]
    for path,im in zip(files,(color,normals)):
        path.parent.mkdir(parents=True,exist_ok=True)
        im.save(path,lossless=True,method=4)
    table=out/(mood+"-eyes.json")
    table.write_text(json.dumps(records,separators=(",",":"))+"\n")
    sizes=[p.stat().st_size for p in files+[table]]
    print(mood,sizes,sum(sizes),flush=True)
    assert sum(sizes)<=8000000


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("moods",nargs="+")
    parser.add_argument("--preview",action="store_true")
    args=parser.parse_args()
    for mood in args.moods:
        build(args.source,args.output,mood,args.preview)
