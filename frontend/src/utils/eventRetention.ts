import { DataPoint } from '../types/events';

export const MAX_EVENT_SAMPLES = 100;
// Matches the backend's default raw history; no retained raw member is omitted.
export const MAX_EVENT_MESSAGE_IDS = 5000;

// Same reduction policy as EventStore: keep chronological observation order,
// both endpoints and real global extrema samples (not synthesized points).
export function reduceEventSamples(points: DataPoint[]): DataPoint[] {
  while (points.length > MAX_EVENT_SAMPLES) {
    let minIndex = 0;
    let maxIndex = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i].value < points[minIndex].value) minIndex = i;
      if (points[i].value > points[maxIndex].value) maxIndex = i;
    }
    points = points.filter((_, i) => i % 2 === 0 || i === minIndex || i === maxIndex || i === points.length - 1);
  }
  return points;
}
