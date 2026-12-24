import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pollPolicy } from './poll-policy';
test('1800/hour uses a 2500ms active cadence with detail headroom; idle slows down', () => {
  const p = pollPolicy(1800, 2500);
  assert.equal(p.base, 2500);
  assert.equal(p.primaryUsage, 1440);
  assert.ok(p.idleMs >= 10000);
  assert.ok(p.targetMs >= 2500 && p.targetMs < 3500);
  assert.ok(p.fallbackUsage <= 1800);
  assert.ok(p.fallbackUsage > p.primaryUsage);
});
test('configured minimum is preserved, including deployed 10-second override', () => {
  const p = pollPolicy(1800, 10000);
  assert.equal(p.base, 10000);
  assert.ok(p.targetMs >= 10000);
});
test('low quotas lengthen cadence rather than overspending', () => {
  for (const budget of [100, 500, 1800, 9000]) {
    const p = pollPolicy(budget, 250);
    assert.ok(p.primaryUsage <= budget);
    assert.ok(p.fallbackUsage <= budget);
    assert.ok(p.targetMs >= p.base);
    assert.ok(p.idleMs >= p.base);
    assert.ok(p.fallbackIdleMs >= p.idleMs);
  }
});
