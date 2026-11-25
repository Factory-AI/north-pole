#!/usr/bin/env node
// Local scoreboard: runs all four departments and shows which ones are lit.
import { DEPARTMENTS } from './departments.mjs';
import { runDepartment } from './run-department.mjs';

let lit = 0;
console.log('');
for (const department of DEPARTMENTS) {
  const { ok } = runDepartment(department.dir, { quiet: true });
  if (ok) lit += 1;
  const label = department.name.padEnd(13);
  console.log(`  ${ok ? 'LIT  ' : 'DARK '} ${label} (${department.specialist})${ok ? '' : `  -> npm run test:${department.dir}`}`);
}
console.log(`\n  ${lit}/${DEPARTMENTS.length} departments lit${lit === DEPARTMENTS.length ? '. Christmas is saved!' : '.'}\n`);
process.exit(lit === DEPARTMENTS.length ? 0 : 1);
