# Tools and configuration

## Runtime

Implementation and tests are TypeScript, compiled by `ttsc` and executed by `ttsx`. `scripts` holds plain CommonJS JavaScript run by Node, with no tsconfig or lint configuration.

## Configuration

- Each project's `lint.config.ts` extends `config/lint.config.ts`, which keeps every enabled rule at error. Fix a violation instead of weakening the configuration.
- Dependency versions live in the `pnpm-workspace.yaml` family catalogs (`samchon`, `typescript`, `tree-sitter`, `utils`); manifests use `catalog:<family>` or `workspace:`. Add no pnpm policy option. `typescript` and `ttsc` stay required peers, `@ttsc/lint` and `@ttsc/evidence` stay development dependencies, and compiler dependencies stay in the workspaces that use them.

Keep `build.yml` and `test.yml` independent single-Ubuntu workflows: no OS matrix, no test dependency on the build, and no build prepended to `pnpm test`. Package compilation belongs in `build` and `prepack`, never an install-time `prepare` hook.
