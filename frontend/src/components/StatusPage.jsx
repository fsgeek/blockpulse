import React, { useState, useEffect } from 'react';

export default function StatusPage() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/status');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus(await res.json());
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  if (!status && !error) return <div className="loading">Loading status...</div>;

  return (
    <div className="container">
      {error && <div className="error-banner">Failed to load status: {error}</div>}
      {status && (
        <div className="status-page">
          <h2>
            System Status{' '}
            <span className={`badge ${status.status}`}>{status.status}</span>
          </h2>

          <div className="status-section">
            <h3>General</h3>
            <div className="status-row">
              <span className="label">Uptime</span>
              <span className="mono">{formatUptime(status.uptime_seconds)}</span>
            </div>
            <div className="status-row">
              <span className="label">Blocks Stored</span>
              <span className="mono">{status.blocks_stored}</span>
            </div>
          </div>

          <div className="status-section">
            <h3>Infrastructure</h3>
            <div className="status-row">
              <span className="label">Database</span>
              <span className={`badge ${status.database}`}>{status.database}</span>
            </div>
            <div className="status-row">
              <span className="label">Redis</span>
              <span className={`badge ${status.redis}`}>{status.redis}</span>
            </div>
          </div>

          {status.chains && Object.entries(status.chains).map(([chain, info]) => (
            <div className="status-section" key={chain}>
              <h3>
                <span className={`chain-badge ${chain}`}>{chain.toUpperCase()}</span> Worker
              </h3>
              <div className="status-row">
                <span className="label">API Status</span>
                <span className={`badge ${info.status}`}>{info.status}</span>
              </div>
              <div className="status-row">
                <span className="label">Last Block</span>
                <span className="mono">{info.last_block_height != null ? `#${info.last_block_height.toLocaleString()}` : '—'}</span>
              </div>
              <div className="status-row">
                <span className="label">Queue Depth</span>
                <span className="mono">{info.queue_depth}</span>
              </div>
              <div className="status-row">
                <span className="label">Last Success</span>
                <span className="mono">{info.last_success ? new Date(info.last_success).toLocaleString() : '—'}</span>
              </div>
              <div className="status-row">
                <span className="label">Last Error</span>
                <span>{info.last_error || '—'}</span>
              </div>
              <div className="status-row">
                <span className="label">Consecutive Failures</span>
                <span className="mono">{info.consecutive_failures}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function formatUptime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
