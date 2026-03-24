import React from 'react';
import { useNavigate } from 'react-router-dom';

function timeAgo(dateStr) {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function formatBTC(satoshis) {
  return (satoshis / 1e8).toFixed(4) + ' BTC';
}

function formatSize(bytes) {
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(2) + ' MB';
  return (bytes / 1e3).toFixed(1) + ' KB';
}

export default function BlockCard({ block }) {
  const navigate = useNavigate();

  return (
    <div className="block-card" onClick={() => navigate(`/block/${block.height}`)}>
      <h3 className="mono">#{block.height.toLocaleString()}</h3>
      <div className="meta">
        <span className="label">Time</span>
        <span className="value">{timeAgo(block.time)}</span>

        <span className="label">Transactions</span>
        <span className="value mono">{block.n_tx.toLocaleString()}</span>

        <span className="label">Total Fees</span>
        <span className="value mono">{formatBTC(block.fee)}</span>

        <span className="label">Size</span>
        <span className="value mono">{formatSize(block.size)}</span>
      </div>
    </div>
  );
}
