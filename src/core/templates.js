// Starting controls for teams that move money. Teams edit them to fit their system.
const control = (id, severity, title, statement, labels, keywords) => ({
  id,
  severity,
  title,
  statement,
  labels,
  keywords,
  components: [],
  owner: 'Unassigned',
});

export const TEMPLATES = [
  control('dual-approval', 'critical', 'Dual approval for money leaving',
    'Money leaves the platform only after two different people approve it.',
    ['withdrawals', 'payouts'], ['withdrawal', 'payout']),
  control('separation-of-duties', 'critical', 'Separation of duties',
    'The person who raises a payment or refund cannot also approve it.',
    ['approvals', 'refunds'], ['approver', 'refund']),
  control('audit-trail', 'high', 'Permanent record of balance changes',
    'Every change to a balance or limit leaves a record that nobody can edit or delete.',
    ['ledger', 'limits'], ['balance', 'ledger']),
  control('no-double-spend', 'critical', 'A retry never pays twice',
    'Retrying or replaying a request never moves the same money a second time.',
    ['payments', 'webhooks'], ['retry', 'webhook', 'idempotency']),
  control('aggregate-limits', 'high', 'Limits apply to the total',
    'A limit applies to the sum of all transfers by one customer in the period, not to each transfer alone.',
    ['limits', 'withdrawals', 'payouts'], ['limit', 'threshold']),
  control('reconciliation', 'medium', 'Every entry reconciles',
    'Every internal ledger entry can be matched to an external settlement record.',
    ['ledger', 'settlement'], ['settlement', 'reconciliation']),
];
