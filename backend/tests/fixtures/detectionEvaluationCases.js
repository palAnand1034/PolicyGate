function positive(category, text, match) {
  const start = text.indexOf(match);
  if (start < 0) throw new Error('Evaluation fixture match must be present in its text.');
  return { text, expected: [{ category, start, end: start + match.length }] };
}

function negative(text) {
  return { text, expected: [] };
}

export const DETECTION_EVALUATION_CASES = Object.freeze({
  EMAIL: [
    positive('EMAIL', 'Contact alice.smith+qa@example.co.uk', 'alice.smith+qa@example.co.uk'),
    positive('EMAIL', 'Ops address: ops_7@sub.example.org', 'ops_7@sub.example.org'),
    positive('EMAIL', 'Try A9-b@example-domain.com today', 'A9-b@example-domain.com'),
    positive('EMAIL', 'Message person123@company.io.', 'person123@company.io'),
    positive('EMAIL', 'User: test+tag@my-site.net', 'test+tag@my-site.net'),
    negative('No address was provided.'),
    negative('Malformed: user@localhost'),
    negative('Malformed: first..last@example.com'),
    negative('Malformed: user@example..com'),
    negative('Malformed: name.@example.com')
  ],
  PHONE: [
    positive('PHONE', 'Mobile: 9876543210', '9876543210'),
    positive('PHONE', 'India: +91 98765 43210', '+91 98765 43210'),
    positive('PHONE', 'Local: 098765-43210', '098765-43210'),
    positive('PHONE', 'India trunk: 09876543210', '09876543210'),
    positive('PHONE', 'US: +1 (415) 555-2671', '+1 (415) 555-2671'),
    positive('PHONE', 'UK: +44 20 7946 0958', '+44 20 7946 0958'),
    positive('PHONE', 'AU: 0061 412 345 678', '0061 412 345 678'),
    negative('Amount 1234567890'),
    negative('Date 2026-12-01'),
    negative('Account number 9988776655'),
    negative('Invoice number 98765-43210'),
    negative('Long reference 1234567890123456')
  ],
  API_KEY: [
    positive('API_KEY', 'key=sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456', 'sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456'),
    positive('API_KEY', 'key=ghp_1234567890abcdefghij', 'ghp_1234567890abcdefghij'),
    positive('API_KEY', 'key=github_pat_11AA22bb33CC44dd55EE66', 'github_pat_11AA22bb33CC44dd55EE66'),
    positive('API_KEY', `key=AIza${'A1'.repeat(17)}A`, `AIza${'A1'.repeat(17)}A`),
    positive('API_KEY', 'key=AKIA1234567890ABCDEF', 'AKIA1234567890ABCDEF'),
    positive('API_KEY', 'key=sk_live_abcdefghijklmnop', 'sk_live_abcdefghijklmnop'),
    positive('API_KEY', 'API_KEY=AbCdEfGh1234567890_xYz', 'AbCdEfGh1234567890_xYz'),
    negative('api_key=short'),
    negative('token=example'),
    negative('The secret token is stored safely.'),
    negative('ordinary_identifier_123456')
  ],
  PASSWORD: [
    positive('PASSWORD', 'password = "example"', 'example'),
    positive('PASSWORD', 'password: hunter2', 'hunter2'),
    positive('PASSWORD', 'DB_PASSWORD=TestOnly-42', 'TestOnly-42'),
    positive('PASSWORD', '{"password": "jsonExample"}', 'jsonExample'),
    positive('PASSWORD', "{\"pwd\":'oneTimeSample'}", 'oneTimeSample'),
    positive('PASSWORD', 'PASSWORD = password', 'password'),
    negative('Please reset your password before continuing.'),
    negative('A password manager can help.'),
    negative('The word password appears here.'),
    negative('password ='),
    negative('DB_PASSWORD=""')
  ]
});
