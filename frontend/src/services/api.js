const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api';

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
  });
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message ?? 'The API request failed.');
  return result;
}

/** Fetch the real backend health response; failures are surfaced to the UI. */
export async function getHealth() {
  return apiRequest('/health');
}

export async function getPolicies() {
  return (await apiRequest('/policies')).policies;
}

export async function runSimulation(simulation) {
  return apiRequest('/simulation/run', { method: 'POST', body: JSON.stringify(simulation) });
}

export async function getTestBenchSuite() {
  return (await apiRequest('/test-bench/suite')).suite;
}

export async function runTestBench(policySource) {
  return apiRequest('/test-bench/run', { method: 'POST', body: JSON.stringify(policySource) });
}

export async function createPolicy(policy) {
  return (await apiRequest('/policies', { method: 'POST', body: JSON.stringify(policy) })).policy;
}

export async function updatePolicy(id, policy) {
  return (await apiRequest(`/policies/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(policy) })).policy;
}

export async function setPolicyEnabled(id, enabled) {
  return (await apiRequest(`/policies/${encodeURIComponent(id)}/status`, {
    method: 'PATCH', body: JSON.stringify({ enabled })
  })).policy;
}

export async function deletePolicy(id) {
  return apiRequest(`/policies/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function getAuditEvents(filters = {}) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value !== undefined));
  return apiRequest(`/audit${params.size ? `?${params}` : ''}`);
}

export async function getAuditEvent(id) {
  return (await apiRequest(`/audit/${encodeURIComponent(id)}`)).event;
}
