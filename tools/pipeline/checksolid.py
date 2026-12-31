from PIL import Image
from pathlib import Path
import numpy as np
root=Path('.work/adult')
im=Image.open(root/'out4'/'f_0054.png').convert('RGBA')
a=np.asarray(im)[...,3]
# enclosed transparent test: flood of transparent from border over alpha<128
from collections import deque
tr=a<128
H,W=tr.shape
seen=np.zeros_like(tr)
q=deque()
for x in range(W):
    for y in (0,H-1):
        if tr[y,x] and not seen[y,x]: seen[y,x]=True; q.append((x,y))
for y in range(H):
    for x in (0,W-1):
        if tr[y,x] and not seen[y,x]: seen[y,x]=True; q.append((x,y))
while q:
    x,y=q.popleft()
    for nx,ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
        if 0<=nx<W and 0<=ny<H and tr[ny,nx] and not seen[ny,nx]:
            seen[ny,nx]=True; q.append((nx,ny))
print('transparent px', int(tr.sum()), 'enclosed transparent px', int((tr & ~seen).sum()))
print('semi-transparent px (0<a<250):', int(((a>0)&(a<250)).sum()), 'opaque px:', int((a==255).sum()))
for bg,name in [((235,110,50,255),'orange'),((120,180,90,255),'green')]:
    base=Image.new('RGBA', im.size, bg); base.alpha_composite(im)
    base.convert('RGB').save(root/'test'/f'solid_{name}.png')
    base.convert('RGB').crop((30,330,290,730)).resize((520,800), Image.LANCZOS).save(root/'test'/f'solid_{name}_hair.png')
    base.convert('RGB').crop((30,400,720,1270)).save(root/'test'/f'solid_{name}_full.png')
