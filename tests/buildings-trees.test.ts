import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { GeoBuilder } from '../src/buildings/builder';
import { tree, treeAt, treePlan } from '../src/buildings/trees';

describe('가로수 수종', () => {
  it('강변은 벚나무, 대로 구역은 플라타너스, 나머지는 은행나무가 많다', () => {
    expect(treePlan('riverside', 500, 0.1).species).toBe('cherry');
    expect(treePlan('apartment', 40, 0.1).species).toBe('cherry');
    expect(treePlan('core', 900, 0.1).species).toBe('plane');
    expect(treePlan('hillside', 900, 0.1).species).toBe('ginkgo');
    expect(treePlan('apartment', 900, 0.5).base).toBe('planter');
    expect(treePlan('sangga', 900, 0.5).base).toBe('grate');
  });

  it('도시 전체에 세 수종이 모두 나오고 같은 슬롯은 같은 나무를 낸다', () => {
    const trees = LAYOUT.slots.filter((s) => s.kind === 'tree');
    const counts = { ginkgo: 0, plane: 0, cherry: 0 };
    for (const s of trees) counts[treeAt(s).species]++;
    expect(counts.ginkgo).toBeGreaterThan(trees.length * 0.2);
    expect(counts.plane).toBeGreaterThan(trees.length * 0.1);
    expect(counts.cherry).toBeGreaterThan(trees.length * 0.05);
    const s = trees[0];
    if (!s) throw new Error('나무 슬롯 없음');
    const a = new GeoBuilder(0, 0);
    const b = new GeoBuilder(0, 0);
    tree(a, s);
    tree(b, s);
    expect(a.vertexCount).toBe(b.vertexCount);
    expect(a.vertexCount).toBeGreaterThan(0);
    const bare = new GeoBuilder(0, 0);
    tree(bare, s, { base: false });
    expect(bare.vertexCount).toBeGreaterThan(0);
    expect(bare.vertexCount).toBeLessThan(a.vertexCount);
  });
});
