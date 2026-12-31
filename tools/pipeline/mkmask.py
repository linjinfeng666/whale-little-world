# -*- coding: utf-8 -*-
"""Build the 64x114 silhouette hit-map (COVER) used by grown-show.js.

v0.6.0: the still / flipbook frame 0 is out6/f_0000.png (true source frame 0, solid matte),
        so the hit-map is generated from that frame.
Input : .work/adult/out6/f_0000.png      (the new still = flipbook frame 0)
Output: .work/adult/mask_rows.json       (114 strings of 64 chars; paste into js/grown-show.js as COVER)

Run from the workspace root (same layout as the original working copy):
    python tools/pipeline/mkmask.py [input_png]
"""
import sys
from pathlib import Path
from PIL import Image
import numpy as np, json

ROOT = Path('.work/adult')
inp = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'out6' / 'f_0000.png'
a = np.asarray(Image.open(inp).convert('RGBA'))[..., 3]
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
print('input', inp, '-> rows', len(lines), 'cols', len(lines[0]), 'ones', sum(l.count('1') for l in lines))
print('--- paste this into grown-show.js as COVER ---')
print('  var COVER = [\n' + ',\n'.join('    "' + l + '"' for l in lines) + '\n  ];')
