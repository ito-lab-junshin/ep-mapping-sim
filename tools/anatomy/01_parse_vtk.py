import sys, numpy as np
src, out = sys.argv[1], sys.argv[2]
lines = open(src, 'r').read().split('\n')
def find(prefix):
    for i,l in enumerate(lines):
        if l.startswith(prefix): return i
pi = find('POINTS'); n = int(lines[pi].split()[1])
# points may be 3 per line or more; read tokens
def tokens(start, count):
    out=[]; i=start
    while len(out) < count:
        out.extend(lines[i].split()); i+=1
    return np.array(out[:count], dtype=float), i
P, _ = tokens(pi+1, 3*n); P = P.reshape(-1,3)
ci = find('CELLS'); nc = int(lines[ci].split()[1])
C = np.array(' '.join(lines[ci+1:ci+1+nc]).split(), dtype=np.int64).reshape(nc, -1)
ti = find('CELL_TYPES'); T = np.array(' '.join(lines[ti+1:ti+1+nc]).split(), dtype=np.int64)
di = find('CELL_DATA'); L, _ = tokens(di+3, nc); L = L.astype(np.int32)
print('points', P.shape, 'cells', C.shape, 'types', np.unique(T), 'labels', np.unique(L, return_counts=True))
np.savez_compressed(out, P=P.astype(np.float32), C=C[:,1:].astype(np.int32), L=L)
