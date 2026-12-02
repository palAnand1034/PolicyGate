import { useEffect, useState } from 'react';
import { getHealth } from './services/api.js';
import PoliciesPage from './features/policies/PoliciesPage.jsx';
import SimulationPage from './features/simulation/SimulationPage.jsx';
import TestBenchPage from './features/test-bench/TestBenchPage.jsx';
import AuditLogsPage from './features/audit/AuditLogsPage.jsx';

const items = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'policies', label: 'Policies', icon: 'shield' },
  { id: 'simulation', label: 'Simulation', icon: 'flask' },
  { id: 'testBench', label: 'Security Test Bench', icon: 'test' },
  { id: 'audit', label: 'Audit Logs', icon: 'audit' }
];

function Icon({ name, size = 18 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  const paths = {
    grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
    chat: <><path d="M20 11.4a7.5 7.5 0 0 1-7.8 7.5 8 8 0 0 1-3.5-.8L4 20l1.5-4.2a7.2 7.2 0 0 1-1.2-4.4A7.5 7.5 0 0 1 12 4a7.7 7.7 0 0 1 8 7.4Z"/><path d="M8.5 11.8h7"/></>,
    shield: <><path d="M12 3 19 6v5.2c0 4.5-2.9 7.8-7 9.8-4.1-2-7-5.3-7-9.8V6l7-3Z"/><path d="m9 12 2 2 4-4"/></>,
    flask: <><path d="M9 3h6M10 3v6l-5.3 8.5A2.3 2.3 0 0 0 6.7 21h10.6a2.3 2.3 0 0 0 2-3.5L14 9V3"/><path d="M8 15h8"/></>,
    test: <><path d="m8.5 12.5 2.2 2.2 4.8-5"/><circle cx="12" cy="12" r="9"/></>,
    audit: <><path d="M7 3.5h7l4 4V20a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2Z"/><path d="M14 4v4h4M8 12h7M8 16h7"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>
  };
  return <svg {...common}>{paths[name] ?? paths.grid}</svg>;
}

function App() {
  const [active, setActive] = useState('overview');
  const [health, setHealth] = useState({ state: 'checking', data: null });
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        const data = await getHealth();
        if (mounted) setHealth({ state: 'online', data });
      } catch {
        if (mounted) setHealth({ state: 'offline', data: null });
      }
    };
    check();
    const timer = window.setInterval(check, 15000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [refreshKey]);

  const activeItem = items.find((item) => item.id === active);
  const dbConnected = health.data?.database === 'connected';

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Icon name="shield" size={20}/></div><div><strong>PolicyGate</strong><span>AI SECURITY GATEWAY</span></div></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav aria-label="Main navigation">{items.map((item) => <button key={item.id} className={`nav-item ${active === item.id ? 'active' : ''}`} onClick={() => setActive(item.id)}><Icon name={item.icon}/><span>{item.label}</span>{item.id === 'audit' && <span className="nav-dot"/>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="environment-card"><span className="environment-indicator"/><div><b>Development</b><small>Local environment</small></div><span className="chevron">⌄</span></div><div className="profile"><div className="avatar">PG</div><div><b>Workspace admin</b><small>Local workspace</small></div><span className="more">•••</span></div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span className="crumb-separator">/</span><b>{activeItem.label}</b></div><div className="topbar-right"><div className={`connection-pill ${health.state}`}><span className="status-dot"/>{health.state === 'checking' ? 'Checking API' : health.state === 'online' ? 'API connected' : 'API unreachable'}</div><div className={`connection-pill ${dbConnected ? 'online' : 'offline'}`}><span className="status-dot"/>{dbConnected ? 'MongoDB connected' : 'MongoDB disconnected'}</div><button className="icon-button" aria-label="Notifications"><span className="bell">♧</span><i/></button><div className="top-avatar">PG</div></div></header>

      <div className="content">
        {active === 'policies' ? <PoliciesPage /> : active === 'simulation' ? <SimulationPage /> : active === 'testBench' ? <TestBenchPage /> : active === 'audit' ? <AuditLogsPage /> : <>
        <div className="page-heading"><div><div className="eyebrow">SECURITY CONTROL PLANE</div><h1>{active === 'overview' ? 'Good morning, admin' : activeItem.label}</h1><p>{active === 'overview' ? 'Your AI request security workspace at a glance.' : pageDescription(active)}</p></div><div className="heading-actions"><button className="button button-light" onClick={() => setActive('policies')}><Icon name="shield" size={16}/> Manage policies</button><button className="button button-primary" onClick={() => setActive('chat')}>Open secure chat <Icon name="arrow" size={16}/></button></div></div>

        {active === 'overview' ? <>
          <section className="welcome-banner"><div className="banner-copy"><span className="banner-kicker"><span className="sparkle">✳</span> YOUR AI SECURITY LAYER</span><h2>Safer AI starts<br/>before the prompt leaves.</h2><p>PolicyGate inspects requests, applies your policies, and helps protect sensitive information before it reaches an AI provider.</p><button onClick={() => setActive('simulation')}>Explore the workspace <Icon name="arrow" size={15}/></button></div><div className="banner-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/><div className="glow"/><div className="core-shield"><Icon name="shield" size={68}/><span className="shield-check">✓</span></div><div className="orbit-node node-one">✳</div><div className="orbit-node node-two">⌘</div><div className="orbit-node node-three">◈</div><div className="orbit-node node-four">✧</div></div><div className="banner-grid"/></section>

          <section className="section-block"><div className="section-heading"><div><h2>Workspace overview</h2><p>Live status of your PolicyGate foundation</p></div><button className="text-button" onClick={() => { setHealth((current) => ({ ...current, state: 'checking' })); setRefreshKey((key) => key + 1); }}>Refresh status <span>↻</span></button></div><div className="stat-grid"><article className="stat-card"><div className="stat-top"><span className="stat-label">API SERVICE</span><span className={`stat-icon ${health.state === 'online' ? 'green' : 'amber'}`}><span className="status-dot"/></span></div><div className="stat-value compact">{health.state === 'online' ? 'Reachable' : health.state === 'checking' ? 'Checking…' : 'Offline'}</div><div className="stat-foot"><span className={`inline-status ${health.state}`}>{health.state === 'online' ? '● Running locally' : health.state === 'checking' ? '● Waiting for response' : '● Start backend to connect'}</span></div></article><article className="stat-card"><div className="stat-top"><span className="stat-label">DATABASE</span><span className={`stat-icon ${dbConnected ? 'green' : 'amber'}`}><span className="database-glyph">▤</span></span></div><div className="stat-value compact">{dbConnected ? 'Connected' : 'Not connected'}</div><div className="stat-foot"><span className={`inline-status ${dbConnected ? 'online' : 'offline'}`}>● {dbConnected ? 'MongoDB ready' : 'Configure MongoDB locally'}</span></div></article><article className="stat-card"><div className="stat-top"><span className="stat-label">ACTIVE POLICIES</span><span className="stat-icon blue"><Icon name="shield" size={17}/></span></div><div className="stat-value">—</div><div className="stat-foot"><span className="muted-note">Policy count not loaded</span></div></article><article className="stat-card"><div className="stat-top"><span className="stat-label">REQUESTS INSPECTED</span><span className="stat-icon violet"><Icon name="audit" size={17}/></span></div><div className="stat-value">—</div><div className="stat-foot"><span className="muted-note">No request processing yet</span></div></article></div></section>

          <section className="lower-grid"><article className="panel quick-panel"><div className="panel-heading"><div><h2>Get started</h2><p>Build your security workflow</p></div><span className="step-count">01 <span>/ 04</span></span></div><div className="steps"><button className="step-row" onClick={() => setActive('policies')}><span className="step-icon done">✓</span><span className="step-copy"><b>Project foundation</b><small>Dashboard and API connectivity</small></span><span className="step-state complete">READY</span><Icon name="arrow" size={15}/></button><button className="step-row" onClick={() => setActive('policies')}><span className="step-icon">02</span><span className="step-copy"><b>Set up your policies</b><small>Define what your gateway should protect</small></span><span className="step-state">NEXT</span><Icon name="arrow" size={15}/></button><button className="step-row" onClick={() => setActive('simulation')}><span className="step-icon">03</span><span className="step-copy"><b>Try a policy simulation</b><small>Preview decisions on sample prompts</small></span><Icon name="arrow" size={15}/></button><button className="step-row" onClick={() => setActive('chat')}><span className="step-icon">04</span><span className="step-copy"><b>Send your first secure request</b><small>Inspect a prompt before it reaches AI</small></span><Icon name="arrow" size={15}/></button></div></article><article className="panel status-panel"><div className="panel-heading"><div><h2>System status</h2><p>Local development services</p></div><span className="live-label"><i/> LIVE</span></div><div className="service-list"><div className="service-row"><div className="service-icon api-icon">⌘</div><div className="service-info"><b>PolicyGate API</b><small>Node.js · Express</small></div><span className={`service-state ${health.state}`}>{health.state === 'online' ? 'Online' : health.state === 'checking' ? 'Checking' : 'Offline'}</span></div><div className="service-row"><div className="service-icon db-icon">▤</div><div className="service-info"><b>MongoDB</b><small>Policy and audit storage</small></div><span className={`service-state ${dbConnected ? 'online' : 'offline'}`}>{dbConnected ? 'Connected' : 'Not connected'}</span></div><div className="service-row"><div className="service-icon provider-icon">✧</div><div className="service-info"><b>AI provider</b><small>Provider adapter</small></div><span className="service-state planned">Mock only</span></div></div><div className="status-footnote"><span>ⓘ</span> Real provider integration arrives in a later milestone.</div></article></section>
        </> : <section className="feature-empty"><div className="empty-icon"><Icon name={activeItem.icon} size={27}/></div><div className="eyebrow">WORKSPACE MODULE</div><h2>{activeItem.label}</h2><p>{pageDescription(active)}</p><div className="coming-badge"><span/> Not implemented yet</div><button className="button button-light" onClick={() => setActive('overview')}>Back to overview</button></section>}
        </>}
        <footer className="footer"><span><span className="footer-mark">◈</span> PolicyGate <span className="footer-sep">·</span> Secure AI, by design.</span><span>Policy management milestone <span className="footer-sep">·</span> v0.2.0</span></footer>
      </div>
    </main>
  </div>;
}

function pageDescription(page) {
  const descriptions = {
    chat: 'Inspect user prompts before they reach an AI provider.',
    policies: 'Configure the rules that guide prompt inspection and enforcement.',
    simulation: 'Preview policy decisions without contacting an AI provider.',
    testBench: 'Run repeatable security cases against shared policy logic.',
    audit: 'Review security decisions and safe operational metadata.'
  };
  return descriptions[page] ?? 'Your AI request security workspace at a glance.';
}

export default App;
