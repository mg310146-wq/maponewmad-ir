#!/usr/bin/env python3
"""Cut the canonical type plans (1F / loft) out of the brochure webp files and
extract a wall grid so the interactive preview can extrude them into a 3D
cutaway model.

Output:
  assets/iso/type_<t>_1f.png   cropped first-floor drawing (paper tinted)
  assets/iso/type_<t>_loft.png cropped loft drawing
  assets/iso/plans.json        per type: cell grid + wall run-length rows
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

SRC = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'plans')
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'iso')
TYPES = ['a', 'a1', 'b', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']
WALL_T = 105          # luminance below this counts as a wall
MIN_COMP = 320        # ignore small dark blobs (the floor captions)
COLS = 640            # wall grid resolution across the plan
PAPER = (233, 227, 214)


def crop_halves(im):
    g = np.asarray(im.convert('L'))
    dark = g < WALL_T
    lab, n = ndimage.label(dark, structure=np.ones((3, 3)))
    if n:
        sizes = ndimage.sum(dark, lab, range(1, n + 1))
        keep = np.isin(lab, np.where(sizes >= MIN_COMP)[0] + 1)
    else:
        keep = dark
    xs = np.where(keep.any(axis=0))[0]
    ys = np.where(keep.any(axis=1))[0]
    if len(xs) < 10:
        raise RuntimeError('no drawing found')
    # widest empty column gap splits first floor from loft
    cols = np.zeros(keep.shape[1], bool)
    cols[xs] = True
    runs, start = [], None
    for x in range(cols.size):
        if cols[x] and start is None:
            start = x
        elif not cols[x] and start is not None:
            runs.append((start, x - 1)); start = None
    if start is not None:
        runs.append((start, cols.size - 1))
    if len(runs) >= 2:
        gaps = [(runs[i + 1][0] - runs[i][1], i) for i in range(len(runs) - 1)]
        _, i = max(gaps)
        split = (runs[i][1] + runs[i + 1][0]) // 2
    else:
        split = (xs[0] + xs[-1]) // 2
    boxes = []
    for x0, x1 in ((xs[0], split), (split, xs[-1])):
        sub = keep[:, x0:x1 + 1]
        sx = np.where(sub.any(axis=0))[0]
        sy = np.where(sub.any(axis=1))[0]
        if len(sx) == 0:
            boxes.append(None); continue
        pad = 5
        bx0 = max(0, x0 + sx[0] - pad); bx1 = min(im.width, x0 + sx[-1] + pad)
        by0 = max(0, int(sy[0]) - pad); by1 = min(im.height, int(sy[-1]) + pad)
        boxes.append((bx0, by0, bx1 + 1, by1 + 1))
    return boxes


def wall_grid(crop):
    g = np.asarray(crop.convert('L'))
    h, w = g.shape
    sy = max(1, int(round(w / COLS)))
    sx = sy
    ch, cw = h // sy, w // sx
    wall = (g < WALL_T)[:ch * sy, :cw * sx].reshape(ch, sy, cw, sx).mean(axis=(1, 3))
    solid = wall > 0.34
    rows = []
    for r in range(ch):
        line = solid[r]
        c = 0
        while c < cw:
            if line[c]:
                s = c
                while c < cw and line[c]:
                    c += 1
                rows.append([r, s, c - s])
            else:
                c += 1

    # rooms: free cells that the outside cannot reach; the biggest ones are the
    # open living space and the secondary rooms, used as hotspot anchors
    free = ~solid
    seen = np.zeros_like(free, dtype=bool)
    stack = []
    for r in range(ch):
        for c in (0, cw - 1):
            if free[r, c] and not seen[r, c]:
                seen[r, c] = True; stack.append((r, c))
    for c in range(cw):
        for r in (0, ch - 1):
            if free[r, c] and not seen[r, c]:
                seen[r, c] = True; stack.append((r, c))
    while stack:
        r, c = stack.pop()
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            rr, cc = r + dr, c + dc
            if 0 <= rr < ch and 0 <= cc < cw and free[rr, cc] and not seen[rr, cc]:
                seen[rr, cc] = True; stack.append((rr, cc))
    inside = free & ~seen
    lab, n = ndimage.label(inside, structure=np.ones((3, 3)))
    rooms = []
    if n:
        for i, sl in enumerate(ndimage.find_objects(lab), start=1):
            if sl is None:
                continue
            m = lab[sl] == i
            area = int(m.sum())
            if area < (cw * ch) * 0.004:
                continue
            ys, xs = np.nonzero(m)
            rooms.append({
                'a': area,
                'x': round(float((xs.mean() + sl[1].start) / cw), 4),
                'y': round(float((ys.mean() + sl[0].start) / ch), 4)
            })
        rooms.sort(key=lambda d: -d['a'])
    return {'w': cw, 'h': ch, 'rows': rows, 'rooms': rooms[:4]}, (cw, ch)


def paper(im):
    """White paper -> warm ivory; ink stays dark, mids get a little more weight."""
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255.0
    base = np.array(PAPER, dtype=np.float32) / 255.0
    out = np.clip((a ** 0.92) * base, 0, 1)
    return Image.fromarray((out * 255).astype(np.uint8))


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    for t in TYPES:
        src = os.path.join(SRC, f'type_{t}.webp')
        im = Image.open(src).convert('RGB')
        boxes = crop_halves(im)
        entry = {}
        for name, box in zip(('f1', 'loft'), boxes):
            if not box:
                continue
            crop = im.crop(box)
            # 1.6x for a crisper plate texture
            big = crop.resize((int(crop.width * 1.6), int(crop.height * 1.6)), Image.LANCZOS)
            tex = paper(big)
            fn = f'type_{t}_{name}.png'
            tex.save(os.path.join(OUT, fn), optimize=True)
            grid, (cw, ch) = wall_grid(crop)
            entry[name] = {'img': fn, 'grid': grid}
        meta[t] = entry
        print(t, {k: (v['grid']['w'], v['grid']['h'], len(v['grid']['rows'])) for k, v in entry.items()})
    with open(os.path.join(OUT, 'plans.json'), 'w') as f:
        json.dump(meta, f, separators=(',', ':'))
    print('bytes', os.path.getsize(os.path.join(OUT, 'plans.json')))


if __name__ == '__main__':
    main()
