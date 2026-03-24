import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

function formatBTC(satoshis) {
  return (satoshis / 1e8).toFixed(8) + ' BTC';
}

function formatSize(bytes) {
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(2) + ' MB';
  return (bytes / 1e3).toFixed(1) + ' KB';
}

export default function BlockDetail() {
  const { height } = useParams();
  const navigate = useNavigate();
  const [block, setBlock] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [blockRes, txRes] = await Promise.all([
          fetch(`/api/blocks/${height}`),
          fetch(`/api/blocks/${height}/transactions`),
        ]);
        if (!blockRes.ok) throw new Error('Block not found');
        setBlock(await blockRes.json());
        if (txRes.ok) {
          const txData = await txRes.json();
          setTransactions(txData.transactions);
        }
        setError(null);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [height]);

  if (loading) return <div className="loading">Loading block...</div>;
  if (error) return (
    <div className="container">
      <div className="error-banner">{error}</div>
      <button className="back-btn" onClick={() => navigate('/')}>Back to dashboard</button>
    </div>
  );

  return (
    <div className="container">
      <button className="back-btn" onClick={() => navigate('/')}>
        ← Back to dashboard
      </button>
      <div className="block-detail">
        <h2>Block <span className="mono">#{block.height.toLocaleString()}</span></h2>
        <div className="info-grid">
          <div className="info-item">
            <div className="label">Hash</div>
            <div className="value mono" style={{ fontSize: '0.8rem', wordBreak: 'break-all' }}>{block.hash}</div>
          </div>
          <div className="info-item">
            <div className="label">Time</div>
            <div className="value">{new Date(block.time).toLocaleString()}</div>
          </div>
          <div className="info-item">
            <div className="label">Transactions</div>
            <div className="value mono">{block.n_tx.toLocaleString()}</div>
          </div>
          <div className="info-item">
            <div className="label">Size</div>
            <div className="value mono">{formatSize(block.size)}</div>
          </div>
          <div className="info-item">
            <div className="label">Weight</div>
            <div className="value mono">{block.weight.toLocaleString()} WU</div>
          </div>
          <div className="info-item">
            <div className="label">Total Fees</div>
            <div className="value mono">{formatBTC(block.fee)}</div>
          </div>
        </div>

        <h3 style={{ marginBottom: '12px' }}>Transactions ({transactions.length})</h3>
        {transactions.length > 0 ? (
          <table className="tx-table">
            <thead>
              <tr>
                <th>Hash</th>
                <th>Fee</th>
                <th>Inputs</th>
                <th>Outputs</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.tx_hash}>
                  <td className="mono">{tx.tx_hash.slice(0, 16)}...</td>
                  <td className="mono">{tx.fee != null ? formatBTC(tx.fee) : '—'}</td>
                  <td className="mono">{tx.inputs ?? '—'}</td>
                  <td className="mono">{tx.outputs ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="loading">No transactions stored for this block</div>
        )}
      </div>
    </div>
  );
}
