"""Pack the supplied full-size foundry GLB. Run from repo root with Python and NumPy."""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np

src = Path(sys.argv[1]).read_bytes()
size = struct.unpack_from('<I', src, 12)[0]
doc = json.loads(src[20:20 + size])
assert len(doc['meshes']) == 1509, 'Different export: review passage and gate mesh IDs'

def read(index):
    a = doc['accessors'][index]
    b = doc['bufferViews'][a['bufferView']]
    offset = 28 + size + b.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = {'SCALAR':1, 'VEC3':3}[a['type']]
    return np.frombuffer(src, {5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']],
                         a['count'] * n, offset).reshape(-1,n)

# Replace the solid entrance wall and uncut deck placeholders with walkable
# spans, portals and switches. Both sets of doors are assembled in the game. Keep the west wall (10)
# and discard the second coplanar floor (827).
chunks = []
for i, mesh in enumerate(doc['meshes'], 1):
    if (5 <= i <= 397 and i != 10) or i == 827: continue
    p = mesh['primitives'][0]
    xyz = read(p['attributes']['POSITION']).astype(float)
    if xyz[:,2].max() <= -123.94 or xyz[:,2].min() >= 123.94: continue
    if i >= 398: xyz[:,2] = np.clip(xyz[:,2], -123.94, 123.94)
    xyz[:,1] -= 61.85135
    # Give the molten channels clearance above the cast floor, including
    # the narrower orange inlays. The original tops share the slab plane.
    if p['material'] in [11,14]:
        xyz[:,1] += .055 if p['material']==11 else .11
    triangles = xyz[read(p['indices']).reshape(-1,3)]
    # Coordinates in 1/256 m steps, flat shading computed after unpacking.
    packed = np.rint(triangles*256)
    assert np.max(np.abs(packed)) < 32768 and len(packed)<65536
    chunks.append((xyz[:,2].mean(),struct.pack('<HH',p['material'],len(packed))+packed.astype('<i2').tobytes()))
out = b''.join(chunk for _,chunk in sorted(chunks))
Path('assets/maps/foundry.bin').write_bytes(gzip.compress(out,compresslevel=9,mtime=0))
