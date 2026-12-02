import { useCallback, useEffect, useState } from 'react';
import { createPolicy, deletePolicy, getPolicies, setPolicyEnabled, updatePolicy } from '../../services/api.js';
import './policies.css';

const categories = ['EMAIL', 'PHONE', 'API_KEY', 'PASSWORD'];
const actions = ['ALLOW', 'REDACT', 'BLOCK'];
const emptyForm = () => ({ name: '', description: '', enabled: true, rules: [] });

function newRule() {
  return {
    ruleId: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    category: 'EMAIL', action: 'REDACT', enabled: true
  };
}

export default function PoliciesPage() {
  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setPolicies(await getPolicies());
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  function openCreate() {
    setDialog({ mode: 'create', id: null });
    setForm(emptyForm());
    setFormError('');
  }

  function openEdit(policy) {
    setDialog({ mode: 'edit', id: policy._id });
    setForm({
      name: policy.name,
      description: policy.description ?? '',
      enabled: policy.enabled,
      rules: policy.rules.map((rule) => ({
        ruleId: rule.ruleId, category: rule.category, action: rule.action,
        enabled: rule.enabled, ...(rule.configuration ? { configuration: rule.configuration } : {})
      }))
    });
    setFormError('');
  }

  function changeRule(index, key, value) {
    setForm((current) => ({
      ...current,
      rules: current.rules.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, [key]: value } : rule)
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        name: form.name.trim(), description: form.description.trim(), enabled: form.enabled,
        rules: form.rules
      };
      if (dialog.mode === 'create') await createPolicy(payload);
      else await updatePolicy(dialog.id, payload);
      setDialog(null);
      await refresh();
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function togglePolicy(policy) {
    setBusyId(policy._id);
    setLoadError('');
    try {
      const updated = await setPolicyEnabled(policy._id, !policy.enabled);
      setPolicies((current) => current.map((item) => item._id === updated._id ? updated : item));
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setBusyId('');
    }
  }

  async function removePolicy(policy) {
    if (!window.confirm(`Delete “${policy.name}”? This cannot be undone.`)) return;
    setBusyId(policy._id);
    setLoadError('');
    try {
      await deletePolicy(policy._id);
      setPolicies((current) => current.filter((item) => item._id !== policy._id));
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setBusyId('');
    }
  }

  return <section className="policies-page">
    <div className="policy-page-heading">
      <div><div className="eyebrow">PROMPT SECURITY</div><h1>Policies</h1><p>Decide how PolicyGate handles detected information in user prompts.</p></div>
      <button className="button button-primary" onClick={openCreate}>＋ Create policy</button>
    </div>

    {loadError && <div className="policy-alert" role="alert"><b>Could not load policies.</b> {loadError}<button onClick={refresh}>Try again</button></div>}
    {loading ? <div className="policy-state">Loading saved policies…</div> : loadError ? null : policies.length === 0 ?
      <div className="policy-empty"><div className="empty-icon">◇</div><h2>No policies yet</h2><p>Create a policy to define how detected categories should be handled. The example policy can also be initialized from the backend seed command.</p><button className="button button-primary" onClick={openCreate}>Create your first policy</button><small>Seed example: <code>npm run seed:default-policy --workspace backend</code></small></div> :
      <div className="policy-list">{policies.map((policy) => <article className="policy-card" key={policy._id}>
        <div className="policy-card-head"><div><div className="policy-title-line"><h2>{policy.name}</h2><span className={`policy-status ${policy.enabled ? 'enabled' : 'disabled'}`}><i/>{policy.enabled ? 'Enabled' : 'Disabled'}</span></div><p>{policy.description || 'No description provided.'}</p></div><span className="policy-version">v{policy.version}</span></div>
        <div className="policy-rule-summary"><span className="rule-summary-label">{policy.rules.length} {policy.rules.length === 1 ? 'RULE' : 'RULES'}</span>{policy.rules.length ? policy.rules.map((rule) => <span className={`rule-chip action-${rule.action.toLowerCase()} ${rule.enabled ? '' : 'rule-disabled'}`} key={rule.ruleId}><b>{rule.category}</b><span>{rule.action}</span></span>) : <span className="no-rules">No rules configured</span>}</div>
        <div className="policy-card-actions"><button className="policy-action" onClick={() => openEdit(policy)}>Edit</button><button className="policy-action" onClick={() => togglePolicy(policy)} disabled={busyId === policy._id}>{policy.enabled ? 'Disable' : 'Enable'}</button><button className="policy-action danger" onClick={() => removePolicy(policy)} disabled={busyId === policy._id}>Delete</button></div>
      </article>)}</div>}

    {dialog && <div className="policy-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
      <section className="policy-dialog" role="dialog" aria-modal="true" aria-labelledby="policy-dialog-title">
        <div className="dialog-heading"><div><div className="eyebrow">POLICY CONFIGURATION</div><h2 id="policy-dialog-title">{dialog.mode === 'create' ? 'Create policy' : 'Edit policy'}</h2><p>Choose actions for the supported detection categories.</p></div><button className="dialog-close" aria-label="Close" onClick={() => setDialog(null)}>×</button></div>
        {formError && <div className="policy-alert" role="alert">{formError}</div>}
        <form onSubmit={submit}>
          <label className="form-field">Policy name<input required maxLength="100" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
          <label className="form-field">Description <span className="optional-label">Optional</span><textarea maxLength="500" rows="2" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>
          <div className="form-rules-heading"><div><b>Rules</b><small>Actions are saved as policy configuration.</small></div><button type="button" className="add-rule-button" onClick={() => setForm((current) => ({ ...current, rules: [...current.rules, newRule()] }))}>＋ Add rule</button></div>
          {form.rules.length === 0 ? <div className="no-rules-editor">No rules yet. A policy with no rules will allow prompts to pass unchanged until later milestones add enforcement.</div> : <div className="rule-editor-list">{form.rules.map((rule, index) => <div className="rule-editor-row" key={rule.ruleId}>
            <label><span>Category</span><select value={rule.category} onChange={(event) => changeRule(index, 'category', event.target.value)}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
            <label><span>Action</span><select value={rule.action} onChange={(event) => changeRule(index, 'action', event.target.value)}>{actions.map((action) => <option key={action}>{action}</option>)}</select></label>
            <label className="rule-enabled"><input type="checkbox" checked={rule.enabled} onChange={(event) => changeRule(index, 'enabled', event.target.checked)} /><span>Active</span></label>
            <button type="button" className="remove-rule" aria-label={`Remove ${rule.category} rule`} onClick={() => setForm((current) => ({ ...current, rules: current.rules.filter((_, ruleIndex) => ruleIndex !== index) }))}>×</button>
          </div>)}</div>}
          <label className="policy-enabled-toggle"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm((current) => ({ ...current, enabled: event.target.checked }))} /><span><b>Policy enabled</b><small>Disabled policies are saved but not applied.</small></span></label>
          <div className="dialog-actions"><button type="button" className="button button-light" onClick={() => setDialog(null)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : dialog.mode === 'create' ? 'Create policy' : 'Save changes'}</button></div>
        </form>
      </section>
    </div>}
  </section>;
}
