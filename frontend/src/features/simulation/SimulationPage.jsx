import { useEffect, useState } from 'react';
import { getPolicies, runSimulation } from '../../services/api.js';
import './simulation.css';

const CATEGORIES = ['EMAIL', 'PHONE', 'API_KEY', 'PASSWORD'];
const ACTIONS = ['ALLOW', 'REDACT', 'BLOCK'];
const INITIAL_RULES = [
  { category: 'EMAIL', action: 'REDACT', enabled: true },
  { category: 'API_KEY', action: 'BLOCK', enabled: true }
];

export default function SimulationPage() {
  const [mode, setMode] = useState('saved');
  const [policies, setPolicies] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [policiesLoading, setPoliciesLoading] = useState(true);
  const [policiesError, setPoliciesError] = useState('');
  const [message, setMessage] = useState('');
  const [temporaryName, setTemporaryName] = useState('Temporary simulation policy');
  const [temporaryRules, setTemporaryRules] = useState(INITIAL_RULES);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    getPolicies().then((items) => {
      if (!active) return;
      setPolicies(items);
      setSelectedIds(items.filter((item) => item.enabled).map((item) => item._id));
    }).catch((error) => {
      if (active) setPoliciesError(error.message || 'Saved policies could not be loaded.');
    }).finally(() => { if (active) setPoliciesLoading(false); });
    return () => { active = false; };
  }, []);

  function togglePolicy(id) {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function updateRule(index, field, value) {
    setTemporaryRules((current) => current.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, [field]: value } : rule));
  }

  async function handleRun(event) {
    event.preventDefault();
    setRunning(true);
    setRunError('');
    setResult(null);
    const policySelection = mode === 'saved'
      ? { policyIds: selectedIds }
      : { policies: [{ name: temporaryName, enabled: true, rules: temporaryRules.map((rule, index) => ({
        ruleId: `temporary-rule-${index + 1}`, ...rule
      })) }] };
    try {
      setResult(await runSimulation({ message, ...policySelection }));
    } catch (error) {
      setRunError(error.message || 'Simulation could not be completed.');
    } finally {
      setRunning(false);
    }
  }

  return <section className="simulation-page" aria-labelledby="simulation-heading">
    <div className="simulation-heading">
      <div><div className="eyebrow">SAFE POLICY PREVIEW</div><h1 id="simulation-heading">Policy Simulation</h1>
        <p>See how shared PolicyGate security logic evaluates a sample prompt. No provider is contacted and no simulation data is saved.</p></div>
      <span className="simulation-only-badge">SIMULATION ONLY</span>
    </div>
    <div className="simulation-notice"><span aria-hidden="true">ⓘ</span> This preview reflects the selected policies and current detector version. It does not guarantee future live behavior.</div>

    <div className="simulation-layout">
      <form className="simulation-panel simulation-form" onSubmit={handleRun}>
        <div className="simulation-panel-heading"><div><h2>Sample request</h2><p>Enter synthetic text to preview its policy outcome.</p></div><span className="simulation-step">01</span></div>
        <label className="simulation-label" htmlFor="simulation-message">Prompt text</label>
        <textarea id="simulation-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={100_000}
          placeholder="Example: Please contact alice@example.test" rows={7} required />
        <div className="simulation-input-foot"><span>Text only · Maximum 100,000 characters</span><span>{message.length.toLocaleString()} / 100,000</span></div>

        <div className="simulation-policy-heading"><div><h3>Policy configuration</h3><p>Choose saved policies or temporary rules for this preview.</p></div></div>
        <div className="simulation-mode-switch" role="group" aria-label="Policy configuration mode">
          <button type="button" className={mode === 'saved' ? 'selected' : ''} onClick={() => setMode('saved')}>Saved policies</button>
          <button type="button" className={mode === 'temporary' ? 'selected' : ''} onClick={() => setMode('temporary')}>Temporary policies</button>
        </div>

        {mode === 'saved' ? <div className="simulation-policy-options">
          {policiesLoading ? <p className="simulation-muted">Loading saved policies…</p> : policiesError ? <p className="simulation-inline-error" role="alert">{policiesError} You can still use temporary policies.</p> : policies.length === 0 ?
            <p className="simulation-muted">No saved policies are available. Switch to temporary policies to configure a preview.</p> :
            policies.map((policy) => <label className="simulation-policy-option" key={policy._id}>
              <input type="checkbox" checked={selectedIds.includes(policy._id)} onChange={() => togglePolicy(policy._id)} />
              <span><b>{policy.name}</b><small>{policy.rules.length} rules · {policy.enabled ? 'Enabled' : 'Disabled (ignored)'}</small></span>
            </label>)}
          {policies.length > 0 && <p className="simulation-muted">Disabled policies remain selectable for clarity but are ignored by evaluation.</p>}
        </div> : <div className="temporary-policy-editor">
          <label className="simulation-label" htmlFor="temporary-policy-name">Temporary policy name</label>
          <input id="temporary-policy-name" value={temporaryName} maxLength={100} onChange={(event) => setTemporaryName(event.target.value)} />
          <div className="temporary-rules-heading"><b>Rules</b><button type="button" className="simulation-add-rule" onClick={() => setTemporaryRules((current) => [...current, { category: 'PHONE', action: 'REDACT', enabled: true }])}>+ Add rule</button></div>
          <div className="temporary-rule-list">{temporaryRules.map((rule, index) => <div className="temporary-rule-row" key={`rule-${index}`}>
            <label><span>Category</span><select aria-label={`Rule ${index + 1} category`} value={rule.category} onChange={(event) => updateRule(index, 'category', event.target.value)}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
            <label><span>Action</span><select aria-label={`Rule ${index + 1} action`} value={rule.action} onChange={(event) => updateRule(index, 'action', event.target.value)}>{ACTIONS.map((action) => <option key={action}>{action}</option>)}</select></label>
            <label className="temporary-rule-enabled"><input type="checkbox" checked={rule.enabled} onChange={(event) => updateRule(index, 'enabled', event.target.checked)} /><span>Enabled</span></label>
            <button type="button" className="temporary-rule-remove" aria-label={`Remove rule ${index + 1}`} onClick={() => setTemporaryRules((current) => current.filter((_, ruleIndex) => ruleIndex !== index))}>×</button>
          </div>)}</div>
        </div>}

        {runError && <div className="simulation-error" role="alert">{runError}</div>}
        <button className="button button-primary simulation-run" type="submit" disabled={running || !message.trim()}>{running ? 'Running simulation…' : 'Run Simulation'} <span aria-hidden="true">→</span></button>
      </form>

      <section className="simulation-panel simulation-results" aria-live="polite" aria-labelledby="simulation-results-heading">
        <div className="simulation-panel-heading"><div><h2 id="simulation-results-heading">Simulation result</h2><p>Decision and safe metadata only</p></div><span className="simulation-step">02</span></div>
        {!result && !runError && <div className="simulation-result-empty"><div aria-hidden="true">◈</div><b>Ready to simulate</b><span>Enter a prompt and run the preview to see how policies apply.</span></div>}
        {result && <div className={`simulation-result-card decision-${result.decision.toLowerCase()}`}>
          <div className="simulation-decision-line"><span className="decision-icon">{result.decision === 'BLOCK' ? '⊘' : result.decision === 'REDACT' ? '◐' : '✓'}</span><div><span className="simulation-result-kicker">WOULD {result.decision === 'BLOCK' ? 'BE BLOCKED' : result.decision === 'REDACT' ? 'BE SANITIZED' : 'BE ALLOWED'}</span><h3>{result.decision}</h3></div><span className="simulation-state-code">{result.reasonCode}</span></div>
          <p className="simulation-explanation">{result.explanation}</p>
          {result.decision === 'BLOCK' && <div className="simulation-block-warning" role="status"><b>This prompt would be blocked.</b><span>No prompt preview is available for blocked requests.</span></div>}
          <div className="simulation-result-section"><h4>Detected categories <span>{result.findings.length}</span></h4>
            {result.findings.length ? <ul className="simulation-findings">{result.findings.map((finding, index) => <li key={`${finding.category}-${finding.start}-${index}`}>
              <b>{finding.category}</b><span>Characters {finding.start}–{finding.end}</span><small>{finding.detector} · {Math.round(finding.confidence * 100)}% confidence</small>
            </li>)}</ul> : <p className="simulation-muted">No sensitive findings.</p>}
          </div>
          <div className="simulation-result-section"><h4>Applied policy rules</h4>
            {result.matchedRules.length ? <ul className="simulation-matched-rules">{result.matchedRules.map((rule, index) => <li key={`${rule.policyId}-${rule.ruleId}-${index}`}><span className={`rule-action action-${rule.action.toLowerCase()}`}>{rule.action}</span><b>{rule.category}</b><small>Policy {rule.policyId} · Rule {rule.ruleId}</small></li>)}</ul> : <p className="simulation-muted">No rules matched.</p>}
            {result.unmatchedCategories.length > 0 && <p className="simulation-unmatched">Unmatched categories: {result.unmatchedCategories.join(', ')}</p>}
          </div>
          {result.decision === 'REDACT' && result.sanitizedText !== null && <div className="simulation-result-section"><h4>Sanitized prompt preview</h4><pre className="simulation-preview">{result.sanitizedText}</pre>
            <div className="simulation-replacements"><b>Replacements</b><span>{Object.entries(result.replacementCounts).map(([category, count]) => `${category}: ${count}`).join(' · ') || 'None'}</span>
              {result.placeholders.map((item) => <small key={item.placeholder}>{item.placeholder} · {item.occurrences} occurrence{item.occurrences === 1 ? '' : 's'}</small>)}
            </div>
          </div>}
          {result.decision === 'REDACT' && result.previewOmitted && <div className="simulation-preview-hidden" role="status">Preview hidden because an allowed or unmatched finding would still contain sensitive text. Safe policy metadata is shown above.</div>}
          <div className="simulation-result-footer">Simulation only · No provider called · Nothing saved</div>
        </div>}
      </section>
    </div>
  </section>;
}
