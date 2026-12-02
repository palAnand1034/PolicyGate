import { useEffect, useState } from 'react';
import { getAuditEvent, getAuditEvents } from '../../services/api.js';
import './audit.css';

const emptyPage = { events: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } };

export default function AuditLogsPage() {
  const [filters, setFilters] = useState({ outcome: '', category: '', from: '', to: '' });
  const [applied, setApplied] = useState({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState(emptyPage);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAuditEvents({ ...applied, page, pageSize: 20 }).then((result) => {
      if (active) setData(result);
    }).catch((failure) => {
      if (active) setError(failure.message || 'Audit events could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [applied, page]);

  async function openDetail(id) {
    setDetail(null);
    setDetailLoading(true);
    try { setDetail(await getAuditEvent(id)); }
    catch (failure) { setError(failure.message || 'Audit event could not be loaded.'); }
    finally { setDetailLoading(false); }
  }

  const outcomeLabel = (event) => event.outcome ?? event.status;
  return <section className="audit-page">
    <div className="page-heading audit-heading"><div><div className="eyebrow">SECURITY OPERATIONS</div><h1>Audit Logs</h1><p>Review live Gateway decisions without exposing prompt content.</p></div></div>
    <div className="audit-privacy" role="note"><span>◇</span><div><b>Privacy by design</b><p>Audit records intentionally exclude original prompts, sensitive values, sanitized prompts, provider responses, and placeholder mappings.</p></div></div>
    <form className="audit-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setApplied({ ...filters }); }}>
      <label>Outcome<select aria-label="Outcome" value={filters.outcome} onChange={(event) => setFilters({ ...filters, outcome: event.target.value })}><option value="">All outcomes</option>{['ALLOWED', 'SANITIZED', 'BLOCKED', 'ERROR'].map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Category<select aria-label="Category" value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}><option value="">All categories</option>{['EMAIL', 'PHONE', 'API_KEY', 'PASSWORD'].map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>From<input aria-label="From date" type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })}/></label>
      <label>To<input aria-label="To date" type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })}/></label>
      <button className="button button-primary" type="submit">Apply filters</button>
      <button className="button button-light" type="button" onClick={() => { const cleared = { outcome: '', category: '', from: '', to: '' }; setFilters(cleared); setApplied({}); setPage(1); }}>Clear</button>
    </form>
    <div className="audit-card">
      <div className="audit-card-heading"><div><h2>Recent Gateway activity</h2><p>{data.pagination.total} event{data.pagination.total === 1 ? '' : 's'} found</p></div><span>Newest first</span></div>
      {loading ? <div className="audit-state" role="status">Loading audit events…</div> : error ? <div className="audit-state audit-error" role="alert">{error}</div> : data.events.length === 0 ? <div className="audit-state"><b>{Object.values(applied).some(Boolean) ? 'No matching events' : 'No audit events yet'}</b><p>{Object.values(applied).some(Boolean) ? 'Try changing or clearing the filters.' : 'Live Gateway requests will appear here when audit storage is available.'}</p></div> : <>
        <div className="audit-table-wrap"><table className="audit-table"><thead><tr><th>Time</th><th>Outcome</th><th>Decision</th><th>Categories</th><th>Provider</th><th>Replacements</th><th></th></tr></thead><tbody>{data.events.map((event) => <tr key={event.eventId}><td>{new Date(event.timestamp).toLocaleString()}</td><td><span className={`audit-badge badge-${outcomeLabel(event)?.toLowerCase()}`}>{outcomeLabel(event)}</span></td><td><b>{event.policyDecision ?? '—'}</b><small>{event.reasonCode ?? event.errorCode ?? '—'}</small></td><td>{event.matchedCategories?.length ? event.matchedCategories.map((category) => <span className="audit-category" key={category}>{category}</span>) : '—'}</td><td>{event.provider?.name ?? '—'}</td><td>{event.replacementCounts?.length ? event.replacementCounts.map((item) => `${item.category}: ${item.count}`).join(', ') : '—'}</td><td><button className="audit-detail-button" onClick={() => openDetail(event.eventId)}>Details</button></td></tr>)}</tbody></table></div>
        <div className="audit-pagination"><span>Page {data.pagination.page} of {Math.max(1, data.pagination.totalPages)}</span><div><button disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><button disabled={page >= data.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
      </>}
    </div>
    {(detail || detailLoading) && <div className="audit-modal-backdrop" role="presentation" onClick={() => setDetail(null)}><section className="audit-modal" role="dialog" aria-modal="true" aria-label="Audit event details" onClick={(event) => event.stopPropagation()}><button className="audit-modal-close" aria-label="Close details" onClick={() => setDetail(null)}>×</button><h2>Audit event details</h2>{detailLoading ? <p>Loading event…</p> : <dl>{[['Event ID', detail.eventId], ['Request ID', detail.requestId], ['Timestamp', new Date(detail.timestamp).toLocaleString()], ['Outcome', outcomeLabel(detail)], ['Decision', detail.policyDecision ?? '—'], ['Reason', detail.reasonCode ?? detail.errorCode ?? '—'], ['Provider', detail.provider?.name ?? 'Not invoked'], ['Categories', detail.matchedCategories?.join(', ') || 'None'], ['Policy rules', detail.policyReferences?.map((item) => `${item.category}: ${item.action} (${item.policyId}/${item.ruleId})`).join('; ') || 'None'], ['Policy versions', detail.policyVersions?.map((item) => `${item.policyId}: v${item.version}`).join(', ') || 'None'], ['Replacement counts', detail.replacementCounts?.map((item) => `${item.category}: ${item.count}`).join(', ') || 'None'], ['Duration', detail.durationMs == null ? '—' : `${detail.durationMs} ms`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}<p className="audit-modal-note">Prompt text and sensitive values are never included in audit details.</p></section></div>}
  </section>;
}
