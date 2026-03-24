import React from 'react';

const colors = {
  healthy: '#3fb950',
  degraded: '#d29922',
  unhealthy: '#f85149',
};

export default function StatusDot({ status }) {
  const color = colors[status] || '#484f58';

  return (
    <span
      title={status || 'unknown'}
      style={{
        display: 'inline-block',
        width: 10,
        height: 10,
        borderRadius: '50%',
        backgroundColor: color,
        boxShadow: `0 0 6px ${color}`,
      }}
    />
  );
}
