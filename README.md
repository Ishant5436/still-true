<img src="assets/logo.png" alt="Still True logo: three stacked ticks" width="96">

# Still True

Jira app for teams that move money. A team records the rules that must never break.
Before an issue that touches one is finished, a person has to show the rule still holds. Add the
workflow check, and Jira itself refuses to close the issue until they have.

## What it does

- **Issue panel:** the rules this issue puts at risk, why each one matched, and the answers. When
  an answer is voided, it shows the text before and after the edit. In the right column of every
  issue, **Rule checks** shows how many are still open.
- **Workflow check:** stops an issue from moving, for example to Done, while a rule on it is open.
  An administrator adds it to the workflow steps that need it.
- **Release check:** every open rule check for a version.
- **Space settings:** rules, finance control templates, sample data, audit record.
- **Rovo agent:** a button in the panel opens it on that issue. It argues how the change could break
  a rule, and it reads for meaning, so it can raise a rule that the word match missed. It must quote
  the issue, the app checks that the quote is really there, and a person confirms before anything is
  raised. It can never answer a rule or sign one off.
- **MCP tool:** the same lookup for outside AI tools, read-only.

A rule applies to an issue that shares one of its labels or components, or whose text mentions one
of its keywords together with one of its risk words: "delete" and "ledger", for example. The two
must share a sentence, or one of them must be in the summary. Word forms count, so "retry" also
finds "retries". A rule without risk words needs two of its keywords (or the only one it has).
Matching reads words, not meaning, so it can miss an issue that is worded differently. The agent
can look for those. You can also add your team's own words, or a label.

An answer is voided when the rule text, or the summary, description, labels or
components of the issue, change. Comments and status changes void nothing.

The app checks an issue as soon as it is created or edited. A rule that matches stays on the issue
until a person answers it, even if the issue is edited again so that it no longer matches. It also
goes away if an administrator changes what the rule matches. A rule that the agent raised stays
even then.

## Install and try it

Judges can start here. Nothing needs to be built.

1. As a Jira administrator, open the install link in the Devpost submission, choose a Jira site
   and accept the permissions.
2. Open a space, then Space settings, Apps, **Still True rules**.
3. Press **Load sample data**. It adds six finance rules and six sample issues.
4. Open the issue "Add a fast path for small withdrawals". In the right column, under **Apps**,
   **Still True** says "2 open". Click it to see both rules. For a wider view, press the apps button
   (hexagon) under the title and choose **Still True**. To show that view on every issue in the
   space, open its "..." menu and choose **Show for all work items**.
5. Answer a rule, edit the description, then press **Check again**: the answer is voided, and the
   panel shows what changed.
6. In the space's tabs, open **More**, then **Still True release check**.
7. If Rovo is active on the site, go back to the issue and press **Ask how this could break a
   rule**. The agent **Still True Rule Breaker** opens and argues against the change.
8. Open the issue "Cash out an account when the customer leaves". It breaks a rule without using any
   of its words, so Still True says "None matched". Press **Look for rules the words missed**. The
   agent shows each rule it would raise and the words it relies on. Press **Confirm selected**:
   the rule is now on the issue, and stays open until a person answers it.
9. To make Jira enforce the answers: open Space settings, **Workflows**, **Edit workflow**. Select
   the transition into Done, press **+** next to **Validate details**, choose **Still True rules are
   answered**, then **Select**, **Add** and **Update workflow**. Now try to move the issue to Done
   while a rule is open: Jira refuses and names the rule. If other spaces share the workflow, the
   check runs there too, and lets every issue through where no rules exist. These steps are for
   company-managed spaces.

Leave the sample issues unassigned. If one is assigned to you, unassign it or turn off
the assignee check under Still True rules, otherwise you cannot clear its rules alone.

### Connect an outside AI tool (optional)

