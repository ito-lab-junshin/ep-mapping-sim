import sys, json, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
src, out = sys.argv[1], sys.argv[2]
d = np.load(src)
CS_SEPTAL_MM = 18
CS_RADIUS_MM = 4.0
PLANES = {'LA': {7, 12, 13, 14, 15}, 'RA': {8, 16, 17}}
res = {}
def clean(pos, faces):
    # 最大の連結成分だけ残し、使われない頂点を詰める
    n = len(pos)
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    g = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n))
    k, lab = connected_components(g, directed=False)
    big = np.bincount(lab[faces[:, 0]]).argmax()
    faces = faces[lab[faces[:, 0]] == big]
    used = np.unique(faces); remap = -np.ones(n, int); remap[used] = np.arange(len(used))
    return pos[used], remap[faces], used
def boundary_loops(faces):
    from collections import Counter, defaultdict
    cnt = Counter(tuple(sorted(e)) for f in faces for e in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])])
    b = [e for e, c in cnt.items() if c == 1]
    adj = defaultdict(list)
    for a, c in b: adj[a].append(c); adj[c].append(a)
    seen, loops = set(), []
    for v in adj:
        if v in seen: continue
        stack, comp = [v], []
        while stack:
            x = stack.pop()
            if x in seen: continue
            seen.add(x); comp.append(x); stack.extend(adj[x])
        loops.append(comp)
    return loops
for ch in ['LA', 'RA']:
    pos, faces, near = d[f'{ch}_pos'], d[f'{ch}_faces'], d[f'{ch}_near']
    plane = np.isin(near, list(PLANES[ch]))
    keep = plane[faces].sum(1) < 2
    faces = faces[keep]
    extra = {}
    if ch == 'RA':
        # CS 口（このデータには CS がない）：三尖弁輪の口と IVC の口の間（IVC 寄り 55 %）から中隔側（+x）へ CS_SEPTAL_MM ずらした点に
        # 最も近い頂点のまわり（半径 5 mm）を開ける。三尖弁輪の中隔側の後ろ・Eustachian 稜の前（仮定値）
        tmp_pos, tmp_faces, tmp_used = clean(pos, faces)
        loops0 = boundary_loops(tmp_faces)
        cent = [tmp_pos[l].mean(0) for l in loops0]
        size = [len(l) for l in loops0]
        tv = cent[int(np.argmax(size))]
        ivc = min((c for i, c in enumerate(cent) if i != int(np.argmax(size))), key=lambda c: c[1])
        target = tv * 0.35 + ivc * 0.65 + np.array([CS_SEPTAL_MM, 0, 0])
        v0 = int(np.argmin(np.linalg.norm(pos - target, axis=1)))
        hole = np.linalg.norm(pos - pos[v0], axis=1) < CS_RADIUS_MM
        faces = faces[hole[faces].sum(1) < 1]
        extra['csOsCenter'] = pos[v0].tolist()
    pos2, faces2, used = clean(pos, faces)
    near2 = near[used]
    loops = boundary_loops(faces2)
    print(ch, 'verts', len(pos2), 'faces', len(faces2), 'loops', sorted(len(l) for l in loops))
    res[ch] = dict(positions=pos2.astype(float).round(4).ravel().tolist(), indices=faces2.astype(int).ravel().tolist(),
                   laa=[int(i) for i in np.nonzero(near2 == 11)[0]] if ch == 'LA' else [], **extra)
json.dump(res, open(out, 'w'))
