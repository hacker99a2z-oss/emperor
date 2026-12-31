"""Traces the roads the map models keep to on their way to a fight: the paved stone road and the battleground's dirt.
Input: /tmp/map/world.png (see build.py). Output: src/game/sim/paved-mask.json, one hex digit per four 4 px cells,
on the same grid as ground-mask.json."""
from PIL import Image, ImageDraw
import numpy as np, json
from scipy import ndimage as ndi

X0, Y0, W, H, CELL = 0, 40, 1700, 960, 4
full = np.asarray(Image.open('/tmp/map/world.png').convert('RGB')).astype(np.float32) / 255
im = full[Y0 + 600:Y0 + 600 + H, X0 + 400:X0 + 400 + W]
r, g, b = im[..., 0], im[..., 1], im[..., 2]
mx, mn = im.max(-1), im.min(-1); v = mx; d = np.maximum(mx - mn, 1e-6); s = d / np.maximum(mx, 1e-6)
h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
road = (s < .36) & (v > .5) & (r - b > .05) & (r >= g - .02)
dirt = (h > 12) & (h < 42) & (s > .3) & (s < .8) & (v > .3) & (v < .85) & ~road
grey = (s < .3) & (v > .3) & (np.arange(W)[None, :] > 1180)   # the battleground's trodden grey earth
paved = road | dirt | grey
# The road in the gate towers' shadow is too dark for the road colours (the same patches build.py lists).
extra = Image.new('L', (W, H), 0); ed = ImageDraw.Draw(extra)
for pts in [
    [(895, 380), (953, 377), (993, 407), (1013, 433), (987, 423), (953, 400), (925, 392), (895, 392)],
    [(928, 355), (955, 355), (958, 376), (1000, 384), (1003, 398), (996, 408), (998, 416), (1003, 424), (985, 428), (925, 392)],
    [(955, 458), (975, 455), (990, 470), (1020, 505), (1045, 525), (1060, 550), (1075, 576), (1062, 576), (1050, 558), (1040, 540), (1028, 524), (1008, 512), (992, 498), (975, 476)],
    [(785, 408), (822, 408), (822, 432), (785, 436)],
]:
    ed.polygon([(x - X0, y - Y0) for x, y in pts], fill=255)
paved |= np.asarray(extra) > 0
disk = lambda n: np.hypot(*np.mgrid[-n:n + 1, -n:n + 1]) <= n
paved = ndi.binary_opening(ndi.binary_closing(paved, disk(4)), disk(5))
cells = paved[CELL // 2::CELL, CELL // 2::CELL]
rows = []
for row in cells:
    bits = list(row) + [False] * (-len(row) % 4)
    rows.append(''.join('%x' % sum(int(bits[i + k]) << (3 - k) for k in range(4)) for i in range(0, len(bits), 4)))
json.dump({'rows': rows}, open('src/game/sim/paved-mask.json', 'w'))
out = (im * 255 * .5).astype(np.uint8); out[paved] = (out[paved] * .5 + np.array([255, 60, 200]) * .5).astype(np.uint8)
Image.fromarray(out[150:900, 500:1700]).save('/tmp/map/paved.png')
print(len(rows), len(rows[0]))
