import * as React from 'react';

interface StatusIndicatorProps {
  connectedCount: number;
  totalCount: number;
}

const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  connectedCount,
  totalCount,
}) => {
  const status: 'connected' | 'partial' | 'disconnected' =
    connectedCount === 0
      ? 'disconnected'
      : connectedCount === totalCount
        ? 'connected'
        : 'partial';

  const statusColors = {
    connected: 'bg-success',
    partial: 'bg-warning',
    disconnected: 'bg-error',
  };

  const statusText =
    totalCount === 0
      ? 'No devices'
      : `${connectedCount}/${totalCount} device${totalCount !== 1 ? 's' : ''}`;

  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-base-200">
      <span className={`status-dot-lg ${statusColors[status]}`} />
      <span className="text-xs text-base-content/70">{statusText}</span>
    </div>
  );
};

export default StatusIndicator;
