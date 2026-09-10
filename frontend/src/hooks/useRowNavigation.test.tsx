import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import MessagesTable from '../components/MessagesTable';
import GroupedEventsTable from '../components/events/GroupedEventsTable';
import { MessageType } from '../types';
import { GroupedEvent } from '../types/events';

const message = (id: number) => ({ ID: id, Type: MessageType.NoteOn, Note: 60 + id, Velocity: 100, Channel: 1, DeviceID: 'Keyboard' });
const group = (id: number): GroupedEvent => ({ id: `group-${id}`, eventType: 'Note', note: 60 + id, state: 'completed', startTime: id, endTime: id + 1, duration: 1, channel: 1, deviceId: 'Keyboard', startValue: 100, peakValue: 100, minValue: 100, messageIds: [id], dataPoints: [] });

function Tables({ kind, ids }: { kind: 'Messages' | 'Events'; ids: number[] }) {
  const [messages, setMessages] = useState<number[]>([]);
  const [events, setEvents] = useState<string[]>([]);
  const [inspected, setInspected] = useState('');
  return <>
    <output aria-label="Inspected identity">{inspected}</output>
    {kind === 'Messages'
      ? <MessagesTable messages={ids.map(message)} selectedIds={messages} onSelectionChange={setMessages} onRowDoubleClick={(row) => setInspected(String(row.ID))} />
      : <GroupedEventsTable events={ids.map(group)} selectedIds={events} onSelectionChange={setEvents} onRowDoubleClick={(row) => setInspected(row.id)} />}
  </>;
}

afterEach(cleanup);

it.each(['Messages', 'Events'] as const)('%s rows navigate, inspect, toggle and range-select in displayed order while retaining identity under traffic', (kind) => {
  const { rerender } = render(<Tables kind={kind} ids={[1, 2, 3, 4]} />);
  const rows = () => within(screen.getByRole('grid', { name: kind })).getAllByRole('row').filter((row) => row.hasAttribute('aria-selected'));
  expect(rows().filter((row) => row.tabIndex === 0)).toHaveLength(1);
  fireEvent.click(rows()[0]);
  expect(rows()[0]).toHaveFocus();
  expect(rows()[0]).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(rows()[0], { key: 'ArrowDown' });
  expect(rows()[1]).toHaveFocus();
  expect(rows()[0]).toHaveAttribute('aria-selected', 'false');
  fireEvent.keyDown(rows()[1], { key: 'ArrowDown', shiftKey: true });
  expect(rows()[1]).toHaveAttribute('aria-selected', 'true');
  expect(rows()[2]).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(rows()[2], { key: 'Enter' });
  expect(screen.getByLabelText('Inspected identity')).toHaveTextContent(kind === 'Messages' ? '2' : 'group-2');
  fireEvent.click(rows()[0], { metaKey: true });
  fireEvent.click(rows()[1], { ctrlKey: true });
  expect(rows().map((row) => row.getAttribute('aria-selected'))).toEqual(['true', 'false', 'true', 'false']);
  fireEvent.click(rows()[3], { shiftKey: true });
  expect(rows().map((row) => row.getAttribute('aria-selected'))).toEqual(['false', 'true', 'true', 'true']);
  const focused = document.activeElement;
  rerender(<Tables kind={kind} ids={[1, 2, 3, 4, 5]} />);
  expect(document.activeElement).toBe(focused);
  expect(rows()[0]).toHaveAttribute('aria-selected', 'false');
  expect(rows()[4]).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(rows()[4], { key: ' ', ctrlKey: true });
  expect(rows()[4]).toHaveAttribute('aria-selected', 'false');
  fireEvent.keyDown(rows()[4], { key: 'a', ctrlKey: true });
  expect(rows().every((row) => row.getAttribute('aria-selected') === 'true')).toBe(true);
});

it('Events expansion controls use native Space/Enter without inspecting or selecting rows', async () => {
  const user = userEvent.setup();
  render(<Tables kind="Events" ids={[1]} />);
  const expand = screen.getByRole('button', { name: 'Expand event details' });
  expand.focus();
  await user.keyboard(' ');
  expect(expand).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('#1')).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(expand).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('#1')).not.toBeInTheDocument();
  expect(screen.getByRole('row', { selected: false })).toBeInTheDocument();
  expect(screen.getByLabelText('Inspected identity')).toBeEmptyDOMElement();
});

it.each(['Messages', 'Events'] as const)('%s sorting controls are keyboard reachable and range selection follows the current sort', async (kind) => {
  const user = userEvent.setup();
  render(<Tables kind={kind} ids={[1, 2, 3]} />);
  const header = screen.getByRole('columnheader', { name: kind === 'Messages' ? 'ID' : 'Duration' });
  const sort = within(header).getByRole('button');
  sort.focus();
  await user.keyboard('{Enter}');
  expect(header).toHaveAttribute('aria-sort', kind === 'Messages' ? 'ascending' : 'descending');
  await user.keyboard(' ');
  expect(header).toHaveAttribute('aria-sort', kind === 'Messages' ? 'descending' : 'ascending');
  const rows = within(screen.getByRole('grid')).getAllByRole('row').filter((row) => row.hasAttribute('aria-selected'));
  fireEvent.click(rows[0]);
  fireEvent.click(rows[2], { shiftKey: true });
  expect(rows.every((row) => row.getAttribute('aria-selected') === 'true')).toBe(true);
});

it.each(['Messages', 'Events'] as const)('%s rows ignore composition and prevented key events', (kind) => {
  render(<Tables kind={kind} ids={[1, 2]} />);
  const rows = screen.getAllByRole('row').filter((row) => row.hasAttribute('aria-selected'));
  fireEvent.click(rows[0]);
  for (const key of ['ArrowDown', 'Enter', ' ', 'a']) {
    fireEvent.keyDown(rows[0], { key, isComposing: true, ctrlKey: true });
    const event = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true });
    event.preventDefault();
    fireEvent(rows[0], event);
  }
  expect(rows[0]).toHaveFocus();
  expect(rows[0]).toHaveAttribute('aria-selected', 'true');
  expect(rows[1]).toHaveAttribute('aria-selected', 'false');
  expect(screen.getByLabelText('Inspected identity')).toBeEmptyDOMElement();
});
