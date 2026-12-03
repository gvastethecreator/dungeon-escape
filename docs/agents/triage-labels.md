# Triage labels

GitHub Issues use one category label and one triage label. Local mirrors record the same values.

## Categories

| Canonical category | GitHub label  | Meaning                     |
| ------------------ | ------------- | --------------------------- |
| `bug`              | `bug`         | Existing behavior is wrong  |
| `enhancement`      | `enhancement` | New behavior or improvement |

## Statuses

| Canonical status  | GitHub label      | Meaning                                   |
| ----------------- | ----------------- | ----------------------------------------- |
| `needs-triage`    | `needs-triage`    | Maintainer evaluation required            |
| `needs-info`      | `needs-info`      | Waiting for missing information           |
| `ready-for-agent` | `ready-for-agent` | Fully specified, ready for an AFK agent   |
| `ready-for-human` | `ready-for-human` | Requires human implementation or judgment |
| `wontfix`         | `wontfix`         | Deliberately not actioned                 |

## Project status

Project 5 `Status` values:

| Workflow state | Project value |
| -------------- | ------------- |
| Queued         | Todo          |
| Active         | In Progress   |
| Finished       | Done          |

When a skill changes a role, update the GitHub label and the local `Category:` or `Status:` field together. When work starts or finishes, update the Project item and the local `Project status:` field together.

Local `Execution:` is separate from triage `Status:`. Use `queued`, `active`, `blocked`, or `finished`.

## Workflow labels

- `spec`: parent specification for implementation tickets.
- `wayfinder:map`: parent decision map.

Do not create a second label with the same meaning.
