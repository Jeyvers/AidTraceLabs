# Programmes and milestones

This page describes how programmes and milestones fit into AidTrace 2.0, what is implemented today, and the rules that programme and milestone work must follow. It documents behavior only. It does not add routes, states, or public fields.

## Status at a glance

| Area                                                  | Status in `main`                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------- |
| `programmes` table (migration 018)                    | Implemented. Each programme belongs to exactly one organization.          |
| Disbursement batches linked to a programme            | Implemented in the schema (migration 018). No batch routes yet.           |
| Organization membership roles and capabilities        | Pure policy in `server/organization-policy.ts`; not yet called by routes. |
| Programme API routes (issue #249)                     | **Not implemented.** `/api/programmes` returns `404`.                     |
| Milestone schema and status workflow (issue #253)     | **Not implemented.** `/api/milestones` returns `404`.                     |
| Independent verification of a reported milestone      | **Not implemented.** No reviewer role or route exists.                    |
| Public programme or milestone fields on `/api/*` APIs | **Not implemented**, and out of scope for this page.                      |

The examples below use only routes and modules that exist. Anything marked as a rule for future work is guidance for contributors implementing issues #249 and #253; it is not a description of live behavior. Update this page in the same pull request that lands either feature.

## Programme ownership

A programme is owned by an organization, not by an individual wallet. Migration [`018_disbursement_batches.sql`](../migrations/018_disbursement_batches.sql) creates:

- `programmes (id, organization_wallet, name, created_at)`, where `organization_wallet` references `organizations(wallet_address)` and `name` must not be blank.
- `UNIQUE (id, organization_wallet)`, which lets other tables require that a referenced programme belongs to the same organization.
- `disbursement_batches.programme_id`, with a composite foreign key `(programme_id, organization_wallet)` to `programmes (id, organization_wallet)`. A batch cannot point at another organization's programme.

Programmes are created only by migrations, seeds, or tests today. There is no HTTP route that creates, reads, updates, or deletes a programme, and no capability in the membership policy grants programme access.

### Who may act for an organization

Organization membership is described in [API](api.md) and [backend design](backend-design.md). The default-deny policy in [`server/organization-policy.ts`](../server/organization-policy.ts) defines four roles:

| Role       | Capabilities                                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `owner`    | `organization:read`, `record:read`, `record:create`, `record:update`, `record:verify`, `record:void`, `audit:read`, `member:manage` |
| `manager`  | `organization:read`, `record:read`, `record:create`, `record:update`, `record:verify`, `record:void`, `audit:read`                  |
| `recorder` | `organization:read`, `record:read`, `record:create`, `record:update`, `record:verify`                                               |
| `auditor`  | `organization:read`, `record:read`, `audit:read`                                                                                    |

`canPerform(membership, organizationWallet, capability)` returns `true` only when the membership belongs to the target organization, the role is known, and the role grants the capability. A membership in one organization never grants anything in another, and an unknown role grants nothing. The policy does not read the database or session; no route calls it yet, so it defines the rules that new organization-scoped routes must apply.

```ts
import { canPerform } from '../server/organization-policy.js';

const membership = { organizationWallet: ORG_A, role: 'manager' };
canPerform(membership, ORG_A, 'record:create'); // true
canPerform(membership, ORG_B, 'record:create'); // false: another organization
canPerform({ organizationWallet: ORG_A, role: 'auditor' }, ORG_A, 'record:create'); // false
```

There are no `programme:*` or `milestone:*` capabilities yet. Programme and milestone routes must add explicit capabilities to this policy rather than reuse the global `admin` role or a record capability by accident.

### Rules for programme routes (issue #249)

When programme routes are added, they must:

- Scope every query to the session's active organization, so one organization can never read or change another organization's programmes. A programme outside the caller's organization should be indistinguishable from a missing one.
- Allow create, read, and update only to members whose role grants an explicit programme capability.
- Reject invalid dates and blank names with `400`.
- Append an audit event with the actor and time for every change, keeping earlier history.
- Keep committed, approved, allocated, and disbursed amounts as separate values. Corrections append history; they do not overwrite earlier figures.

## Milestones

No milestone table, module, or route exists in `main`. A request to a milestone path reaches the API's catch-all handler:

```http
POST /api/milestones/example/transitions HTTP/1.1

HTTP/1.1 404 Not Found
{ "error": "Route not found." }
```

Do not describe milestone states, transitions, or amounts to users, donors, or beneficiaries until issue #253 is merged.

### Rules for the milestone workflow (issue #253)

The milestone workflow must keep planned, reported, and reviewed deliverables as separate, reviewable facts:

- **Explicit transitions.** The allowed transitions are a fixed table in code. Any transition that is not in the table returns `409` and changes nothing.
- **Ownership.** A milestone belongs to one organization (directly or through a programme in that organization). Only members of that organization with an explicit milestone capability may move it through the organization-owned states.
- **Audit.** Every transition records the actor, time, previous state, and new state. History is appended, never rewritten.
- **Separate amounts.** Committed, approved, allocated, and disbursed amounts stay separately represented. Corrections append history.

The exact state names and transition table will be defined by the merged implementation of issue #253 and documented here at that time.

## Completion is not independent verification

These are different facts and must never be merged into one status or one label:

| Fact                                 | Who asserts it                                        | What it means                                                                                                             | Exists today |
| ------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Payment recorded                     | Active organization member or admin                   | The organization says it sent a payment.                                                                                  | Yes          |
| Payment verified                     | Any signed-in wallet running the Horizon check        | The recorded transaction matches the ledger on the selected network. See [payment verification](payment-verification.md). | Yes          |
| Milestone marked complete (reported) | The organization that owns the milestone              | The organization claims the deliverable is done. It is a self-report.                                                     | No           |
| Delivery independently verified      | A reviewer who is not part of the owning organization | Someone outside the organization reviewed evidence for the deliverable.                                                   | No           |

A verified payment proves only that a transaction with the recorded details exists on the selected Stellar network. It does not prove delivery, the beneficiary's identity, consent, intended use, or impact. A milestone the organization marks complete is still a claim by that organization. Interfaces, API fields, and documentation must label it as reported or unverified until an independent review exists, and must not use words such as "verified" or "confirmed" for it.

## Tests

[`tests/programmes-and-milestones-docs.test.ts`](../tests/programmes-and-milestones-docs.test.ts) keeps this page aligned with the code. It checks that the role table above matches the policy, that a member is allowed in their own organization and denied in another, that no programme or milestone capability or route exists while this page says so, and that the relative links on this page resolve.
