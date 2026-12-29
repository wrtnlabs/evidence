# Implementation

## Design

Look for an existing operation before writing one. Choose methods under [optimization](../optimization/SKILL.md).

Compute each result at one owner. Keep language rules in [adapters](../evidence-graph/SKILL.md). Add public options only for existing uses. Follow the [implementation checklist](../contracts/common.md).

## Inputs

Trust typed callers. Decode external bytes and text by their grammar. Check domain conditions once the required inputs exist.

## Results and errors

Report all independent errors at their source in deterministic order. Skip only checks with failed prerequisites. Propagate diagnostics and completeness when composing or caching inventories.

## Changes

Migrate callers and remove unused code in the same change. Update the root [README](../prompting/documentation.md#readme) with the behavior it describes.

Tests, fixtures, CI, wiring, dependencies, and pinned grammar records are specification. Change them only on request or for a product reason, and say so.
