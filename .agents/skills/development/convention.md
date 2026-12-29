# Conventions

## Layout

- Packages are CommonJS, with no `type: "module"` or engine constraint. Workspace `main` and `exports` point to `./src/index.ts`; compiled entries, declarations, and the CLI bin belong only in `publishConfig`.
- Importing the package never starts the CLI, scans a project, or evaluates configuration. Executables stay small and hold no reusable logic.

## Declarations

- Every object shape is a named interface in its own file. Never write an anonymous object type literal, including in a union member, intersection, annotation, generic argument, or assertion. Evidence-prefixed types follow the base-interface and artifact-specific structure of `D:/github/samchon/ttsc/packages/evidence`.
- Annotate every new or changed variable, destructured binding, class field, parameter, callback, and return value with its named contract. Type a `for...of` iterable instead of its binding, keep catch values `unknown` until narrowed, and never substitute `any` or an assertion.
- Declare named functions with `function`. Use asynchronous filesystem and process APIs, and keep pure computation synchronous.
- Check runtime shapes with `typia`, never a hand-written validator. Use constant `Singleton` and `VariadicSingleton` instances initialized inside their callbacks, and put a namespace's exported members before its internal ones.

## Comments

Follow the [writing rules](../prompting/documentation.md) in public and private declarations alike.

Open with one short line. After a blank line, detail only what the name, type and signature leave unsaid, such as ownership, defaults, effects and failures.

Separate documented members with a blank line. Explain a non-obvious invariant beside the branch, normalization or cleanup that protects it. Answer the [contracts](../contracts/SKILL.md) selected for each declaration.
