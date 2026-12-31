import block from './arrow-block.json';

// Where the map picture shows scenery standing as high as a level arrow flies (trees, walls, towers, the statue),
// traced by scripts/ground/arrow_block.py from the scenery heights. Lower things (bushes, benches) are flown over.
const CELL = block.cell, COLS = block.cols, ROWS = block.rows.length;
const HIT = new Uint8Array(COLS * ROWS);
block.rows.forEach((row, r) => {
  for (let c = 0; c < COLS; c++) HIT[r * COLS + c] = (parseInt(row[c >> 2] ?? '0', 16) >> (3 - (c & 3))) & 1;
});

/** True when an arrow drawn at picture spot (x, y), art-layer px, has struck scenery there. Off the traced picture nothing stops it. */
export function arrowStops(x: number, y: number): boolean {
  const c = Math.floor((x - block.x) / CELL), r = Math.floor((y - block.y) / CELL);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return false;
  return HIT[r * COLS + c] === 1;
}
