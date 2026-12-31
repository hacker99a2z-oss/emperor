"""Turn the owner's static Solmara figurine GLB into a skinned GLB: a 16-bone body plus three hair bones and six
cape bones, so she can walk, draw a bow and have her hair and cape follow. The figurine is sculpted mid-stride
(right leg forward and crossed over the left, like a catwalk step: the right foot stands left of the left foot), so
the joints follow that pose, measured from the mesh, and the pose code turns bones from it.
Usage: bunx @gltf-transform/cli dequantize src.glb a.glb && bunx @gltf-transform/cli copy a.glb raw.glb
       python3 build_solmara.py raw.glb out.glb joints.json && bunx @gltf-transform/cli meshopt out.glb final.glb"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix, identity, diags
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'orc'))
from build_barbarian import load, acc, image_bytes, seg_dist

# name: (parent, head position): y up, facing +z, 1 unit tall, centred. Arm z is None: measured from the mesh.
J = {
    'Hips': (None, (0, .07, .05)), 'Spine': ('Hips', (0, .16, .05)), 'Chest': ('Spine', (0, .25, .0)),
    'Neck': ('Chest', (0, .355, .01)), 'Head': ('Neck', (0, .395, .02)),
    'RArm': ('Chest', (-.095, .325, None)), 'RFore': ('RArm', (-.15, .185, None)), 'RHand': ('RFore', (-.2, .075, None)),
    'LArm': ('Chest', (.085, .325, None)), 'LFore': ('LArm', (.15, .165, None)), 'LHand': ('LFore', (.19, .065, None)),
    # Legs: each joint is the middle of the leg's own slice at that height (the sculpt's legs cross below the knee).
    'RLeg': ('Hips', (-.05, .05, .09)), 'RKnee': ('RLeg', (-.01, -.2, .14)), 'RFoot': ('RKnee', (.038, -.41, .185)),
    'LLeg': ('Hips', (.055, .05, .06)), 'LKnee': ('LLeg', (.01, -.2, -.05)), 'LFoot': ('LKnee', (-.032, -.41, -.058)),
    'Hair1': ('Head', (.03, .40, -.06)), 'Hair2': ('Hair1', (.08, .33, -.09)), 'Hair3': ('Hair2', (.13, .27, -.10)),
    'CapeL1': ('Hips', (.09, .1, -.02)), 'CapeL2': ('CapeL1', (.15, -.17, -.05)),
    'CapeR1': ('Hips', (-.09, .1, -.02)), 'CapeR2': ('CapeR1', (-.15, -.17, -.05)),
    'CapeB1': ('Hips', (0, .1, -.08)), 'CapeB2': ('CapeB1', (0, -.17, -.14)),
}
TAIL = {'Head': (0, .5, .02), 'RHand': (-.225, .01, None), 'LHand': (.21, .0, None),
        'RFoot': (.057, -.47, .26), 'LFoot': (-.031, -.47, .0), 'Hair3': (.17, .21, -.10),
        'CapeL2': (.22, -.42, -.08), 'CapeR2': (-.22, -.42, -.08), 'CapeB2': (0, -.42, -.2)}
NAMES = list(J)
CHILD = {'Hips': 'Spine', 'Spine': 'Chest', 'Chest': 'Neck', 'Neck': 'Head', 'RArm': 'RFore', 'RFore': 'RHand', 'LArm': 'LFore', 'LFore': 'LHand',
         'RLeg': 'RKnee', 'RKnee': 'RFoot', 'LLeg': 'LKnee', 'LKnee': 'LFoot', 'Hair1': 'Hair2', 'Hair2': 'Hair3',
         'CapeL1': 'CapeL2', 'CapeR1': 'CapeR2', 'CapeB1': 'CapeB2'}
SMOOTH = 10
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

def arm_line(y):
    """How far out from the spine an arm starts at height y: the arms hang clear of the body."""
    return np.where(y < .18, .1 + (.18 - y) * .35, .1 - (y - .18) * .2)

def build(src):
    j, b = load(src); prim = j['meshes'][0]['primitives'][0]
    pos = acc(j, b, prim['attributes']['POSITION']).astype(float) * .5; nor = acc(j, b, prim['attributes']['NORMAL']).astype(float)
    uv = acc(j, b, prim['attributes']['TEXCOORD_0']); idx = acc(j, b, prim['indices']).reshape(-1, 3).astype(int)
    q = np.round(pos * 1e5).astype(np.int64)
    u, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.ravel(); W = u / 1e5
    tw = inv[idx]; nW = len(W); x, y, z = W.T
    e = np.concatenate([tw[:, [0, 1]], tw[:, [1, 2]], tw[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(nW, nW)).tocsr(); A.data[:] = 1
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    tex = np.asarray(Image.open(io.BytesIO(image_bytes(j, b, 0))).convert('RGB')).astype(float); th, tw_ = tex.shape[:2]
    first = np.zeros(nW, int); first[inv] = np.arange(len(inv))
    r, g, bl = tex[np.clip((uv[first, 1] % 1 * th).astype(int), 0, th - 1), np.clip((uv[first, 0] % 1 * tw_).astype(int), 0, tw_ - 1)].T
    vote = lambda m, n=3: (lambda v: [v := (A @ v + v) / (deg + 1) for _ in range(n)][-1] > .5)(m.astype(float))
    red = vote((r > 1.9 * g) & (r > 70) & (bl < r * .5))
    hair = vote((r > 120) & (g > .55 * r) & (g < .85 * r) & (bl < .62 * r) & (y > .17), 4)
    arm = ~hair & (abs(x) > arm_line(y)) & (y > -.03) & (y < .37) & ~(red & (abs(x) < .16))
    leg = ~red & ~arm & ~hair & (y < .06)
    cape = red & (y < .2) & ~arm
    torso = ~(arm | leg | cape | hair)
    # Arm joints sit in the middle of the arm's own thickness.
    heads, tails = {}, {}
    def depth(p, side):
        if p[2] is not None: return np.array(p, float)
        for reach in (.03, .05, .08):
            near = arm & (np.sign(x) == side) & (np.hypot(x - p[0], y - p[1]) < reach)
            if near.any(): break
        return np.array([p[0], p[1], np.median(z[near])])
    for n in NAMES: heads[n] = depth(J[n][1], np.sign(J[n][1][0]))
    for n in NAMES: tails[n] = depth(TAIL[n], np.sign(TAIL[n][0])) if n in TAIL else heads[CHILD[n]]
    wts = np.zeros((nW, len(NAMES))); I = NAMES.index
    def nearest(mask, names, radius=None):
        cost = np.stack([seg_dist(W[mask], heads[n], tails[n]) / (radius or {}).get(n, 1) for n in names], 1)
        wts[np.flatnonzero(mask), [I(names[k]) for k in cost.argmin(1)]] = 1
    for s, side in (('R', x < 0), ('L', x > 0)): nearest(arm & side, [s + 'Arm', s + 'Fore', s + 'Hand'])
    nearest(leg, ['RLeg', 'RKnee', 'RFoot', 'LLeg', 'LKnee', 'LFoot'])
    nearest(torso & (y <= .385), ['Hips', 'Spine', 'Chest', 'Neck'])
    nearest(torso & (y > .385), ['Head'])
    # Hair: the crown and the locks framing the face stay on the head; the mane behind bends along its chain.
    away = np.linalg.norm(W - np.array([0, .43, 0]), axis=1)
    along = np.clip(((W - heads['Hair1']) @ (tails['Hair3'] - heads['Hair1'])) / np.sum((tails['Hair3'] - heads['Hair1']) ** 2), 0, 1)
    loose = smooth(.07, .13, away) * hair
    stops = [0, .33, .66]
    for k, n in enumerate(['Hair1', 'Hair2', 'Hair3']):
        up = smooth(stops[k] - .2, stops[k] + .13, along); down = 1 - smooth(stops[k + 1] - .2, stops[k + 1] + .13, along) if k < 2 else 1
        wts[:, I(n)] = loose * up * down
    wts[:, I('Head')] += hair * (1 - wts[:, [I('Hair1'), I('Hair2'), I('Hair3')]].sum(1))
    # Cape and skirt: hung from the hips, swinging more the lower they hang; left, right and back panels.
    chains = [('CapeL1', 'CapeL2'), ('CapeR1', 'CapeR2'), ('CapeB1', 'CapeB2')]
    near = np.stack([np.minimum(seg_dist(W, heads[a], heads[c]), seg_dist(W, heads[c], tails[c])) for a, c in chains], 1)
    share = np.exp(-near / .05); share /= share.sum(1, keepdims=True)
    hang = smooth(.13, -.03, y); low = smooth(-.08, -.26, y)
    for k, (a, c) in enumerate(chains):
        wts[:, I(a)] = cape * share[:, k] * hang * (1 - low); wts[:, I(c)] = cape * share[:, k] * hang * low
    wts[:, I('Hips')] += cape * (1 - hang)
    M = (identity(nW) * .5 + diags(.5 / deg) @ A).tocsr()
    for _ in range(SMOOTH): wts = M @ wts
    order = np.argsort(-wts, 1)[:, :4]
    top = np.take_along_axis(wts, order, 1); top /= top.sum(1, keepdims=True)
    print({k: int(v.sum()) for k, v in dict(red=red, hair=hair, arm=arm, leg=leg, cape=cape, torso=torso).items()})
    body = dict(pos=pos, uv=uv, nor=nor, idx=idx, joints=order[inv], weights=top[inv])
    return body, heads, tails, image_bytes(j, b, 0)

def write(body, heads, image, out):
    lift = np.array([0, -body['pos'][:, 1].min(), 0])
    chunks, views, accs = [], [], []
    def add(arr, ctype, typ, target=None, minmax=False):
        data = arr.tobytes(); offset = sum(len(c) for c in chunks)
        chunks.append(data + b'\0' * (-len(data) % 4))
        view = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(data)}
        if target: view['target'] = target
        views.append(view)
        a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(arr), 'type': typ}
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    f32 = lambda a: np.ascontiguousarray(a, '<f4')
    attr = {'POSITION': add(f32(body['pos'] + lift), 5126, 'VEC3', 34962, True), 'NORMAL': add(f32(body['nor']), 5126, 'VEC3', 34962),
            'TEXCOORD_0': add(f32(body['uv']), 5126, 'VEC2', 34962),
            'JOINTS_0': add(np.ascontiguousarray(body['joints'], '<u2'), 5123, 'VEC4', 34962), 'WEIGHTS_0': add(f32(body['weights']), 5126, 'VEC4', 34962)}
    indices = add(np.ascontiguousarray(body['idx'].ravel(), '<u4'), 5125, 'SCALAR', 34963)
    ibm = np.tile(np.eye(4, dtype='<f4'), (len(NAMES), 1, 1))
    for i, n in enumerate(NAMES): ibm[i, 3, :3] = -(heads[n] + lift)
    ibm_acc = add(ibm.reshape(-1, 16), 5126, 'MAT4')
    offset = sum(len(c) for c in chunks); chunks.append(image + b'\0' * (-len(image) % 4))
    views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(image)})
    nodes = [{'name': 'Solmara', 'children': [1, 2]}, {'name': 'SolmaraBody', 'mesh': 0, 'skin': 0}]
    start = len(nodes)
    for n in NAMES:
        par = J[n][0]; p = heads[n] + lift - (heads[par] + lift if par else 0)
        nodes.append({'name': n, 'translation': [float(v) for v in p]})
    for i, n in enumerate(NAMES):
        par = J[n][0]
        if par: nodes[start + NAMES.index(par)].setdefault('children', []).append(start + i)
    gltf = {'asset': {'version': '2.0', 'generator': 'build_solmara.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': nodes,
            'meshes': [{'name': 'SolmaraBody', 'primitives': [{'attributes': attr, 'indices': indices, 'material': 0}]}],
            'skins': [{'joints': [start + i for i in range(len(NAMES))], 'inverseBindMatrices': ibm_acc, 'skeleton': start}],
            'materials': [{'name': 'Solmara', 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'roughnessFactor': .8, 'metallicFactor': 0}}],
            'textures': [{'extensions': {'EXT_texture_webp': {'source': 0}}}],
            'images': [{'bufferView': len(views) - 1, 'mimeType': 'image/webp'}], 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'],
            'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': sum(len(c) for c in chunks)}]}
    js = json.dumps(gltf, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    binary = b''.join(chunks)
    with open(out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binary)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(binary), 0x004E4942)); f.write(binary)
    return lift

if __name__ == '__main__':
    body, heads, tails, image = build(sys.argv[1]); lift = write(body, heads, image, sys.argv[2])
    rnd = lambda v: [round(float(c), 4) for c in v]
    joints = {n: {'parent': J[n][0], 'head': rnd(heads[n] + lift), 'tail': rnd(tails[n] + lift)} for n in NAMES}
    json.dump(joints, open(sys.argv[3], 'w'), indent=0)
    print('vertices', len(body['pos']), 'triangles', len(body['idx']))
