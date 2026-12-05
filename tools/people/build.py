"""Builds the people assets in public/assets/people from free CC0 MakeHuman data (docs/assets.md).

  python3 tools/people/build.py --mpfb <mpfb2 checkout> --ara3d <ara3d-data package folder>

What it makes:
  people.nlp   the body (base shape, body-shape targets, skeleton, skin weights) and the parts that sit on it
                  (hair, eyes, eyebrows, eyelashes, hide coverings), each fitted to the body's own points so they
                  follow every body shape. Read by src/world/people/assets.ts.
  *.jpg / *.png   skins, hair, eyes, brows, lashes and the hide.

Sources: the base mesh, body-shape targets and the game-engine skeleton and weights from MPFB2 (CC0 assets);
hair, eyes, eyebrows, eyelashes and skin textures from the ara3d-data package (MakeHuman system assets, CC0).
Units: MakeHuman works in decimetres; everything written here is in metres, y up, facing +z.
"""
import argparse, gzip, json, math, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pack import read_pack  # noqa: E402

DM = 0.1  # decimetres to metres

# What goes in: hair models, eyebrows and lashes per sex, eyes. Names match content/people.json.
HAIR = ['short02', 'long01', 'ponytail01']
BROWS = {'female': 'eyebrow001', 'male': 'eyebrow010'}
LASHES = {'female': 'eyelashes01', 'male': 'eyelashes02'}
EYE_COLOURS = ['brown', 'darkbrown', 'brownlight', 'blue', 'lightblue', 'green', 'grey']
AGES = ['child', 'young', 'old']
SEXES = ['female', 'male']
RACES = ['african', 'asian', 'caucasian']
SKIN_FAMILIES = {'light': 'caucasian', 'medium': 'asian', 'dark': 'african'}
SKIN_AGES = ['young', 'middleage', 'old']


def load_obj(path):
    V, VT, faces, groups = [], [], [], {}
    group = None
    for line in open(path):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '):
            VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f '):
            vs, ts = [], []
            for tok in line.split()[1:]:
                p = tok.split('/')
                vs.append(int(p[0]) - 1)
                ts.append(int(p[1]) - 1 if len(p) > 1 and p[1] else -1)
            faces.append((group, vs, ts))
            groups.setdefault(group, set()).update(vs)
    return np.array(V, np.float64), np.array(VT, np.float64), faces, groups


def load_target(path, n):
    d = np.zeros((n, 3), np.float64)
    with gzip.open(path, 'rt') as f:
        for line in f:
            p = line.split()
            if len(p) == 4:
                d[int(p[0])] = [float(p[1]), float(p[2]), float(p[3])]
    return d


def triangulate(face_sizes, face_verts, face_uvs):
    """Quads and triangles to triangles, keeping vertex and uv indices paired."""
    tris = []
    k = 0
    for s in face_sizes:
        s = int(s)
        vs = face_verts[k:k + s]
        ts = face_uvs[k:k + s]
        for i in range(1, s - 1):
            tris.append(((vs[0], ts[0]), (vs[i], ts[i]), (vs[i + 1], ts[i + 1])))
        k += s
    return tris


def split_vertices(tris):
    """One render vertex per (point, uv) pair. Returns the pairs and triangles as render indices."""
    index = {}
    pairs = []
    out = []
    for tri in tris:
        t = []
        for pair in tri:
            if pair not in index:
                index[pair] = len(pairs)
                pairs.append(pair)
            t.append(index[pair])
        out.append(t)
    return pairs, np.array(out, np.uint32)


def top4(weights):
    """A vertex's bone weights (dict bone -> weight) as the 4 largest, as bytes summing to 255."""
    items = sorted(((b, w) for b, w in weights.items() if w > 0), key=lambda kv: -kv[1])[:4]
    total = sum(w for _, w in items) or 1.0
    idx = [b for b, _ in items] + [0] * (4 - len(items))
    raw = [w / total * 255 for _, w in items] + [0] * (4 - len(items))
    q = [int(round(x)) for x in raw]
    q[0] += 255 - sum(q)
    return idx, q


