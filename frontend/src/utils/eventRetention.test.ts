import { expect, it } from 'vitest';
import { reduceEventSamples } from './eventRetention';

it('preserves first, last, and observed extrema across repeated reductions', () => {
  let points = [{ timestamp: 0, value: 64 }];
  for (let i = 1; i <= 12000; i++) {
    points = reduceEventSamples([...points, { timestamp: i, value: i === 1 ? 1 : i === 3 ? 127 : i === 12000 ? 42 : 64 }]);
    expect(points.length).toBeLessThanOrEqual(100);
  }
  expect(points[0]).toEqual({ timestamp: 0, value: 64 });
  expect(points.at(-1)).toEqual({ timestamp: 12000, value: 42 });
  expect(points).toContainEqual({ timestamp: 1, value: 1 });
  expect(points).toContainEqual({ timestamp: 3, value: 127 });
});

it('handles empty, short and oversized snapshots without mutating the input', () => {
  expect(reduceEventSamples([])).toEqual([]);
  const short = [{ timestamp: 0, value: 64 }, { timestamp: 0, value: 64 }];
  expect(reduceEventSamples(short)).toEqual(short);
  const snapshot = Array.from({ length: 6000 }, (_, i) => ({ timestamp: i, value: i % 128 }));
  const result = reduceEventSamples(snapshot);
  expect(snapshot).toHaveLength(6000);
  expect(result.length).toBeLessThanOrEqual(100);
  expect(result[0]).toEqual({ timestamp: 0, value: 0 });
  expect(result.at(-1)).toEqual({ timestamp: 5999, value: 111 });
  expect(result).toContainEqual({ timestamp: 127, value: 127 });
});
