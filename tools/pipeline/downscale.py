from pathlib import Path
from PIL import Image
root=Path('.work/adult')
src=root/'loop60b'; out=root/'loop60s'
if out.exists(): __import__('shutil').rmtree(out)
out.mkdir()
fs=sorted(src.glob('f_*.png'))
for f in fs:
    im=Image.open(f).convert('RGBA').resize((576,1024), Image.LANCZOS)
    im.save(out/f.name, compress_level=3)
Image.open(root/'loopframes'/'f_0000.png').convert('RGBA').resize((576,1024), Image.LANCZOS).save(root/'grown4_still.webp', quality=88, method=6)
print('frames', len(fs), 'still bytes', (root/'grown4_still.webp').stat().st_size)