class Pack:
    """header JSON + aligned typed arrays (read by src/world/people/assets.ts)."""

    def __init__(self):
        self.arrays = []

    def add(self, name, arr):
        arr = np.ascontiguousarray(arr)
        kind = {np.dtype('float32'): 'f32', np.dtype('uint32'): 'u32', np.dtype('uint16'): 'u16', np.dtype('int16'): 'i16', np.dtype('uint8'): 'u8'}[arr.dtype]
        self.arrays.append((name, kind, arr))
        return name

    def write(self, path, meta):
        body = bytearray()
        table = []
        for name, kind, arr in self.arrays:
            while len(body) % 4:
                body.append(0)
            table.append({'name': name, 'type': kind, 'offset': len(body), 'length': int(arr.size)})
            body += arr.tobytes()
        head = json.dumps({'meta': meta, 'arrays': table}, separators=(',', ':')).encode()
        head += b' ' * ((4 - (8 + len(head)) % 4) % 4)
        data = struct.pack('<4sI', b'NLP1', len(head)) + head + bytes(body)
        with gzip.open(path, 'wb', compresslevel=9) as f:
            f.write(data)
        return len(data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mpfb', required=True, help='an MPFB2 checkout')
    ap.add_argument('--ara3d', required=True, help='the ara3d-data package folder (with assets/)')
    ap.add_argument('--out', default=os.path.join(HERE, '..', '..', 'public', 'assets', 'people'))
    args = ap.parse_args()
    data = os.path.join(args.mpfb, 'src', 'mpfb', 'data')
    assets = os.path.join(args.ara3d, 'assets')
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)

    V, VT, faces, groups = load_obj(os.path.join(data, '3dobjs', 'base.obj'))
    n = len(V)
    print('base', n, 'points')

    # ---- Skeleton (MPFB's game engine rig: 53 bones) and weights ----
    rig = json.load(open(os.path.join(data, 'rigs', 'standard', 'rig.game_engine.json')))
    weights = json.load(open(os.path.join(data, 'rigs', 'standard', 'weights.game_engine.json')))['weights']
    names = []

    def visit(name):
        if name in names:
            return
        parent = rig[name]['parent']
        if parent:
            visit(parent)
        names.append(name)

    for name in sorted(rig):
        visit(name)
    bone_index = {b: i for i, b in enumerate(names)}

    def end_points(end):
        if end['strategy'] == 'CUBE':
            return sorted(groups[end['cube_name']])
        if end['strategy'] == 'MEAN':
            return list(end['vertex_indices'])
        raise SystemExit('unknown joint strategy ' + end['strategy'])

    bones = [{'name': b, 'parent': bone_index[rig[b]['parent']] if rig[b]['parent'] else -1,
              'head': end_points(rig[b]['head']), 'tail': end_points(rig[b]['tail'])} for b in names]
    vw = [dict() for _ in range(n)]
    for b, lst in weights.items():
        for vi, w in lst:
            if w > 0:
                vw[vi][bone_index[b]] = vw[vi].get(bone_index[b], 0) + w

    # ---- Body render mesh ----
    body_tris = []
    for g, vs, ts in faces:
        if g != 'body':
            continue
        for i in range(1, len(vs) - 1):
            body_tris.append(((vs[0], ts[0]), (vs[i], ts[i]), (vs[i + 1], ts[i + 1])))
    body_pairs, body_index = split_vertices(body_tris)
    print('body', len(body_pairs), 'render points', len(body_index), 'triangles')

    # ---- Parts that sit on the body ----
    parts = {}

    def proxy_part(key, file, material):
        m, a = read_pack(os.path.join(assets, 'proxies', file + '.pack'))
        refs = a['refs'].reshape(-1, 3)
        wts = a['weights'].reshape(-1, 3)
        offs = a['offsets'].reshape(-1, 3)
        uvs = a['uvs'].reshape(-1, 2)
        tris = triangulate(a['faceSizes'], a['faceVerts'], a['faceUVs'])
        pairs, index = split_vertices(tris)
        parts[key] = {
            'refs': np.array([refs[p] for p, _ in pairs]), 'weights': np.array([wts[p] for p, _ in pairs]),
            'offsets': np.array([offs[p] for p, _ in pairs]), 'uv': np.array([uvs[t] for _, t in pairs]),
            'index': index, 'scale': m['scale'], 'material': material,
        }

    for h in HAIR:
        proxy_part('hair-' + h, 'hair_' + h, 'hair')
    for sex in SEXES:
        proxy_part('brows-' + sex, 'eyebrows_' + BROWS[sex], 'brows')
        proxy_part('lashes-' + sex, 'eyelashes_' + LASHES[sex], 'lashes')
    proxy_part('eyes', 'eyes_high-poly', 'eyes')
    # Simpler bodies (about 1,600 points) for people further away. Same skin textures.
    proxy_part('body-low-male', 'body_male1591', 'skin')
    proxy_part('body-low-female', 'body_female1605', 'skin')

    # Hide coverings, cut from MakeHuman's clothing helpers, which follow every body shape.
    def helper_part(key, group, y_top, y_bottom, thickness, hem, max_x=9.0):
        ids = groups[group]
        # A little more than the band itself, so the game can cut both edges cleanly (src/world/people/person.ts).
        quads = [(vs, ts) for g, vs, ts in faces if g == group and all(
            y_bottom - 0.6 <= V[v][1] <= y_top + 0.6 and abs(V[v][0]) <= max_x for v in vs)]
        # Outward normals on the base shape, to sit just off the skin.
        normal = np.zeros((n, 3))
        for vs, _ in quads:
            p = V[vs]
            nrm = np.cross(p[2] - p[0], p[3] - p[1]) if len(vs) == 4 else np.cross(p[1] - p[0], p[2] - p[0])
            for v in vs:
                normal[v] += nrm
        centre = np.array([0.0, (y_top + y_bottom) / 2, V[list(ids)][:, 2].mean()])
        tris = []
        for vs, _ in quads:
            for i in range(1, len(vs) - 1):
                tris.append(((vs[0], 0), (vs[i], 0), (vs[i + 1], 0)))
        pairs, index = split_vertices(tris)
        pts = np.array([p for p, _ in pairs])
        nrm = normal[pts]
        out = V[pts] - centre
        flip = (nrm * out).sum(1) < 0
        nrm[flip] *= -1
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
        ang = np.arctan2(V[pts][:, 0], V[pts][:, 2])
        u = (ang / (2 * math.pi) + 0.5) * 3.0
        v = (y_top - V[pts][:, 1]) / (y_top - y_bottom)
        # The seam at the back: split points shared by both sides of it.
        parts[key] = {
            'refs': np.stack([pts, pts, pts], 1), 'weights': np.tile([1.0, 0.0, 0.0], (len(pts), 1)),
            'offsets': nrm * thickness, 'uv': np.stack([u, v], 1), 'index': index, 'scale': None,
            'material': 'hide', 'hem': hem,
        }
        fix_seam(parts[key])

    def fix_seam(part):
        """Triangles that wrap round from u=3 to u=0 get their own copies of the low-u points."""
        uv = part['uv']
        index = part['index']
        extra = {}
        new_uv = list(uv)
        rows = {k: list(part[k]) for k in ('refs', 'weights', 'offsets')}
        for t in range(len(index)):
            us = uv[index[t]][:, 0]
            if us.max() - us.min() > 1.5:
                for c in range(3):
                    i = index[t][c]
                    if uv[i][0] < 1.5:
                        if i not in extra:
                            extra[i] = len(new_uv)
                            new_uv.append(np.array([uv[i][0] + 3.0, uv[i][1]]))
                            for k in rows:
                                rows[k].append(part[k][i])
                        index[t][c] = extra[i]
        part['uv'] = np.array(new_uv)
        for k in rows:
            part[k] = np.array(rows[k])

    helper_part('hide-skirt', 'helper-skirt', 1.6, -2.4, 0.035, 'skirt')
    helper_part('hide-chest', 'helper-tights', 4.75, 3.05, 0.05, 'band', max_x=1.62)

    # ---- Points the game needs: the body, the joints, and everything the parts hang off ----
    needed = set(groups['body'])
    for b in bones:
        needed.update(b['head'])
        needed.update(b['tail'])
    for p in parts.values():
        needed.update(int(x) for x in np.unique(p['refs']))
        for s in p['scale'] or []:
            needed.update([s[0], s[1]])
    keep = np.array(sorted(needed))
    compact = {int(v): i for i, v in enumerate(keep)}
    print('kept', len(keep), 'of', n, 'points')
    cidx = np.vectorize(lambda v: compact[int(v)])

    # ---- Body shapes: the three races averaged (a neutral face), per sex and age; and thin/heavy ----
    tdir = os.path.join(data, 'targets', 'macrodetails')
    targets = []
    for sex in SEXES:
        for age in AGES:
            d = sum(load_target(os.path.join(tdir, f'{race}-{sex}-{age}.target.gz'), n) for race in RACES) / len(RACES)
            targets.append((f'{sex}-{age}', d))
            for w in ('minweight', 'maxweight'):
                targets.append((f'{sex}-{age}-{w}', load_target(os.path.join(tdir, f'universal-{sex}-{age}-averagemuscle-{w}.target.gz'), n)))

    pack = Pack()
    pack.add('base', (V[keep] * DM).astype(np.float32).ravel())
    tmeta = []
    for name, d in targets:
        d = d[keep] * DM
        scale = float(np.abs(d).max()) / 32767 or 1e-9
        pack.add('t:' + name, np.round(d / scale).astype(np.int16).ravel())
        tmeta.append({'name': name, 'scale': scale})

    pack.add('body:base', cidx(np.array([p for p, _ in body_pairs])).astype(np.uint16))
    pack.add('body:uv', VT[[t for _, t in body_pairs]].astype(np.float32).ravel())
    pack.add('body:index', body_index.astype(np.uint16).ravel())
    si, sw = zip(*(top4(vw[p]) for p, _ in body_pairs))
    pack.add('body:skinIndex', np.array(si, np.uint8).ravel())
    pack.add('body:skinWeight', np.array(sw, np.uint8).ravel())

    pmeta = {}
    for key, p in parts.items():
        refs = cidx(p['refs']).astype(np.uint16)
        pack.add(key + ':refs', refs.ravel())
        pack.add(key + ':weights', p['weights'].astype(np.float32).ravel())
        pack.add(key + ':offsets', (p['offsets'] * DM).astype(np.float32).ravel())
        pack.add(key + ':uv', p['uv'].astype(np.float32).ravel())
        pack.add(key + ':index', p['index'].astype(np.uint16).ravel())
        # Skin weights: blended from the points each vertex hangs off.
        si, sw = [], []
        for r, w in zip(p['refs'], p['weights']):
            mix = {}
            for vi, wi in zip(r, w):
                for b, bw in vw[int(vi)].items():
                    mix[b] = mix.get(b, 0) + bw * wi
            a, b = top4(mix)
            si.append(a)
            sw.append(b)
        pack.add(key + ':skinIndex', np.array(si, np.uint8).ravel())
        pack.add(key + ':skinWeight', np.array(sw, np.uint8).ravel())
        scale = [[compact[s[0]], compact[s[1]], s[2] * DM] for s in p['scale']] if p['scale'] else None
        pmeta[key] = {'material': p['material'], 'scale': scale, 'count': int(len(p['uv'])), 'hem': p.get('hem')}

    meta = {
        'version': 1,
        'points': int(len(keep)),
        'targets': tmeta,
        'bones': [{'name': b['name'], 'parent': b['parent'], 'head': [compact[v] for v in b['head']], 'tail': [compact[v] for v in b['tail']]} for b in bones],
        'body': {'count': len(body_pairs)},
        'parts': pmeta,
    }
    size = pack.write(os.path.join(out, 'people.nlp'), meta)
    print('people.nlp', size // 1024, 'KB raw,', os.path.getsize(os.path.join(out, 'people.nlp')) // 1024, 'KB gzipped')

    write_textures(assets, out)


def write_textures(assets, out):
    tex = os.path.join(assets, 'textures')
    families = {}
    for family, race in SKIN_FAMILIES.items():
        for age in SKIN_AGES:
            for sex in SEXES:
                im = Image.open(os.path.join(tex, f'skin_{age}_{race}_{sex}.jpg')).convert('RGB').resize((1024, 1024), Image.LANCZOS)
                name = f'skin-{family}-{age}-{sex}.jpg'
                im.save(os.path.join(out, name), quality=86, optimize=True)
                # The texture's typical skin colour, so the game can tint it to the exact tone chosen.
                a = np.asarray(im.resize((64, 64), Image.BOX)).reshape(-1, 3) / 255.0
                lum = a @ [0.2126, 0.7152, 0.0722]
                mid = a[(lum > np.percentile(lum, 35)) & (lum < np.percentile(lum, 80))]
                families[name] = [round(float(x), 4) for x in mid.mean(0)]
    for h in HAIR:
        im = Image.open(os.path.join(tex, f'hair_{h}.png')).convert('RGBA').resize((1024, 1024), Image.LANCZOS)
        a = np.asarray(im).astype(np.float64) / 255.0
        lum = a[..., :3] @ [0.2126, 0.7152, 0.0722]
        alpha = a[..., 3]
        mean = (lum * alpha).sum() / max(alpha.sum(), 1)
        # Grey, so the game can colour it: strands keep their light and dark, the average sits at 0.5.
        grey = np.clip(lum / max(mean, 1e-3) * 0.5, 0, 1)
        Image.fromarray(np.dstack([grey * 255, alpha * 255]).astype(np.uint8), 'LA').save(os.path.join(out, f'hair-{h}.png'), optimize=True)
    for sex in SEXES:
        for kind, src in (('brows', f"eyebrows_{BROWS[sex]}"), ('lashes', f"eyelashes_{LASHES[sex]}")):
            im = Image.open(os.path.join(tex, src + '.png')).convert('RGBA').resize((256, 256), Image.LANCZOS)
            a = np.asarray(im).astype(np.float64) / 255.0
            lum = a[..., :3] @ [0.2126, 0.7152, 0.0722]
            Image.fromarray(np.dstack([np.clip(lum * 1.4, 0, 1) * 255, a[..., 3] * 255]).astype(np.uint8), 'LA').save(os.path.join(out, f'{kind}-{sex}.png'), optimize=True)
    for c in EYE_COLOURS:
        # Kept with transparency: the clear front of the eye (the cornea) maps to a see-through spot.
        Image.open(os.path.join(tex, f'eyes_{c}.png')).convert('RGBA').resize((256, 256), Image.LANCZOS).save(os.path.join(out, f'eyes-{c}.png'), optimize=True)
    make_hide(out)
    json.dump({'skinTones': families}, open(os.path.join(out, 'textures.json'), 'w'), indent=1)
    print('textures written')


def make_hide(out, size=512):
    """Rawhide, made here: soft tan leather with gentle mottling, fine grain and soft folds round the body."""
    rng = np.random.default_rng(1729)

    def noise(sx, sy, octaves=4, falloff=0.5):
        acc = np.zeros((size, size))
        amp = 1.0
        total = 0.0
        for o in range(octaves):
            cx, cy = max(2, int(sx * 2 ** o)), max(2, int(sy * 2 ** o))
            g = np.pad(rng.standard_normal((cy, cx)), ((0, 1), (0, 1)), mode='wrap')
            im = Image.fromarray(((g - g.min()) / (np.ptp(g) + 1e-9) * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)
            acc += amp * (np.asarray(im) / 255.0 - 0.5)
            total += amp
            amp *= falloff
        return acc / total

    mottled = noise(3, 3)
    grain = noise(64, 64, 2)
    folds = noise(2, 9, 3)  # stretched across: soft horizontal folds
    base = np.array([0.40, 0.29, 0.19])
    shade = 1.0 + 0.3 * mottled + 0.05 * grain + 0.22 * folds
    colour = np.clip(base[None, None, :] * shade[..., None], 0, 1)
    worn = np.clip(noise(4, 4, 3) * 2.0 - 0.3, 0, 1)
    colour = colour * (1 - 0.22 * worn[..., None]) + np.array([0.55, 0.43, 0.3]) * 0.22 * worn[..., None]
    Image.fromarray((colour * 255).astype(np.uint8)).save(os.path.join(out, 'hide.jpg'), quality=88)
    height = 0.35 * mottled + 0.12 * grain + 0.6 * folds
    gy, gx = np.gradient(height)
    nrm = np.dstack([-gx * 10, -gy * 10, np.ones_like(gx)])
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    Image.fromarray(((nrm * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(out, 'hide-normal.jpg'), quality=90)


if __name__ == '__main__':
    main()
