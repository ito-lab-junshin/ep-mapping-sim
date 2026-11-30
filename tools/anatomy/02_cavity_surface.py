import sys, json, numpy as np
from scipy import ndimage
from skimage import measure
src, out = sys.argv[1], sys.argv[2]
d = np.load(src); P, C, L = d['P'].astype(np.float64), d['C'], d['L']
H = 0.6  # voxel mm
lo = P.min(0) - 5; hi = P.max(0) + 5
shape = np.ceil((hi - lo) / H).astype(int) + 1
lab = np.zeros(shape, np.uint8)
# 四面体の頂点・重心・辺の中点・面の重心で塗る（壁は 1.1 mm 間隔の四面体なので十分に密）
T = P[C]  # (n,4,3)
samples = [T[:, i] for i in range(4)] + [T.mean(1)]
for a in range(4):
    for b in range(a + 1, 4): samples.append((T[:, a] + T[:, b]) / 2)
for a, b, c in [(0,1,2),(0,1,3),(0,2,3),(1,2,3)]: samples.append((T[:, a] + T[:, b] + T[:, c]) / 3)
for s in samples:
    ijk = np.round((s - lo) / H).astype(int)
    lab[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = np.maximum(lab[ijk[:, 0], ijk[:, 1], ijk[:, 2]], L)
occ = lab > 0
occ = ndimage.binary_closing(occ, iterations=2)
empty = ~occ
cc, n = ndimage.label(empty)
# 外：境界に触れる成分
border = set(np.unique(np.concatenate([cc[0].ravel(), cc[-1].ravel(), cc[:, 0].ravel(), cc[:, -1].ravel(), cc[:, :, 0].ravel(), cc[:, :, -1].ravel()])))
sizes = ndimage.sum(np.ones_like(cc), cc, index=np.arange(1, n + 1))
cav = [i + 1 for i in np.argsort(-sizes)[:12] if (i + 1) not in border and sizes[i] > 2000]
# 空洞ごとに隣の組織ラベル
labfill = ndimage.grey_dilation(lab, size=3)
info = {}
for c in cav:
    m = cc == c
    ring = ndimage.binary_dilation(m, iterations=2) & ~m
    vals, cnt = np.unique(labfill[ring], return_counts=True)
    info[c] = dict(zip(vals.tolist(), cnt.tolist())); 
    print('cavity', c, 'vox', int(m.sum()), 'mL', round(m.sum() * H**3 / 1000, 1), 'neighbors', sorted(info[c].items(), key=lambda x: -x[1])[:6])
def pick(label):
    return max(cav, key=lambda c: info[c].get(label, 0))
la, ra = pick(3), pick(4)
print('LA cavity', la, 'RA cavity', ra)
def centroid(mask): return lo + np.array(np.nonzero(mask)).mean(1) * H
def tetc(lbl): return P[C[L == lbl]].mean((0, 1))
cent = {'LA': centroid(cc == la), 'RA': centroid(cc == ra)}
for k, l in [('MV', 7), ('TV', 8), ('SVC', 16), ('IVC', 17), ('LAA', 11), ('LSPV', 12), ('LIPV', 13), ('RIPV', 14), ('RSPV', 15)]:
    cent[k] = tetc(l)
# アプリの座標系へ：+y = 頭側（IVC → SVC）、+x = 患者の左（RA → LA）、+z = 前（x × y）
y = cent['SVC'] - cent['IVC']; y /= np.linalg.norm(y)
x = cent['LA'] - cent['RA']; x -= y * x.dot(y); x /= np.linalg.norm(x)
z = np.cross(x, y)
R = np.stack([x, y, z])
print('MV ahead of LA (z):', R.dot(cent['MV'] - cent['LA'])[2], ' LSPV left:', R.dot(cent['LSPV'] - cent['LA'])[0], ' RSPV:', R.dot(cent['RSPV'] - cent['LA'])[0])
ORIENT_LA = np.array([24.0, 2.0, -8.0])
shift = ORIENT_LA - R.dot(cent['LA'])
def toApp(p): return (R @ np.asarray(p).T).T + shift
# 表面：なめらかにしたマスクの等値面（格子 2 mm 相当）
meshes = {}
planeLabels = {'LA': {14: 'mitral', 19: 'LSPV', 20: 'LIPV', 21: 'RIPV', 22: 'RSPV'}, 'RA': {15: 'tricuspid', 23: 'svc', 24: 'ivc'}}
for name, c in [('LA', la), ('RA', ra)]:
    m = (cc == c).astype(np.float32)
    f = ndimage.gaussian_filter(m, 1.2)
    step = 3  # 0.6 mm × 3 ≈ 1.8 mm
    verts, faces, normals, _ = measure.marching_cubes(f, 0.5, step_size=step, allow_degenerate=False)
    pw = lo + verts * H
    # 頂点のすぐ外（法線の逆向き = 外側へ 1.5 mm）の組織ラベル
    # 法線の向きを確かめる：外側へ 1.5 mm で組織（ラベル > 0）に当たる割合が多い向きを外とする
    def hit(sign):
        q = np.clip(np.round((pw + sign * normals * 1.5 - lo) / H).astype(int), 0, np.array(shape) - 1)
        return (lab[q[:, 0], q[:, 1], q[:, 2]] > 0).mean()
    sgn = 1 if hit(1) > hit(-1) else -1
    print(name, 'outward sign', sgn, round(hit(1), 3), round(hit(-1), 3))
    outward = sgn * normals
    near = np.zeros(len(pw), np.uint8)
    for dmm in (0.6, 1.2, 1.8, 2.4, 3.0):
        q = np.round((pw + outward * dmm - lo) / H).astype(int)
        q = np.clip(q, 0, np.array(shape) - 1)
        v = lab[q[:, 0], q[:, 1], q[:, 2]]
        near = np.where(near == 0, v, near)
    meshes[name] = dict(pos=toApp(pw), faces=faces, near=near)
    print(name, 'verts', len(pw), 'faces', len(faces), 'labels', np.unique(near, return_counts=True))
np.savez_compressed(out, **{f'{k}_{a}': v[a] for k, v in meshes.items() for a in v}, R=R, shift=shift,
    **{f'c_{k}': toApp(v) for k, v in cent.items()})
