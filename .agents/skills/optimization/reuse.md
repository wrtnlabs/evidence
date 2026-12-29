# Store a result

## Decide

- Lend frozen data while valid. Give writers separate copies. Before storage, copy buffers another owner can change.
- Compare a single traversal, an index with constant-time lookups and a prepared query, including construction and storage. Discard local indexes at the end of the call or request.
- Store a result only when repeated inputs save more work than keying, comparing, copying and maintaining the entry.
- Move repeated preparation to the stage that owns its inputs and demand. Never cache misplaced work.
- Give each cache one owner and a release. Bound retained entries and account for in-flight work.
- Keep a scratch buffer across calls only if no call reads what another left, no reference escapes and a nested call gets its own.

## Key

- Reuse a validation only while every fact it checked still holds. Recheck after a callback that can change those facts. Keep distinct histories if they can change a later decision.
- Include the code version, lookups that find nothing and every input affecting the result or findings. Exclude unread inputs.
- Compare inputs exactly, including the sign of zero. Never round them.

## Change an input

- Recompute invalidated results only on request. When the result and ordered findings match exactly, retain their dependents.
- Track files, configuration, resolution dependencies and failed lookups across watch updates.
- Publish only complete results for current inputs. A failed edit must leave earlier readers intact.

## Test

- Repeat a request, then change an unread input. Require reuse in both cases.
- Vary each read input and the code version separately. Require recomputation for unseen inputs. Undo each edit and compare the answer and findings with a fresh calculation.
- Change a finding alone and require each consumer that reads it to see the change.
- After a failed edit, require the old reader's original answer and the current request's findings.
