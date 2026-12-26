import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_SPECS,
  MATRIX_CAPACITY_BY_DEPTH,
  MATRIX_DEPTH,
  MATRIX_WIDTH,
  resolveCuratorChain,
} from './mlm';

describe('3x5 Matrix MLM Core Rules', () => {
  it('enforces 3x5 matrix dimensions (3 -> 9 -> 27 -> 81 -> 243)', () => {
    assert.equal(MATRIX_WIDTH, 3);
    assert.equal(MATRIX_DEPTH, 5);
    assert.deepEqual(MATRIX_CAPACITY_BY_DEPTH, [3, 9, 27, 81, 243]);
  });

  it('has exact level prices in UZS', () => {
    assert.equal(LEVEL_SPECS[1].priceUzs, 200_000);
    assert.equal(LEVEL_SPECS[2].priceUzs, 300_000);
    assert.equal(LEVEL_SPECS[3].priceUzs, 1_300_000);
    assert.equal(LEVEL_SPECS[4].priceUzs, 17_000_000);
    assert.equal(LEVEL_SPECS[5].priceUzs, 70_000_000);
  });

  it('routes 1..5 level payouts to exact upline curators when chain is deep enough', () => {
    // Chain: admin (1) <- u2 <- u3 <- u4 <- u5 <- u6 <- u7
    const parents: Record<string, string | null> = {
      '1': null,
      '2': '1',
      '3': '2',
      '4': '3',
      '5': '4',
      '6': '5',
      '7': '6',
    };
    const getParent = (id: string) => parents[id] ?? null;

    const l1 = resolveCuratorChain('7', 1, getParent, '1');
    assert.equal(l1.recipientId, '6');
    assert.equal(l1.routedToAdmin, false);

    const l2 = resolveCuratorChain('7', 2, getParent, '1');
    assert.equal(l2.recipientId, '5');
    assert.equal(l2.routedToAdmin, false);

    const l3 = resolveCuratorChain('7', 3, getParent, '1');
    assert.equal(l3.recipientId, '4');
    assert.equal(l3.routedToAdmin, false);

    const l4 = resolveCuratorChain('7', 4, getParent, '1');
    assert.equal(l4.recipientId, '3');
    assert.equal(l4.routedToAdmin, false);

    const l5 = resolveCuratorChain('7', 5, getParent, '1');
    assert.equal(l5.recipientId, '2');
    assert.equal(l5.routedToAdmin, false);
  });

  it('routes payout automatically to Root Admin when upline chain ends early', () => {
    // Chain: admin (1) <- u2 <- u3
    const parents: Record<string, string | null> = {
      '1': null,
      '2': '1',
      '3': '2',
    };
    const getParent = (id: string) => parents[id] ?? null;

    // Level 1 from u3 -> u2
    const l1 = resolveCuratorChain('3', 1, getParent, '1');
    assert.equal(l1.recipientId, '2');
    assert.equal(l1.routedToAdmin, false);

    // Level 2 from u3 -> u1 (Root Admin)
    const l2 = resolveCuratorChain('3', 2, getParent, '1');
    assert.equal(l2.recipientId, '1');
    assert.equal(l2.routedToAdmin, true);

    // Level 3, 4, 5 from u3 -> chain ends at u1 -> automatically Root Admin
    for (const lvl of [3, 4, 5]) {
      const res = resolveCuratorChain('3', lvl, getParent, '1');
      assert.equal(res.recipientId, '1');
      assert.equal(res.routedToAdmin, true);
    }
  });

  it('rejects out-of-range levels', () => {
    assert.throws(() => resolveCuratorChain('2', 0, () => null, '1'));
    assert.throws(() => resolveCuratorChain('2', 6, () => null, '1'));
  });
});
