import React, { useMemo, useId } from 'react';
import { DataPoint } from '../../types/events';

interface EventHeatBarProps {
  dataPoints: DataPoint[];
  peakValue: number;
  width?: number;
  height?: number;
}

export const EventHeatBar: React.FC<EventHeatBarProps> = ({
  dataPoints,
  peakValue,
  width = 120,
  height = 4,
}) => {
  const gradientId = useId();

  const gradientStops = useMemo(() => {
    if (dataPoints.length < 2) return [];

    const minTime = dataPoints[0].timestamp;
    const maxTime = dataPoints[dataPoints.length - 1].timestamp;
    const timeRange = maxTime - minTime || 1;

    return dataPoints.map((p) => ({
      offset: `${((p.timestamp - minTime) / timeRange) * 100}%`,
      // Intensity is value / peak, clamped to 0-1
      intensity: peakValue > 0 ? Math.min(p.value / peakValue, 1) : 0,
    }));
  }, [dataPoints, peakValue]);

  if (dataPoints.length < 2) {
    // Show a solid color for single data point
    if (dataPoints.length === 1) {
      const intensity = peakValue > 0 ? Math.min(dataPoints[0].value / peakValue, 1) : 0;
      return (
        <svg width={width} height={height}>
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={height / 2}
            fill={`hsl(${120 - intensity * 120}, 80%, 50%)`}
            opacity={0.3 + intensity * 0.7}
          />
        </svg>
      );
    }
    return <div style={{ width, height }} className="bg-base-200 rounded-full" />;
  }

  return (
    <svg width={width} height={height}>
      <defs>
        <linearGradient id={gradientId}>
          {gradientStops.map((stop, i) => (
            <stop
              key={i}
              offset={stop.offset}
              // Green (120) to Red (0) based on intensity
              stopColor={`hsl(${120 - stop.intensity * 120}, 80%, 50%)`}
              stopOpacity={0.3 + stop.intensity * 0.7}
            />
          ))}
        </linearGradient>
      </defs>
      <rect
        x={0}
        y={0}
        width={width}
        height={height}
        rx={height / 2}
        fill={`url(#${gradientId})`}
      />
    </svg>
  );
};

export default EventHeatBar;
