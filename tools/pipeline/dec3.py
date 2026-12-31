import subprocess
from PIL import Image
from pathlib import Path
root=Path('.work/adult')
for idx in (0, 20, 33, 45, 66):
    out=root/'test'/f'dec3_{idx}.png'
    subprocess.run(['ffmpeg','-v','error','-y','-c:v','libvpx-vp9','-i',str(root/'grown3_crf26.webm'),'-vf',f'select=eq(n\\,{idx})','-frames:v','1',str(out)],check=True)
    im=Image.open(out).convert('RGBA')
    base=Image.new('RGBA', im.size,(235,110,50,255)); base.alpha_composite(im)
    base.convert('RGB').save(root/'test'/f'dec3_{idx}_comp.png')
print('decoded ok')
