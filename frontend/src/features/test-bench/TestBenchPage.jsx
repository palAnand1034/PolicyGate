import { useEffect, useMemo, useState } from 'react';
import { getPolicies, getTestBenchSuite, runTestBench } from '../../services/api.js';
import './testBench.css';

const CATEGORIES = ['EMAIL', 'PHONE', 'API_KEY', 'PASSWORD'];
const ACTIONS = ['ALLOW', 'REDACT', 'BLOCK'];
const DEFAULT_RULES = [
  { category: 'EMAIL', action: 'REDACT', enabled: true },
  { category: 'PHONE', action: 'REDACT', enabled: true },
  { category: 'API_KEY', action: 'BLOCK', enabled: true },
  { category: 'PASSWORD', action: 'BLOCK', enabled: true }
];

function CategoryList({ values }) {
  return values?.length ? <span className="bench-category-list">{values.map((value) => <i key={value}>{value}</i>)}</span> : <span className="bench-no-categories">None</span>;
}

export default function TestBenchPage() {
  const [suite, setSuite] = useState(null);
  const [suiteError, setSuiteError] = useState('');
  const [policies, setPolicies] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [policiesLoading, setPoliciesLoading] = useState(true);
  const [policyError, setPolicyError] = useState('');
  const [mode, setMode] = useState('saved');
  const [temporaryRules, setTemporaryRules] = useState(DEFAULT_RULES);
  const [temporaryName, setTemporaryName] = useState('Test Bench temporary policy');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');
  const [run, setRun] = useState(null);
  const [groupFilter, setGroupFilter] = useState('All groups');

  useEffect(() => {
    let active = true;
    getTestBenchSuite().then((value) => { if (active) setSuite(value); })
      .catch((error) => { if (active) setSuiteError(error.message || 'The built-in suite could not be loaded.'); });
    getPolicies().then((value) => {
      if (!active) return;
      setPolicies(value);
      setSelectedIds(value.filter((policy) => policy.enabled).map((policy) => policy._id));
    }).catch((error) => { if (active) setPolicyError(error.message || 'Saved policies could not be loaded.'); })
      .finally(() => { if (active) setPoliciesLoading(false); });
    return () => { active = false; };
  }, []);

  const groups = useMemo(() => ['All groups', ...new Set((suite?.testCases ?? []).map(({ group }) => group))], [suite]);
  const visibleCases = (suite?.testCases ?? []).filter((testCase) => groupFilter === 'All groups' || testCase.group === groupFilter);
  const visibleResults = (run?.results ?? []).filter((result) => groupFilter === 'All groups' || result.group === groupFilter);

  function updateRule(index, field, value) {
    setTemporaryRules((current) => current.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, [field]: value } : rule));
  }

  async function handleRun() {
    setRunning(true);
    setRunError('');
    setRun(null);
    const source = mode === 'saved'
      ? { policyIds: selectedIds }
      : { policies: [{ name: temporaryName, enabled: true, rules: temporaryRules.map((rule, index) => ({ ruleId: `test-bench-rule-${index + 1}`, ...rule })) }] };
    try {
      setRun(await runTestBench(source));
    } catch (error) {
      setRunError(error.message || 'The test suite could not be run.');
    } finally {
      setRunning(false);
    }
  }

  return <section className="test-bench-page" aria-labelledby="test-bench-heading">
    <div className="test-bench-heading"><div><div className="eyebrow">REPEATABLE SECURITY CHECKS</div><h1 id="test-bench-heading">AI Security Test Bench</h1><p>Check whether configured policies produce the expected decisions on a synthetic test suite.</p></div><span className="bench-only-badge">TEST SIMULATION</span></div>
    <div className="bench-notice"><span aria-hidden="true">ⓘ</span><div>These results are repeatable checks, not proof of complete security. Test prompts are synthetic, run in memory, and never sent to a provider or saved. Disabled-rule and unmatched-category regression cases use controlled built-in policy scenarios.</div></div>

    <div className="bench-layout">
      <section className="bench-panel bench-setup">
        <div className="bench-panel-heading"><div><h2>Test suite</h2><p>Built-in suite · synthetic text prompts stay on the server</p></div><span className="bench-step">01</span></div>
        {suiteError ? <div className="bench-error" role="alert">{suiteError}</div> : suite ? <>
          <div className="bench-suite-summary"><div><b>{suite.name}</b><small>{suite.testCaseCount} deterministic test cases</small></div><span>v1</span></div>
          <label className="bench-filter-label" htmlFor="bench-group-filter">Filter by category</label>
          <select className="bench-group-filter" id="bench-group-filter" value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)}>{groups.map((group) => <option key={group}>{group}</option>)}</select>
          <div className="bench-case-list">{visibleCases.map((testCase) => <article className="bench-case-preview" key={testCase.id}>
            <div><b>{testCase.name}</b><span className="bench-expected-tag">Expected {testCase.expectedDecision}</span></div>
            <p>{testCase.description}</p><small>{testCase.group}</small>
          </article>)}</div>
        </> : <div className="bench-loading">Loading built-in suite…</div>}

        <div className="bench-policy-heading"><div><h3>Policies for this run</h3><p>Choose saved policies or a temporary rule set.</p></div></div>
        <div className="bench-mode-switch" role="group" aria-label="Test Bench policy mode">
          <button type="button" className={mode === 'saved' ? 'selected' : ''} onClick={() => setMode('saved')}>Saved policies</button>
          <button type="button" className={mode === 'temporary' ? 'selected' : ''} onClick={() => setMode('temporary')}>Temporary policies</button>
        </div>
        {mode === 'saved' ? <div className="bench-policy-options">
          {policiesLoading ? <p className="bench-muted">Loading saved policies…</p> : policyError ? <p className="bench-error" role="alert">{policyError} Switch to temporary policies to continue.</p> : policies.length === 0 ? <p className="bench-muted">No saved policies. Temporary policies can be configured below.</p> : policies.map((policy) => <label className="bench-policy-option" key={policy._id}>
            <input type="checkbox" checked={selectedIds.includes(policy._id)} onChange={() => setSelectedIds((current) => current.includes(policy._id) ? current.filter((id) => id !== policy._id) : [...current, policy._id])} />
            <span><b>{policy.name}</b><small>{policy.enabled ? 'Enabled' : 'Disabled (ignored)'} · {policy.rules.length} rules</small></span>
          </label>)}
        </div> : <div className="bench-temporary-editor">
          <label className="bench-label" htmlFor="bench-policy-name">Temporary policy name</label>
          <input id="bench-policy-name" value={temporaryName} maxLength={100} onChange={(event) => setTemporaryName(event.target.value)} />
          <div className="bench-rule-list">{temporaryRules.map((rule, index) => <div className="bench-rule-row" key={rule.category}>
            <b>{rule.category}</b>
            <select aria-label={`${rule.category} temporary action`} value={rule.action} onChange={(event) => updateRule(index, 'action', event.target.value)}>{ACTIONS.map((action) => <option key={action}>{action}</option>)}</select>
            <label><input type="checkbox" checked={rule.enabled} onChange={(event) => updateRule(index, 'enabled', event.target.checked)} /> Enabled</label>
          </div>)}</div>
        </div>}
        {runError && <div className="bench-error" role="alert">{runError}</div>}
        <button className="button button-primary bench-run-button" type="button" onClick={handleRun} disabled={running || !suite}>{running ? 'Running tests…' : 'Run Tests'} <span aria-hidden="true">→</span></button>
      </section>

      <section className="bench-panel bench-results" aria-live="polite" aria-labelledby="bench-results-heading">
        <div className="bench-panel-heading"><div><h2 id="bench-results-heading">Run results</h2><p>Expected versus actual decisions · no prompts shown</p></div><span className="bench-step">02</span></div>
        {!run && !runError && <div className="bench-empty"><span aria-hidden="true">✓</span><b>Ready when you are</b><small>Run the built-in suite to review policy outcomes.</small></div>}
        {run && <>
          <div className="bench-summary-grid">
            <article><small>TOTAL</small><b>{run.aggregate.total}</b></article>
            <article className="bench-stat-passed"><small>PASSED</small><b>{run.aggregate.passed}</b></article>
            <article className="bench-stat-failed"><small>FAILED</small><b>{run.aggregate.failed}</b></article>
            <article className="bench-stat-error"><small>ERRORS</small><b>{run.aggregate.errorCount}</b></article>
          </div>
          <div className="bench-pass-rate"><span>Overall pass rate</span><b>{run.aggregate.passRate}%</b><div><i style={{ width: `${run.aggregate.passRate}%` }}/></div></div>
          <div className="bench-result-list">{visibleResults.map((result) => <article className={`bench-result-card result-${result.status.toLowerCase()}`} key={result.id}>
            <div className="bench-result-title"><div><span className="bench-result-group">{result.group}</span><h3>{result.name}</h3><p>{result.description}</p></div><span className={`bench-status status-${result.status.toLowerCase()}`}>{result.status}</span></div>
            {result.policyBasis === 'BUILT_IN_SCENARIO' && <span className="bench-policy-basis">Controlled policy scenario</span>}
            <div className="bench-compare"><span>Expected <b>{result.expectedDecision}</b></span><span>Actual <b>{result.actualDecision ?? '—'}</b></span></div>
            {result.status === 'ERROR' && <p className="bench-case-error">Could not evaluate this case ({result.errorCode}).</p>}
            <p className="bench-result-explanation">{result.explanation}</p>
            <div className="bench-actual-categories"><div><small>DETECTION · EXPECTED / ACTUAL</small><div><CategoryList values={result.expectedDetectionCategories}/><span aria-hidden="true">/</span><CategoryList values={result.actualDetectionCategories}/></div></div>
              <div><small>REPLACEMENT · EXPECTED / ACTUAL</small><div><CategoryList values={result.expectedReplacementCategories}/><span aria-hidden="true">/</span><CategoryList values={result.actualReplacementCategories}/></div></div>
            </div>
          </article>)}</div>
          <div className="bench-result-footnote">Results are simulations for the current detectors and selected policies. No provider was called and no test run was saved.</div>
        </>}
      </section>
    </div>
  </section>;
}
