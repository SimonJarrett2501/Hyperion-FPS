// Test the positive vertex of a box against each side of the clip volume.
// Depth clipping stays on the GPU. The margin keeps grazing faces visible.
export function inView(m, bounds) {
  for (let i = 0; i < 4; ++i) {
    const row = i >> 1,
      sign = i & 1 ? -1 : 1;
    const a = m[3] + sign * m[row];
    const b = m[7] + sign * m[4 + row];
    const c = m[11] + sign * m[8 + row];
    const w = m[15] + sign * m[12 + row];
    if (
      a * bounds[a < 0 ? 0 : 3] + b * bounds[b < 0 ? 1 : 4] + c * bounds[c < 0 ? 2 : 5] + w <
      -0.01
    )
      return false;
  }
  return true;
}

// The opaque map is already in spatial runs. Keep its original order and
// compute conservative bounds once, without copying or sorting the vertices.
export function staticRanges(vertices, first, count) {
  const ranges = [];
  const stride = 14,
    block = 2048 * 3;
  for (let from = first; from < first + count; from += block) {
    const to = Math.min(from + block, first + count);
    const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = from * stride; i < to * stride; i += stride) {
      for (let j = 0; j < 3; ++j) {
        const v = vertices[i + j];
        if (v < bounds[j]) bounds[j] = v;
        if (v > bounds[j + 3]) bounds[j + 3] = v;
      }
    }
    ranges.push({ from, to, bounds });
  }
  return ranges;
}

// Merge consecutive visible blocks to avoid a draw call per block.
export function drawVisible(pv, ranges, draw) {
  let start = -1,
    end;
  for (const { from, to, bounds } of ranges) {
    if (!inView(pv, bounds)) continue;
    if (start < 0 || from !== end) {
      if (start >= 0) draw(start, end - start);
      start = from;
    }
    end = to;
  }
  if (start >= 0) draw(start, end - start);
}
