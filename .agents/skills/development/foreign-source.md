# Foreign source

## Method

Use established methods and published values when available. Never invent laws or placeholder values. When [researching](workflow.md#research) a method, study open-source implementations and their tests. Check what you adopt against our rules and tests.

## Licenses

Check each file's license before copying. Check the grammar and scanner licenses separately.

- Copy or port works under MIT, BSD, Apache-2.0, zlib, ISC, Boost, CC0 or in the public domain.
- For MPL, LGPL, GPL, AGPL and EPL, take only principles. Never copy source or port it line by line.
- For non-commercial, academic, source-available and unlicensed works, take only principles, never their code.

## References

Name and link every source, including papers, standards and datasets. Summarize what you used.

```ts
/** @reference [Tree-sitter](https://tree-sitter.github.io/tree-sitter/using-parsers/queries/1-syntax.html) for query syntax. */
```

Put the tag on the code using the work. Record grammar sources in the parser manifest.

Open the source itself before you cite it. Delete a reference when its code goes.
