# Notes for coding agents

This repo is a game: four departments of broken code, each with its own tests. Your job is to make a department's tests pass by fixing the code under `src/`.

- Departments: `departments/wrapping`, `departments/night-shift`, `departments/village`, `departments/naughty-list`. Each has a `README.md` (the spec), `src/` and `test/`.
- Run one department: `npm run test:<folder-name>` (for example `npm run test:night-shift`). Run all four: `npm test`.
- **Never edit files under `test/`**, `scripts/`, `.github/` or `player.txt`. Scoring re-checks results against the original tests. Fix the source instead.
- Read the department `README.md` first, then the failing tests, then the source. Fix root causes; do not special-case test inputs.
- Plain JavaScript (ES modules), Node 20+, no dependencies. Do not add any.
- Departments don't import each other. Keep each fix inside its own department.
