<img src="assets/logo.png" alt="Still True logo: three stacked ticks" width="96">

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

Once the panel or the release check has shown a rule on an issue, it stays there until a person
answers it, even if the issue is edited so that it no longer matches. It also goes away if an
administrator changes what the rule matches.

## Install and try it

Judges can start here. Nothing needs to be built.

1. As a Jira administrator, open the install link in the Devpost submission, choose a Jira site
   and accept the permissions.
2. Open a space, then Space settings, Apps, **Still True rules**.
3. Press **Load sample data**. It adds six finance rules and five sample issues.
4. Open the issue "Add a fast path for small withdrawals". Press the apps button (hexagon) under
   the title and choose **Still True**. To show the panel on every issue in the space, open its
   "..." menu and choose **Show for all work items**.
5. Answer a rule, edit the description, then press **Check again**: the answer is voided.
6. In the space's tabs, open **More**, then **Still True release check**.
7. If Rovo is active on the site, open Rovo chat on the same issue, switch to the agent
   **Still True Rule Breaker** and choose "How could this issue break one of our rules?"

Leave the sample issues unassigned. If one is assigned to you, unassign it or turn off
the assignee check under Still True rules, otherwise you cannot clear its rules alone.

### Connect an outside AI tool (optional)

The app offers one read-only MCP tool, which returns the rules for an issue. Atlassian keeps
outside access off until an administrator turns it on. These steps come from
[Atlassian's guide](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/)
and have not been tried with this app yet.

1. Rovo must be active on the site.
2. In [Atlassian Administration](https://admin.atlassian.com/), open Apps, Sites, your site, then
   **Connected apps**. Select Still True and turn on its tool under **Tools**.
3. In your MCP client, add an HTTP server with this address:
   `https://mcp.atlassian.com/forge/3f7d1626-fd8f-46f8-ad8e-a9a1c44e474c`
4. Connect, sign in with your Atlassian account and choose the site.
5. Ask which rules an issue puts at risk, for example "Which Still True rules concern PAY-1?"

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

## Build it yourself

Status: deployed to production and shared by install link, but not yet installed from it.
The development version is installed on a demo site. Sample data, answering, voiding
after an edit, the release check, the audit record, the Rovo agent and the weekly personal
data report work there, and so does keeping a rule listed after its label is removed. The
assignee check, the erasure of a closed account, two people answering at once, the notice about
hidden issues and the re-creation of deleted sample issues have automated tests only. The MCP
tool has not been tried from an MCP client yet.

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
- An issue edited before anyone has opened its panel or run a release check is judged only on
  its new text and labels.
- If two people answer the same rule at the same moment, the later answer counts. Both are in
  the audit record.
- The audit record shows its newest 2000 entries. Older ones stay stored.
- The assignee rule is a guard, not proof: a user with edit rights can reassign an issue first.
  The audit record keeps the assignee at the time of each answer.
