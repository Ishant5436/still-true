# Still True

Jira app for teams that move money. A team records the rules that must never break.
Before an issue that touches one is finished, a person has to show the rule still holds.

## What it does

- **Issue panel:** the rules this issue puts at risk, why each one matched, and the answers.
- **Release check:** every open rule check for a version.
- **Space settings:** rules, finance control templates, sample data, audit record.
- **Rovo agent and MCP tool:** read the rules for an issue. Neither can sign one off.

A rule applies to an issue that shares one of its labels or components, or whose text mentions
two of its keywords (or the only one, if the rule has just one).

An answer is voided when the rule text, or the summary, description, labels or
components of the issue, change. Comments and status changes void nothing.

## Personal data

The app stores the Atlassian account id of each person who answers a rule or edits one, and of
the issue's assignee at that moment. It stores no email address or picture, and looks names up
when it shows them. Everything stays in Atlassian's own app storage.

Once a week it reports those ids to Atlassian. If an account has been closed, its id is replaced
with `former-user` in the answers and in the audit record. The answer, reason and time stay, and
no rule check opens or closes. This is the only change ever made to the audit record.

The full policy is in [PRIVACY.md](PRIVACY.md).

Reasons, rule text and the rule owner are free text, which the app cannot check for names. Name
a team or role as the owner, and leave people's names out of reasons.

## Setup

Status: deployed to production and shared by install link, but not yet installed from it.
The development version is installed on a demo site. Sample data, answering, voiding
after an edit, the release check, the audit record, the Rovo agent and the weekly personal
data report work there. The assignee check and the erasure of a closed account have
automated tests only. The MCP tool has not been tried from an MCP client yet.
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

## Try it

1. As an administrator, open a space, then Space settings, Apps, **Still True rules**.
2. Press **Load sample data**.
3. Open the issue "Add a fast path for small withdrawals". Press the apps button (hexagon) under
   the title and choose **Still True**. To show the panel on every issue in the space, open its
   "..." menu and choose **Show for all work items**.
4. Answer a rule, edit the description, then press **Check again**: the answer is voided.
5. In the space's tabs, open **More**, then **Still True release check**.
6. On the same issue, open Rovo chat, switch to the agent **Still True Rule Breaker** and choose
   "How could this issue break one of our rules?"

Leave the sample issues unassigned. If one is assigned to you, unassign it or turn off
the assignee check under Still True rules, otherwise you cannot clear its rules alone.

## To confirm on the first deploy

- How a site administrator turns on external MCP access, to add to these steps.

## Known limits

- The release check reads at most 200 issues and says so when there are more.
- The assignee rule is a guard, not proof: a user with edit rights can reassign an issue first.
  The audit record keeps the assignee at the time of each answer.
