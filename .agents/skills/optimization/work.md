# Choose the work

## Method

Determine [demand](#demand) first. Compare traversal, indexing and [reuse](reuse.md#decide) including preparation, storage and invalidation.

## Demand

- Identify the outputs, witnesses and findings each reader needs. Distinguish unrequested values from missing ones. Never report an uncomputed value as zero or success.
- Trace dependencies through the whole inventory, graph and configuration across calls. Include validation and observable effects.
- Before method-specific preparation, compute only what decides the method and count that work.
- Prepare only what the selected method and checks use. Preserve required findings for rejected alternatives.
- Describe costly work as data before execution so planners can skip or share it. Never invoke a callback to discover its needs.
- Compute each shared result once per request, even in recursion. Pass it directly to consumers with its findings.
- Preserve each reference's policy, locations and findings when sharing results.

## Pending work

- Start only as much work as the consumer can accept. Reuse a buffer only after its last reader finishes. Release owned resources on success, failure and cancellation.
- When a request is superseded, stop its exclusive work at the first safe point. Discard late results without delaying the replacement. Preserve work another consumer needs and committed effects.

## Representation

- Keep only the order a reader needs. Count directly, select a rank or keep the best candidate when that suffices. Use a membership set only where losing multiplicity and order changes no answer.
- Before packing values, prove the range of every index, count and sentinel. Test both sides of each boundary. A wrapping count can turn a match into a miss.

## Order

Keep the declared order in selections, ties and findings. Worker count, hash order and completion order never change a result.