The app offers one read-only MCP tool, which returns the rules for an issue. An outside tool cannot
raise or answer one. Atlassian keeps outside access off until an administrator turns it on. These steps follow
[Atlassian's guide](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/),
and we tested them with this app from an outside MCP client on 22 December 2026.

1. Rovo must be active on the site.
2. In [Atlassian Administration](https://admin.atlassian.com/), open Apps, Sites, your site, then
   **Connected apps**. Select Still True, open its details and press **Enable tools** under
   **Tools**.
3. In your MCP client, add an HTTP server with this address:
   `https://mcp.atlassian.com/forge/3f7d1626-fd8f-46f8-ad8e-a9a1c44e474c`
4. Connect, sign in with your Atlassian account and choose the site. The first time the tool runs,
   Atlassian asks you on one more page to let Still True act for you. Accept, then ask again.
5. Ask which rules an issue puts at risk, for example "Which Still True rules concern PAY-1?"

## Personal data

The app stores the Atlassian account id of each person who answers a rule, edits one or confirms one
that the agent raises, and of the issue's assignee when a rule is answered. It stores no email address or picture, and looks names up
when it shows them. Everything stays in Atlassian's own app storage.

Once a week it reports those ids to Atlassian. If an account has been closed, its id is replaced
with `former-user` in the answers and in the audit record. The answer, reason and time stay, and
no rule check opens or closes. This is the only change ever made to the audit record.

The full policy is in [PRIVACY.md](PRIVACY.md).

Reasons, rule text and the rule owner are free text, which the app cannot check for names. Name
a team or role as the owner, and leave people's names out of reasons. A rule that the agent raises
is stored with the words it quotes from the issue. No other issue text is stored.

## Build it yourself

Status: version 3.7.0 is in production, shared by install link and installed on two sites.

Checked by hand in the production version:

- loading the sample data, answering a rule, and voiding that answer after an edit, with the text
  before and after;
- the workflow check, the release check, the audit record and the count in the right column;
- the agent: it argues against a change, finds a rule that no word matched, raises nothing when its
  card is cancelled or the issue is harmless, and leaves an answered rule alone;
- a rule the agent raised: it shows in the panel and in the release check, Jira refuses to close the
  issue and names the rule, and lets it close once a person has answered;
- the MCP tool, from an outside client.

Checked by hand in the development version: the weekly personal data report, finding a rule for an
issue without labels, and keeping a rule on an issue after an edit.

These have automated tests only: the assignee check, the erasure of a closed account, two people
answering at once, the notice about hidden issues, the re-creation of deleted sample issues, edits
made on the same screen as a move, a late reply to an older release check, a quote that is not in
the issue, two rules with one title, and raising a rule without permission to edit the issue.

The Atlassian CLI needs Node 24.22.1 or newer. Run it through `npx`, because a
`forge` command from another toolchain may already be on the path.
If another Node install takes over (the CLI then reports an unsupported version),
start each command below with `nvm exec 24`.

```bash
nvm install 24
```

```bash
npm install
```

```bash
npm test
```

```bash
npx -y @forge/cli@16 login
```

```bash
npx -y @forge/cli@16 register
```

```bash
npx -y @forge/cli@16 lint
```

```bash
npx -y @forge/cli@16 deploy --environment production
```

```bash
npx -y @forge/cli@16 install --environment production --product jira
```

## Known limits

- The release check reads at most 200 issues and says so when there are more.
- It also says so when the release may have issues you cannot see. An issue hidden from the app
  itself cannot be noticed.
- The check of a new or edited issue takes a few seconds. If the issue is edited again before that,
  it is judged only on its new text and labels. So is an issue from before the app was installed that
  nobody has opened or edited since.
- The agent can be wrong: it can miss a rule, or raise one that is not at risk. That is why a person
  confirms every rule it raises, and only a person can answer one.
- The workflow check protects only the steps it was added to, and Jira's workflow administrators can
  remove it. If it cannot read the rules, it refuses the move. It was tried in a company-managed
  space only, and Atlassian still labels this kind of check a preview.
- The text before and after covers the summary, description and labels, not components or the rule.
- If two people answer the same rule at the same moment, the later answer counts. Both are in
  the audit record.
- The audit record shows its newest 2000 entries. Older ones stay stored.
- The assignee rule is a guard, not proof: a user with edit rights can reassign an issue first.
  The audit record keeps the assignee at the time of each answer.
