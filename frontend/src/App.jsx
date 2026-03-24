import React, { useState, useEffect } from 'react';
import { Routes, Route, Link } from 'react-router-dom';
import StatusDot from './components/StatusDot';
import BlockCard from './components/BlockCard';
import BlockDetail from './components/BlockDetail';
import StatusPage from './components/StatusPage';

function Dashboard() {
  const [blocks, setBlocks] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchBlocks = async () => {
    try {
      const res = await fetch('/api/blocks');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setBlocks(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBlocks();
    const interval = setInterval(fetchBlocks, 15000);
    return () => clearInterval(interval);
  }, []);

  if (loading) return <div className="loading">Loading blocks...</div>;

  return (
    <div className="container">
      {error && <div className="error-banner">Failed to load blocks: {error}</div>}
      <div className="block-grid">
        {blocks.map((block) => (
          <BlockCard key={block.height} block={block} />
        ))}
      </div>
      {blocks.length === 0 && !error && (
        <div className="loading">No blocks stored yet. The worker is fetching them...</div>
      )}
    </div>
  );
}

function App() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch('/status');
        if (res.ok) setStatus(await res.json());
      } catch {}
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <header>
        <h1>
          <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}>
            BlockPulse
          </Link>
          <StatusDot status={status?.status} />
        </h1>
        <nav>
          <Link to="/">Dashboard</Link>
          <Link to="/status">Status</Link>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/block/:height" element={<BlockDetail />} />
        <Route path="/status" element={<StatusPage />} />
      </Routes>
    </>
  );
}

export default App;
