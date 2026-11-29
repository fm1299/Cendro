// Prepares local development: `.env`, containers, migrations and seed data. Safe to run again.
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';

const root = resolve(import.meta.dirname, '..');
const apiManifest = join(root, 'apps/api/package.json');

function fail(message) {
  console.error(`dev:setup: ${message}`);
  process.exit(1);
}

function succeeds(command, args, options) {
  return spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options }).status === 0;
}

function createEnvFile() {
  try {
    copyFileSync(join(root, '.env.example'), join(root, '.env'), constants.COPYFILE_EXCL);
    console.log('Created .env from .env.example.');
  } catch (error) {
    if (error.code !== 'EEXIST') {
      throw error;
    }
    console.log('Keeping the existing .env.');
  }
}

function startServices() {
  if (!succeeds('docker', ['info'], { stdio: 'ignore' })) {
    fail('Docker is not available. Install Docker, start it and run this again.');
  }
  if (!succeeds('docker', ['compose', 'up', '--detach', '--wait'])) {
    fail('The services did not become healthy. See `docker compose ps` and `docker compose logs`.');
  }
}

function runApiScript(name) {
  const scripts = existsSync(apiManifest) ? JSON.parse(readFileSync(apiManifest, 'utf8')).scripts : {};
  if (!scripts?.[name]) {
    console.log(`Skipping ${name}: the API does not define it yet.`);
    return;
  }
  // pnpm is a .cmd file on Windows, so it needs a shell. The command line is fixed text.
  if (!succeeds(`pnpm --filter @expenses/api run ${name}`, [], { shell: true })) {
    fail(`${name} failed.`);
  }
}

createEnvFile();
startServices();
runApiScript('db:migrate');
runApiScript('db:seed');
console.log('Development services are ready.');
