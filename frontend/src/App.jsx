import React, { useState, useEffect, useCallback } from 'react';
import { Routes, Route, Link, Navigate } from 'react-router-dom';
import StatusDot from './components/StatusDot';
import BlockCard from './components/BlockCard';
import BlockDetail from './components/BlockDetail';
import StatusPage from './components/StatusPage';
import LoginPage from './components/LoginPage';

// Auth helper — adds Bearer token to fetch calls
function authFetch(url, token, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${token}`,
    },
  });
}

function Dashboard({ token }) {
  const [blocks, setBlocks] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [chain, setChain] = useState(null);

  const fetchBlocks = useCallback(async () => {
    try {
      const url = chain ? `/api/blocks?chain=${chain}` : '/api/blocks';
      const res = await authFetch(url, token);
      if (res.status === 401) throw new Error('Session expired');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setBlocks(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [chain, token]);

  useEffect(() => {
    setLoading(true);
    fetchBlocks();
    const interval = setInterval(fetchBlocks, 15000);
    return () => clearInterval(interval);
  }, [fetchBlocks]);

  return (
    <div className="container">
      <div className="chain-tabs">
        <button className={`chain-tab ${chain === null ? 'active' : ''}`} onClick={() => setChain(null)}>All</button>
        <button className={`chain-tab ${chain === 'btc' ? 'active' : ''}`} onClick={() => setChain('btc')}>Bitcoin</button>
        <button className={`chain-tab ${chain === 'eth' ? 'active' : ''}`} onClick={() => setChain('eth')}>Ethereum</button>
      </div>
      {error && <div className="error-banner">Failed to load blocks: {error}</div>}
      {loading ? (
        <div className="loading">Loading blocks...</div>
      ) : (
        <>
          <div className="block-grid">
            {blocks.map((block) => (
              <BlockCard key={`${block.chain}-${block.height}`} block={block} />
            ))}
          </div>
          {blocks.length === 0 && !error && (
            <div className="loading">No blocks stored yet. The workers are fetching them...</div>
          )}
        </>
      )}
    </div>
  );
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('blockpulse_token'));
  const [user, setUser] = useState(() => {
    const stored = localStorage.getItem('blockpulse_user');
    return stored ? JSON.parse(stored) : null;
  });
  const [status, setStatus] = useState(null);

  const handleLogin = (newToken, newUser) => {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('blockpulse_token', newToken);
    localStorage.setItem('blockpulse_user', JSON.stringify(newUser));
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setStatus(null);
    localStorage.removeItem('blockpulse_token');
    localStorage.removeItem('blockpulse_user');
  };

  useEffect(() => {
    if (!token || user?.role !== 'admin') return;
    const fetchStatus = async () => {
      try {
        const res = await authFetch('/status', token);
        if (res.ok) setStatus(await res.json());
      } catch {}
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 10000);
    return () => clearInterval(interval);
  }, [token, user?.role]);

  if (!token) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const isAdmin = user?.role === 'admin';

  return (
    <>
      <header>
        <h1>
          <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }}>
            BlockPulse
          </Link>
          {isAdmin && <StatusDot status={status?.status} />}
        </h1>
        <nav>
          <Link to="/">Dashboard</Link>
          {isAdmin && <Link to="/status">Status</Link>}
          <span className="user-info">
            <span className={`role-badge ${user?.role}`}>{user?.role}</span>
            {user?.username}
          </span>
          <button className="logout-btn" onClick={handleLogout}>Logout</button>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<Dashboard token={token} />} />
        <Route path="/block/:chain/:height" element={<BlockDetail token={token} />} />
        {isAdmin ? (
          <Route path="/status" element={<StatusPage token={token} />} />
        ) : (
          <Route path="/status" element={<Navigate to="/" replace />} />
        )}
      </Routes>
    </>
  );
}

export default App;
