const OUTCOMES = new Set(['ALLOWED', 'SANITIZED', 'BLOCKED', 'ERROR']);
const DECISIONS = new Set(['ALLOW', 'REDACT', 'BLOCK']);
const CATEGORY = /^[A-Z][A-Z0-9_:-]{0,63}$/;

export function validateAuditQuery(req, res, next) {
  const { page = '1', pageSize = '20', decision, category, from, to } = req.query;
  const outcome = req.query.outcome ?? req.query.status;
  const pageNumber = Number(page);
  const sizeNumber = Number(pageSize);
  if (!/^\d+$/.test(String(page)) || !Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 1_000_000 ||
      !/^\d+$/.test(String(pageSize)) || !Number.isInteger(sizeNumber) || sizeNumber < 1 || sizeNumber > 100) {
    return res.status(400).json({ error: { code: 'INVALID_AUDIT_QUERY', message: 'Page must be positive and pageSize must be between 1 and 100.' } });
  }
  if (outcome && !OUTCOMES.has(outcome)) return res.status(400).json({ error: { code: 'INVALID_AUDIT_QUERY', message: 'Outcome filter is not supported.' } });
  if (decision && !DECISIONS.has(decision)) return res.status(400).json({ error: { code: 'INVALID_AUDIT_QUERY', message: 'Decision filter is not supported.' } });
  if (category && !CATEGORY.test(category)) return res.status(400).json({ error: { code: 'INVALID_AUDIT_QUERY', message: 'Category filter is not supported.' } });
  const parseDate = (value, { endOfDay = false } = {}) => {
    if (!value) return undefined;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z)?$/.test(value)) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    if (value.length === 10 && date.toISOString().slice(0, 10) !== value) return null;
    if (value.length === 10 && endOfDay) date.setUTCHours(23, 59, 59, 999);
    return date;
  };
  const start = parseDate(from);
  const end = parseDate(to, { endOfDay: true });
  if (start === null || end === null || (start && end && start > end)) {
    return res.status(400).json({ error: { code: 'INVALID_AUDIT_QUERY', message: 'Date filters must be valid UTC dates with from no later than to.' } });
  }
  req.auditQuery = { page: pageNumber, pageSize: sizeNumber, ...(outcome ? { outcome } : {}), ...(decision ? { decision } : {}), ...(category ? { category } : {}), ...(start ? { from: start } : {}), ...(end ? { to: end } : {}) };
  next();
}
