import { describe, it, expect } from 'vitest';
import { loadParametricSync } from './ChamberLoader';
import { buildDisplayMesh, bumpField, displayRevealedIndices, DISPLAY_MESH_DEFAULTS } from './displayMesh';

const model = loadParametricSync('normal');

describe('表示用のなめらかなメッシュ（見た目だけ。計算用のメッシュは変えない）', () => {
  const m = model.mesh;
  const dm = buildDisplayMesh(m);
  const nV = m.positions.length / 3;

  it('三角形は 4 倍、心房ごとの範囲を保つ。元の頂点は先頭に同じ番号で並び、色の元は自分自身', () => {
    expect(dm.indices.length).toBe(m.indices.length * 4);
    expect(dm.parts.map((p) => p.chamber)).toEqual(m.parts!.map((p) => p.chamber));
    for (let v = 0; v < nV; v += 97) { expect(dm.srcA[v]).toBe(v); expect(dm.srcB[v]).toBe(v); }
    for (let v = nV; v < dm.srcA.length; v += 97) expect(dm.srcA[v]).not.toBe(dm.srcB[v]);
  });

  it('表示用の頂点は、計算用の表面から大きく離れない（平滑化と起伏で 1.5 mm 以内）', () => {
    let max = 0;
    for (let v = 0; v < dm.srcA.length; v += 13) {
      const a = dm.srcA[v], b = dm.srcB[v];
      const x = (m.positions[3 * a] + m.positions[3 * b]) / 2, y = (m.positions[3 * a + 1] + m.positions[3 * b + 1]) / 2, z = (m.positions[3 * a + 2] + m.positions[3 * b + 2]) / 2;
      max = Math.max(max, Math.hypot(dm.positions[3 * v] - x, dm.positions[3 * v + 1] - y, dm.positions[3 * v + 2] - z));
    }
    expect(max).toBeLessThan(1.5);
  });

  it('起伏は −1〜1（大きさは bumpMm で決まる）。同じ乱数なら毎回同じ形', () => {
    const f = bumpField(DISPLAY_MESH_DEFAULTS.bumpWavelengthMm, 3);
    for (let i = 0; i < 200; i++) { const x = f(i * 0.7, i * 1.3, -i); expect(Math.abs(x)).toBeLessThanOrEqual(1); }
    expect(buildDisplayMesh(m).positions).toEqual(dm.positions);
  });

  it('収集モード：計算用の頂点がすべて収集済みの三角形だけを見せる（未収集なら 0、全部なら全部）', () => {
    const part = dm.parts[0];
    expect(displayRevealedIndices(dm, new Uint8Array(nV), part).length).toBe(0);
    expect(displayRevealedIndices(dm, new Uint8Array(nV).fill(1), part).length).toBe(part.indexCount);
  });
});
