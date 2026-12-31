# -*- coding: utf-8 -*-
"""Build the 64x114 silhouette hit-map (COVER) used by grown-show.js.

Input : .work/adult/loopframes/f_0000.png   (the cleaned first frame = the still / video frame 0)
Output: .work/adult/mask_rows.json          (114 strings of 64 chars; paste into js/grown-show.js as COVER)

Run from the workspace root (same layout as the original working copy):
    python tools/pipeline/mkmask.py
"""
from PIL import Image
from pathlib import Path
import numpy as np, json

ROOT = Path('.work/adult')
a = np.asarray(Image.open(ROOT / 'loopframes' / 'f_0000.png').convert('RGBA'))[..., 3]
cols, rows = 64, 114
H, W = a.shape
arr = np.zeros((rows, cols), bool)
for r in range(rows):
    y0 = int(r * H / rows); y1 = int((r + 1) * H / rows)
    for c in range(cols):
        x0 = int(c * W / cols); x1 = int((c + 1) * W / cols)
        arr[r, c] = a[y0:y1, x0:x1].max() > 28          # any alpha in the cell => "she is here"
d = arr.copy()
for dy in (-1, 0, 1):                                   # dilate by 1 cell, NO wrap-around
    for dx in (-1, 0, 1):
        sh = np.zeros_like(arr)
        sh[max(0, dy):rows + min(0, dy), max(0, dx):cols + min(0, dx)] = \
            arr[max(0, -dy):rows + min(0, -dy), max(0, -dx):cols + min(0, -dx)]
        d |= sh
lines = [''.join('1' if v else '0' for v in row) for row in d]
(ROOT / 'mask_rows.json').write_text(json.dumps(lines))
print('rows', len(lines), 'cols', len(lines[0]), 'ones', sum(l.count('1') for l in lines))
print('--- paste this into grown-show.js as COVER ---')
print('  var COVER = [\n' + ',\n'.join('    "' + l + '"' for l in lines) + '\n  ];')
