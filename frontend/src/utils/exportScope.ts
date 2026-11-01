import { GroupedEvent } from '../types/events';

export type ExportScope = 'all' | 'filtered' | 'selected';
export interface RetainedExportScope {
  ids: number[];
  groupCount?: number;
  incomplete?: boolean;
}

// A visible group includes every retained raw member, not just the raw type filter.
export function retainedGroupScope(groups: Pick<GroupedEvent, 'messageIds' | 'membersComplete'>[], retained: Set<number>): RetainedExportScope {
  const ids = new Set<number>();
  let incomplete = false;
  for (const group of groups) {
    if (group.membersComplete === false) incomplete = true;
    for (const id of group.messageIds) {
      if (retained.has(id)) ids.add(id);
      else incomplete = true;
    }
  }
  return { ids: [...ids], groupCount: groups.length, incomplete };
}
