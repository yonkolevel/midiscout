import { expect, it } from 'vitest';
import { retainedGroupScope } from './exportScope';

it('deduplicates retained raw membership and discloses missing history', () => {
  expect(retainedGroupScope([{ messageIds: [1, 2, 3] }, { messageIds: [2, 3] }], new Set([1, 2, 3])))
    .toEqual({ ids: [1, 2, 3], groupCount: 2, incomplete: false });
  expect(retainedGroupScope([{ messageIds: [1, 2, 3] }], new Set([2, 3])))
    .toEqual({ ids: [2, 3], groupCount: 1, incomplete: true });
  expect(retainedGroupScope([{ messageIds: [1] }], new Set()))
    .toEqual({ ids: [], groupCount: 1, incomplete: true });
  expect(retainedGroupScope([], new Set([1])))
    .toEqual({ ids: [], groupCount: 0, incomplete: false });
});
