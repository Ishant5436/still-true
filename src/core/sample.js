// Demo issues. They rely on labels and words only, so loading them needs no
// component or version setup in the project.
export const SAMPLE_ISSUES = [
  {
    summary: 'Add a fast path for small withdrawals',
    description: 'Withdrawals under 100 skip the approval queue and are paid out immediately.',
    labels: ['withdrawals'],
  },
  {
    summary: 'Retry failed payout webhooks automatically',
    description: 'When the bank does not answer, send the payout request again up to five times.',
    labels: ['payouts', 'webhooks'],
  },
  {
    summary: 'Let support staff approve the refunds they raise',
    description: 'Cuts waiting time: one person can open and approve a refund.',
    labels: ['refunds'],
  },
  {
    summary: 'Show balance history on the account page',
    description: 'Read-only chart of past balances for the customer.',
    labels: ['account-page'],
  },
  {
    summary: 'Update the footer copyright year',
    description: 'Text change on the marketing site.',
    labels: ['website'],
  },
];

export const toAdf = (text) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
