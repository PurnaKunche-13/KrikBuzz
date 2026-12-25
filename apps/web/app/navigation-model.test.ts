import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MATCH_DAY,
  ACCOUNT_PAGES,
  COMMUNITY_FEATURES,
  FAN_FEATURES,
  destinationFor,
  destinationLabel,
  isActiveDestination,
} from './navigation-model';

test('feature destinations preserve group, direct selection and label', () => {
  for (const group of [
    { page: 'Community', items: COMMUNITY_FEATURES },
    { page: 'Fan zone', items: FAN_FEATURES },
  ] as const) {
    for (const feature of group.items) {
      const active = destinationFor(group.page, feature.section);
      assert.deepEqual(active, { page: group.page, section: feature.section });
      assert.equal(destinationLabel(active), feature.label);
      assert.equal(
        group.items.filter((item) =>
          isActiveDestination(active, group.page, item.section),
        ).length,
        1,
      );
    }
  }
});

test('default and invalid group destinations fall back to the first feature', () => {
  assert.deepEqual(destinationFor('Community'), { page: 'Community', section: 'post' });
  assert.deepEqual(destinationFor('Fan zone', 'chat'), {
    page: 'Fan zone',
    section: 'Stadium',
  });
  assert.deepEqual(destinationFor('Community', 'Quiz'), {
    page: 'Community',
    section: 'post',
  });
});

test('standalone navigation does not retain a feature selection', () => {
  for (const { page } of [...MATCH_DAY, ...ACCOUNT_PAGES]) {
    const active = destinationFor(page, 'club');
    assert.deepEqual(active, { page });
    assert.equal(destinationLabel(active), page);
    assert.equal(isActiveDestination(active, page), true);
    assert.equal(isActiveDestination(active, 'Community', 'club'), false);
  }
});
