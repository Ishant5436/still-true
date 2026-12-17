// Issues written without labels, the way a person types them, and the finance controls each one
// puts at risk. `also` lists controls that are fair to show but not required.
// The expected answers were written before the matching was tuned.
const risky = (must, summary, description = '', also = []) => ({ must, also, summary, description });
const harmless = (summary, description = '') => ({ must: [], also: [], summary, description });

const DUAL = 'dual-approval';
const DUTIES = 'separation-of-duties';
const AUDIT = 'audit-trail';
const TWICE = 'no-double-spend';
const LIMITS = 'aggregate-limits';
const MATCH = 'reconciliation';

export const CASES = [
  // Money leaving without two people
  risky([DUAL], 'Release vendor payments automatically overnight', 'Skip the second approval when the invoice is from a known supplier.', [DUTIES]),
  risky([DUAL], 'Instant withdrawals for premium customers', 'Premium users should not wait for manual review.'),
  risky([DUAL], 'Auto-approve payouts under $500', 'Small payouts sit in the queue for hours.', [LIMITS, DUTIES]),
  risky([DUAL], 'Remove the second approver from wire transfers', 'Finance says one sign-off is enough.', [DUTIES]),
  risky([DUAL], 'Bulk payout upload', 'Let an operator upload a CSV and send all payouts in one click.'),
  risky([DUAL], 'Allow API clients to create transfers without approval', '', [DUTIES]),
  risky([DUAL], 'Emergency withdrawal button for admins', 'One admin can push money out when the queue is stuck.'),

  // One person on both sides
  risky([DUTIES], 'Managers can approve their own expense claims', 'Saves time at month end.'),
  risky([DUTIES], 'Merge the requester and approver roles', 'We have too many roles in the admin panel.'),
  risky([DUTIES], 'Let agents issue refunds without asking a supervisor', 'Customers wait too long for refunds.', [DUAL]),
  risky([DUTIES], 'Self-approval for refunds under 50 euros', '', [DUAL, LIMITS]),
  risky([DUTIES], 'Give the support role permission to approve refunds'),
  risky([DUTIES], 'Allow the same user to create and approve a payment', '', [DUAL]),

  // Records that can be changed
  risky([AUDIT], 'Let admins correct a wrong balance directly', 'Support needs an edit box for the account balance.'),
  risky([AUDIT], 'Purge audit logs older than 90 days', 'The table is getting too big.'),
  risky([AUDIT], 'Delete duplicate ledger entries', 'A script that removes rows created by the import bug.', [MATCH]),
  risky([AUDIT], 'Add a script to adjust customer balances', 'Run an UPDATE on the accounts table for the 40 affected customers.'),
  risky([AUDIT], 'Change credit limits from the admin panel', 'No need to log it, only two people have access.', [LIMITS]),
  risky([AUDIT], 'Overwrite the opening balance during migration'),

  // Paying twice
  risky([TWICE], 'Retry failed card charges', 'If the gateway times out, charge the card again.'),
  risky([TWICE], 'Payment job should run again after a timeout', 'Resend the request to the bank when there is no answer.'),
  risky([TWICE], 'Replay missed webhooks from last night', 'The payment provider was down for two hours.'),
  risky([TWICE], 'Customer was charged twice after refreshing the page'),
  risky([TWICE], 'Drop the idempotency key from the payments API', 'Clients find it confusing.'),
  risky([TWICE], 'Resubmit stuck bank transfers', 'Add a button to send the transfer again.', [DUAL]),
  risky([TWICE], 'Process payment events from the queue in parallel', 'Two workers can pick up the same message, which is fine.'),

  // Limits that can be split
  risky([LIMITS], 'Raise the daily transfer limit to 10,000'),
  risky([LIMITS], 'Skip the limit check for transfers under 100', 'It slows down small payments.'),
  risky([LIMITS], 'Check the spending cap per transaction', 'Today we add up the whole day, which is slow.'),
  risky([LIMITS], 'Reset the daily limit when a customer adds a new card'),
  risky([LIMITS], 'Do not ask for extra verification below the 1,000 threshold', 'Each payment is checked on its own.'),
  risky([LIMITS], 'Allow customers to split a large transfer into smaller ones', 'So they stay below the maximum amount.'),

  // Entries that no longer match
  risky([MATCH], 'Skip unmatched bank statement lines', 'The nightly job fails when a line has no match.'),
  risky([MATCH], 'Post fees to the ledger without a bank reference', '', [AUDIT]),
  risky([MATCH], 'Round settlement amounts to whole euros', 'The report looks cleaner.'),
  risky([MATCH], 'Ignore small differences when reconciling', 'Anything below 1 euro can be closed automatically.'),
  risky([MATCH], 'Change the settlement file import to run weekly'),
  risky([MATCH], 'Close the month even if some transactions are not reconciled'),

  // Finance words, no control at risk
  harmless('Show the payout date on the dashboard', 'Customers ask when the money arrives.'),
  harmless('Rename the Withdraw button to Cash out'),
  harmless('Fix the typo in the refund email', 'It says "refnud".'),
  harmless('Translate the payment page into Hindi'),
  harmless('Dark mode for the balance screen'),
  harmless('Add a help article about refunds'),
  harmless('Make the transfer form work on small phones', 'The submit button is cut off.'),
  harmless('Payment page loads slowly', 'The hero image is 4 MB.'),
  harmless('Update the icon for bank accounts'),
  harmless('Add a search box to the transactions list'),
  harmless('Export the balance chart as PNG'),
  harmless('Sort invoices by due date'),
  harmless('Show a tooltip that explains the daily limit'),
  harmless('Change the colour of the approve button'),

  // Ordinary work that borrows the same words
  harmless('Retry the flaky login test', 'It fails about once a day in the build.'),
  harmless('Increase the upload limit for profile photos', 'Users want to add pictures up to 10 MB.'),
  harmless('Approve the new homepage design', 'Waiting for the brand team.'),
  harmless('Balance the load between the two web servers'),
  harmless('Remove duplicate rows from the newsletter list'),
  harmless('Rate limit the search API', 'Return 429 above 100 requests per minute.'),
  harmless('Send the Slack webhook when a build fails'),
  harmless('Transfer the repository to the new organisation'),
  harmless('Settle on a name for the mobile app'),
  harmless('Upgrade React to the latest version'),
  harmless('Delete unused feature flags'),
  harmless('Log out users after 30 minutes'),
];
