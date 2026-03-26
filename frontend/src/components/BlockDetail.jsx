import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

function formatBTC(satoshis) {
  return (Number(satoshis) / 1e8).toFixed(8) + ' BTC';
}

function formatETH(wei) {
  const eth = Number(BigInt(wei)) / 1e18;
  if (eth === 0) return '0 ETH';
  if (eth < 0.0001) return '< 0.0001 ETH';
  return eth.toFixed(6) + ' ETH';
}

function formatGwei(wei) {
  return (Number(wei) / 1e9).toFixed(2) + ' Gwei';
}

function formatGas(gas) {
  if (gas >= 1e6) return (gas / 1e6).toFixed(2) + 'M';
  if (gas >= 1e3) return (gas / 1e3).toFixed(1) + 'K';
  return gas.toString();
}

function formatSize(bytes) {
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(2) + ' MB';
  return (bytes / 1e3).toFixed(1) + ' KB';
}

function truncate(str) {
  if (!str) return '—';
  if (str.length <= 14) return str;
  return str.slice(0, 8) + '...' + str.slice(-6);
}

export default function BlockDetail({ token }) {
  const { chain, height } = useParams();
  const navigate = useNavigate();
  const [block, setBlock] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [blockRes, txRes] = await Promise.all([
          fetch(`/api/blocks/${chain}/${height}`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`/api/blocks/${chain}/${height}/transactions`, { headers: { Authorization: `Bearer ${token}` } }),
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
  }, [chain, height]);

  if (loading) return <div className="loading">Loading block...</div>;
  if (error) return (
    <div className="container">
      <div className="error-banner">{error}</div>
      <button className="back-btn" onClick={() => navigate('/')}>Back to dashboard</button>
    </div>
  );

  const isBtc = chain === 'btc';

  return (
    <div className="container">
      <button className="back-btn" onClick={() => navigate('/')}>
        ← Back to dashboard
      </button>
      <div className="block-detail">
        <h2>
          <span className={`chain-badge ${chain}`}>{chain.toUpperCase()}</span>
          {' '}Block <span className="mono">#{block.height.toLocaleString()}</span>
        </h2>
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

          {isBtc ? (
            <>
              <div className="info-item">
                <div className="label">Weight</div>
                <div className="value mono">{block.weight?.toLocaleString()} WU</div>
              </div>
              <div className="info-item">
                <div className="label">Total Fees</div>
                <div className="value mono">{formatBTC(block.fee)}</div>
              </div>
            </>
          ) : (
            <>
              <div className="info-item">
                <div className="label">Validator</div>
                <div className="value mono" style={{ fontSize: '0.85rem' }}>{block.validator}</div>
              </div>
              <div className="info-item">
                <div className="label">Gas Used / Limit</div>
                <div className="value mono">{formatGas(block.gas_used)} / {formatGas(block.gas_limit)} ({((block.gas_used / block.gas_limit) * 100).toFixed(1)}%)</div>
              </div>
              <div className="info-item">
                <div className="label">Base Fee</div>
                <div className="value mono">{formatGwei(block.base_fee)}</div>
              </div>
              <div className="info-item">
                <div className="label">Burned Fees</div>
                <div className="value mono" style={{ color: '#f85149' }}>{formatETH(block.burned_fees)}</div>
              </div>
            </>
          )}
        </div>

        <h3 style={{ marginBottom: '12px' }}>Transactions ({transactions.length})</h3>
        {transactions.length > 0 ? (
          <div style={{ overflowX: 'auto' }}>
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Hash</th>
                  {isBtc ? (
                    <>
                      <th>Fee</th>
                      <th>Inputs</th>
                      <th>Outputs</th>
                    </>
                  ) : (
                    <>
                      <th>From</th>
                      <th>To</th>
                      <th>Value</th>
                      <th>Gas Price</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.tx_hash}>
                    <td className="mono">{truncate(tx.tx_hash)}</td>
                    {isBtc ? (
                      <>
                        <td className="mono">{tx.tx_fee != null ? formatBTC(tx.tx_fee) : '—'}</td>
                        <td className="mono">{tx.inputs ?? '—'}</td>
                        <td className="mono">{tx.outputs ?? '—'}</td>
                      </>
                    ) : (
                      <>
                        <td className="mono">{truncate(tx.from_addr)}</td>
                        <td className="mono">{truncate(tx.to_addr)}</td>
                        <td className="mono">{formatETH(tx.value_wei)}</td>
                        <td className="mono">{formatGwei(tx.gas_price)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="loading">No transactions stored for this block</div>
        )}
      </div>
    </div>
  );
}
