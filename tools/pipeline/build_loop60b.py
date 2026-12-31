from pathlib import Path
import shutil, json
root=Path('.work/adult')
out=root/'loop60b'; src=root/'loopframes'
if out.exists(): shutil.rmtree(out)
out.mkdir()
H=66; PMAX=22
def ease(u): return u*u*(3-2*u)
seq=[int(round(PMAX*ease(k/H))) for k in range(H)] + [int(round(PMAX*ease(1-k/H))) for k in range(H)]
steps=[abs(b-a) for a,b in zip(seq,seq[1:]+seq[:1])]
print('frames',len(seq),'dur',len(seq)/60,'max step',max(steps),'steps hist',{d:steps.count(d) for d in sorted(set(steps))})
print('forward:',seq[:H])
for k,i in enumerate(seq): shutil.copyfile(src/f'f_{i:04d}.png', out/f'f_{k:04d}.png')
(out/'seq.json').write_text(json.dumps({'seq':seq,'H':H,'fps':60}))
