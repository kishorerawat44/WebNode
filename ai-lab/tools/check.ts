/**
 * `pnpm check` — run every quality gate in order and stop at the first failure.
 * Re-invokes the same pnpm that started this script (npm_execpath), so it
 * works with a global pnpm, with `corepack pnpm`, and on Windows.
 * Everything runs offline with the mock provider.
 */
import { spawnSync } from 'node:child_process';

const STEPS = ['typecheck', 'lint', 'test', 'build', 'examples'];

const execPath = process.env.npm_execpath;
const env = { ...process.env, AI_PROVIDER: 'mock' };
const results: string[] = [];
for (const step of STEPS) {
  console.info(`\n▶ ${step}`);
  const r = execPath
    ? spawnSync(process.execPath, [execPath, 'run', step], { stdio: 'inherit', env })
    : spawnSync('pnpm', ['run', step], { stdio: 'inherit', env, shell: process.platform === 'win32' });
  if (r.status !== 0) {
    console.error(`\n✖ check failed at “${step}” (exit ${String(r.status)}). Passed: ${results.join(', ') || 'none'}.`);
    process.exit(r.status ?? 1);
  }
  results.push(step);
}
console.info(`\n✔ check passed: ${results.join(', ')}.`);
