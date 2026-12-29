# Pull requests

A request to open a pull request includes committing and pushing its changes. Bump versions, tag or publish only on an explicit release request.

## Opening

In the current checkout, branch `<type>/<scope>` from the target, `master` unless the user specifies otherwise. Open against that target. Never commit feature work to `master`. The title `<type>(<scope>): <imperative lowercase subject>` becomes the squash subject.

State in the opening body the intent, scope, deferred work, local verification, reproduction steps and skipped checks, workflows and steps.

## Updating

Record later fixes and each [self-review](../review/SKILL.md) round in a `COMMENT` review, with findings attached to the lines they concern.

Prepare the next batch locally while workflows run. Push corrections after all checks on the remote head settle and every commit in the range [resolves at HEAD](commits.md#check-before-committing).

## Merging

1. Run `pnpm format` once during final preparation. Fix later defects without formatting the entire workspace again.
2. Verify the required checks on the exact pull request head and complete the [overall self-review](../review/SKILL.md#overall-self-review).
3. Squash-merge with the verified head SHA. Honor branch protection and report any block.
4. Fetch the target branch and fast-forward its checkout when available.
