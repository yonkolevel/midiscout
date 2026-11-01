import React, { useMemo } from 'react';
import { DataPoint } from '../../types/events';

interface EventSparklineProps {
  dataPoints: DataPoint[];
  width?: number;
  height?: number;
  color?: string;
  showArea?: boolean;
}

export const EventSparkline: React.FC<EventSparklineProps> = ({
  dataPoints,
  width = 120,
  height = 24,
  color = 'currentColor',
  showArea = true,
}) => {
  const pathData = useMemo(() => {
    if (dataPoints.length < 2) return '';

    const minTime = dataPoints[0].timestamp;
    const maxTime = dataPoints[dataPoints.length - 1].timestamp;
    const timeRange = maxTime - minTime || 1;

    const minVal = Math.min(...dataPoints.map((p) => p.value));
    const maxVal = Math.max(...dataPoints.map((p) => p.value));
    const valRange = maxVal - minVal || 1;

    // Add padding to prevent clipping
    const padding = 2;
    const innerHeight = height - padding * 2;
    const innerWidth = width - padding * 2;

    const points = dataPoints.map((p) => ({
      x: padding + ((p.timestamp - minTime) / timeRange) * innerWidth,
      y: padding + innerHeight - ((p.value - minVal) / valRange) * innerHeight,
    }));

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

    if (showArea) {
      return `${linePath} L ${padding + innerWidth} ${height - padding} L ${padding} ${height - padding} Z`;
    }
    return linePath;
  }, [dataPoints, width, height, showArea]);

  if (dataPoints.length < 2) {
    // Show a single dot for single data point
    if (dataPoints.length === 1) {
      return (
        <svg width={width} height={height} className="overflow-visible">
          <circle cx={width / 2} cy={height / 2} r={3} fill={color} />
        </svg>
      );
    }
    return <div style={{ width, height }} className="bg-base-200 rounded" />;
  }

  return (
    <svg width={width} height={height} className="overflow-visible">
      <path
        d={pathData}
        fill={showArea ? color : 'none'}
        fillOpacity={0.12}
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export default EventSparkline;
