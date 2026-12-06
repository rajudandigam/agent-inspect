# #437 key and join conformance cases C, D and E (2026-12-06)

Synthetic cases for the key drift, cross-operation reuse and missing-join rows of the [conflict catalog](../../implementation/active/PROPOSED-437-receipt-idempotency-contract.md#conflict-catalog), following the format of [roy-437-unprovable-2026-10-30](../roy-437-unprovable-2026-10-30/README.md) (cases A and B). Every case carries an evaluated control.

These are **conformance inputs** for the proposed contract only. They do not accept field names, do not close [#437](https://github.com/rajudandigam/agent-inspect/issues/437), do not claim exactly-once delivery or payment verification, and contain no real receipts, customers or counterparties.

| Case | Catalog | Intent | Expected |
| --- | --- | --- | --- |
| [C-key-drift-within-operation](C-key-drift-within-operation.json) | #1 | Retry of one `operationId` presents a different `idempotencyKey` | `key_drift_within_operation`, **UNPROVABLE** that the operation maps to one key, both keys reported, no receipts needed; stable-key control is **ATTRIBUTABLE** with distinct `toolCallId`/`attemptId` per attempt |
| [D-key-reuse-across-operations](D-key-reuse-across-operations.json) | #2, #3 | Two `operationId`s share one key in one scope | `key_reuse_across_operations`, receipt attribution **UNPROVABLE**, both operations retained regardless of order; same key in two scopes is the control (`cross_scope_key_reuse_allowed`, each joins its own receipt, **ATTRIBUTABLE**) |
| [E-missing-join](E-missing-join.json) | #4, #6 | No row for the key, a key-equal row in another scope, a key-equal row with no scope | `join_absent` / `join_unmatched` / `join_scope_unknown`, outcome stays `unknown`, never a global key match and never read as failure; same key and scope control is `join_matched`, **ATTRIBUTABLE** |

Receipt rows in D and E carry their own `scope`, because a row-level missing scope is what catalog #6 asks to detect. The envelope `receiptScope` is the scope of the trace intent being joined.

Validate:

```bash
node scripts/check-437-key-join-conformance.mjs
```

The checker also runs inline guards for edges the fixtures do not spell out: a blank or whitespace-padded key on a retry, a reused key where one intent has no scope, a scoped match beside an unscoped key-equal row, and two in-scope rows for one key. `scope.version` is not exercised while its place in the scope identity key is open.
