# Issue tracker

GitHub Issues and Project 5 hold live state. `.scratch/dungeon-escape/` holds synchronized local mirrors.

## Identity

- Repository: `gvastethecreator/dungeon-escape`
- Project owner: `gvastethecreator`
- Project number: `5`
- Project title: `Dungeon Escape`
- Project URL: `https://github.com/users/gvastethecreator/projects/5`
- Local root: `.scratch/dungeon-escape/`

## Authority

- GitHub owns open or closed state, assignees, comments, dependencies, labels, and Project field values.
- Local files own the expanded brief, decisions, proof, and offline handoff.
- Shared fields must match: title, category, triage state, execution state, source, dependencies, acceptance criteria, and outcome.
- Do not copy the GitHub comment history into the mirror. Record durable decisions and proof under `## Sync log`.

## Local layout

- Spec: `.scratch/dungeon-escape/spec.md` (`PRD.md` remains compatible).
- Ticket mirrors: `.scratch/dungeon-escape/issues/<NN>-<slug>.md`. Never under `docs/`.
- Rejected requests: `.scratch/dungeon-escape/out-of-scope/<concept>.md`.
- Execution state: `.scratch/planning/`.
- Wayfinding mirrors: `.scratch/wayfinder/<effort-slug>/`.
- Hygiene archive: `.scratch/archive/<YYYY-MM-DD>-<slug>/`. Unique leftover docs, not tickets.

Each mirrored ticket starts with these fields:

```markdown
# <NN>: <title>

GitHub issue: <url-or-pending>
GitHub project: https://github.com/users/gvastethecreator/projects/5
Sync: pending | synced | conflict
Last synced: <ISO-8601-or-never>
Remote updated: <ISO-8601-or-unknown>
Category: bug | enhancement
Status: needs-triage | needs-info | ready-for-agent | ready-for-human | wontfix
Project status: Todo | In Progress | Done
Execution: queued | active | blocked | finished
Type: AFK | HITL
Source: <spec path, issue URL, or conversation>
Blocked by: <GitHub issue numbers or None>
```

## Sync protocol

1. Read the Issue, the Project item, and the local mirror before a mutation.
2. If both surfaces changed after `Last synced`, set `Sync: conflict` and stop.
3. Write the local draft with `Sync: pending` before remote creation.
4. Create or update the GitHub Issue. Use native parent and blocking relationships when they apply.
5. Add the Issue to Project `5` under `gvastethecreator`.
6. Set Project `Status` to `Todo`, `In Progress`, or `Done`.
7. Update the local identifiers, shared fields, timestamps, and `Sync: synced`.
8. If a step fails, record the failed step under `## Sync log`. Retry from the stored Issue URL.

Never create a second Issue because Project insertion, field editing, or local patching failed.

## GitHub commands

Pass `-R gvastethecreator/dungeon-escape` on every issue command. `gh` 2.106.0 supports `--parent`, `--blocked-by`, and by-name Project field edits.

```powershell
gh issue view <number> -R gvastethecreator/dungeon-escape --json number,title,state,body,labels,assignees,comments,updatedAt,url
gh project item-list 5 --owner gvastethecreator --limit 200 --format json --field Status
gh project item-add 5 --owner gvastethecreator --url <issue-url>
gh project item-edit 5 --owner gvastethecreator --url <issue-url> --field Status --value <Todo|In Progress|Done>
gh issue create -R gvastethecreator/dungeon-escape --title <title> --body-file <path> --parent <parent-number> --blocked-by <number,number>
gh issue edit <issue-number> -R gvastethecreator/dungeon-escape --parent <parent-number> --add-blocked-by <number>
gh api repos/gvastethecreator/dungeon-escape/issues/<number> --jq .issue_dependencies_summary.blocked_by
gh issue comment <number> -R gvastethecreator/dungeon-escape --body-file <path>
gh issue close <number> -R gvastethecreator/dungeon-escape
```

Omit `--parent` or `--blocked-by` when that relationship does not apply.

- Open blockers: `issue_dependencies_summary.blocked_by` counts open blockers only. `0` means startable. `total_blocked_by` includes closed blockers.
- Closing: post the proof with `gh issue comment`, then close. On an issue that is already closed, `gh issue close --comment` drops the comment and exits 0.

## Triage and implementation

- Triage updates one category label, one triage label, and the same local fields.
- Starting work assigns the Issue, sets Project status to `In Progress`, and sets local `Execution: active`.
- Verified completion posts proof, closes the Issue, sets Project status to `Done`, and sets local `Execution: finished`.
- A blocker keeps the Issue open. Record it on GitHub and set local `Execution: blocked`.

## Wayfinding

- Open the map as a GitHub Issue with `wayfinder:map`. Mirror it at `.scratch/wayfinder/<effort-slug>/map.md`.
- Decision tickets are native sub-issues. Mirror them under `.scratch/wayfinder/<effort-slug>/tickets/`.
- Use native blocked-by relationships. Mirror the same Issue numbers in `Blocked by:`.
- Claim a ticket with an assignee, Project status `In Progress`, and local `Execution: active`.
- Resolve a ticket with a GitHub comment and close, Project status `Done`, and a local `## Answer` plus sync log.
