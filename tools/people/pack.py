"""Reads ara3d asset packs (the CC0 MakeHuman data in the ara3d-data npm package)."""
# Format: optional gzip; uint32 magic, uint32 header length, JSON header {meta, arrays:[{name,type,offset,length}]},
# then the array bytes.
import gzip, json, struct, sys
import numpy as np

TYPES = {'Float32Array': np.float32, 'Uint32Array': np.uint32, 'Uint16Array': np.uint16, 'Int16Array': np.int16, 'Uint8Array': np.uint8}

def read_pack(path):
    raw = open(path, 'rb').read()
    if raw[:2] == b'\x1f\x8b':
        raw = gzip.decompress(raw)
    magic, hlen = struct.unpack_from('<II', raw, 0)
    assert magic == 827344973, 'not a pack'
    header = json.loads(raw[8:8 + hlen].decode('utf-8'))
    data = raw[8 + hlen:]
    arrays = {}
    for a in header['arrays']:
        t = TYPES[a['type']]
        arrays[a['name']] = np.frombuffer(data, dtype=t, count=a['length'], offset=a['offset']).copy()
    return header['meta'], arrays

def decode_targets(meta, arrays):
    """Format 2: per target and axis, values are running sums of (lo | hi << 8) as int16."""
    if meta.get('format') != 2:
        return arrays
    n = len(arrays['xlo'])
    out = {}
    for axis in 'xyz':
        lo = arrays[axis + 'lo'].astype(np.uint32)
        hi = arrays[axis + 'hi'].astype(np.uint32)
        raw = (lo | (hi << 8)).astype(np.uint32)
        res = np.zeros(n, dtype=np.int16)
        for off, cnt, scale in meta['targets'].values():
            seg = np.cumsum(raw[off:off + cnt], dtype=np.uint64) & 0xFFFF
            res[off:off + cnt] = seg.astype(np.uint16).view(np.int16)
        out['d' + axis] = res
    out['idx'] = arrays['idx']
    return out

if __name__ == '__main__':
    meta, arrays = read_pack(sys.argv[1])
    m = json.dumps(meta)
    print('META', len(m), m[:int(sys.argv[2]) if len(sys.argv) > 2 else 1500])
    for k, v in arrays.items():
        print('ARRAY', k, v.dtype, v.shape, v[:8])
