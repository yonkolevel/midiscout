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

it('discloses reduced correlation history even when every supplied member is retained', () => {
  const group = { messageIds: [7001, 7002], membersComplete: false, messageCount: 7002 };
  expect(retainedGroupScope([group], new Set([7001, 7002])))
    .toEqual({ ids: [7001, 7002], groupCount: 1, incomplete: true });
});
