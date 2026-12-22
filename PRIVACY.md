# Still True privacy policy

Last updated: 22 December 2026

Still True is a Jira app. Teams use it to write down rules that must never break, and to record
who checked each rule on an issue. This page says what the app stores and what happens to it.

## What the app stores

- **Account IDs.** The Atlassian account ID of each person who answers a rule, who changes the
  rules, or who confirms a rule that the Rovo agent raises, and of the person the issue was assigned
  to when a rule was answered.
- **Answers.** The answer, the reason the person typed, and the date and time.
- **Rules.** The text, owner, labels, components, keywords and risk words your team enters.
- **References to issues.** The ID and key of each answered issue, and one-way hashes of its
  summary, description, labels and components. The hashes show that an issue has changed.
  They do not contain its text.
- **Rules already on an issue.** The IDs of the issues on which a rule matched or was shown, so that
  editing an issue cannot make an open rule disappear.
- **Rules the agent raised.** Which rule, the words that the agent quoted from the issue, and its
  reason. The audit record keeps them too. This quote is the only issue text that the app stores.

The app reads an issue when it is created or edited, to see which rules it matches, and when
someone opens it, to show how many rule checks are open.

When someone runs the release check, the app also asks Jira whether the release has issues that
person cannot see. It shows only that some may be hidden, and stores nothing about them.

When an answer is voided, the app asks Jira for the issue's change history, so that it can show
what the text was before and what it is now. It stores none of that text. If an administrator adds
the workflow check, the app also reads the issue each time someone moves it through that step, and
the message it shows names only your rules.

The app does not store email addresses or profile pictures, or any issue text apart from the quotes
above. Jira looks up people's names when a page is shown.

Reasons, rule text and rule owners are free text. Please do not put personal details in them.

## Where it is stored

All of it is kept in the app storage that Atlassian provides for your site. The app has no server
of its own and does not send your data to any other company.

If someone uses the Rovo agent, the issue's summary and description, the parts of them that changed
since a voided answer, the rules of that Jira space, and the reasons given in current answers are
passed to Atlassian's Rovo. If your administrator connects an outside AI tool to the app's MCP tool,
the same information goes to that tool when it asks about an issue.

## What the developer can see

The app has no feature that shows the developer your rules or answers. If your site shares log
access, the developer can see technical logs: error messages, counts, and the keys of sample
issues. The app does not write account IDs, reasons or issue text to its logs.

## How long it is kept

- Answers and the audit record are kept for as long as the app is installed.
- Once a week, the app tells Atlassian which account IDs it holds. If an account has been closed,
  the app replaces its ID with "former-user". The answer, reason and date stay.
- After the app is uninstalled, Atlassian's documentation says it keeps the stored data for
  28 days.

## Your choices

An administrator can export the audit record as CSV under Space settings, Still True rules.
To ask a question, or to have something corrected or removed, use the contact below.

## Contact

Open an issue at https://github.com/Ishant5436/still-true/issues. Issues there are public, so
please leave out personal details and anything confidential from your Jira site.
