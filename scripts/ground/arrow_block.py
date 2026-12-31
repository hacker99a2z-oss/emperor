"""Traces what stops an arrow flying level over the map: the parts of the picture where scenery (trees, walls, towers)
stands at least as high as the arrow flies.
Input: /tmp/map/scenery-height.png (written by build.py; also the uploaded scenery-height asset).
Output: src/game/sim/arrow-block.json: one bit per 8 px cell, packed four cells to a hex digit, row by row.
Rerun after build.py whenever the map art changes."""
from PIL import Image
import numpy as np, json
from scipy import ndimage as ndi

X0, Y0, CELL = 0, 40, 8
# The arrow is drawn LIFT px above its ground spot (sim/solmara.ts ARROW_LIFT). A scenery pixel that far above its own
# base stands at or in front of the arrow there, so the arrow strikes it; lower scenery is flown over.
LIFT, EARLY = 48, 8
h = np.asarray(Image.open('/tmp/map/scenery-height.png').convert('L')).astype(np.int32)
H, W = h.shape
hit = h >= LIFT - EARLY
# The bottom rows of the picture are its cut edge, not scenery; stray specks stop nothing.
hit[-60:] = False
# The battleground east of the gate is open dirt: its stones and cracks are not scenery.
hit[280 - Y0:, 1150 - X0:] = False
hit = ndi.binary_opening(hit, np.ones((5, 5), bool))
hit = np.pad(hit, ((0, -H % CELL), (0, -W % CELL)))
cells = hit.reshape(hit.shape[0] // CELL, CELL, hit.shape[1] // CELL, CELL).mean((1, 3)) >= .5
cols = cells.shape[1]
pad = np.pad(cells, ((0, 0), (0, -cols % 4)))
rows = [''.join('%x' % (8 * a + 4 * b + 2 * c + d) for a, b, c, d in row.reshape(-1, 4)) for row in pad.astype(int)]
json.dump({'x': X0, 'y': Y0, 'cell': CELL, 'cols': cols, 'rows': rows}, open('src/game/sim/arrow-block.json', 'w'))
Image.fromarray((np.kron(cells, np.ones((CELL, CELL))) * 255).astype(np.uint8)).save('/tmp/map/arrow-block.png')
print(len(rows), cols, cells.mean())
