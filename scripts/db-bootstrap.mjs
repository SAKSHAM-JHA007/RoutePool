import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';

function readEnvDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!fs.existsSync('.env')) return '';
  const match = fs.readFileSync('.env', 'utf8').match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m);
  return match ? match[1].trim() : '';
}

const dbUrl = readEnvDatabaseUrl();
const force = process.argv.includes('--force');

if (!dbUrl) {
  console.log('[db-bootstrap] DATABASE_URL not set; skipping prisma db push.');
  process.exit(0);
}

let host = 'localhost';
let port = 5432;
try {
  const parsed = new URL(dbUrl);
  host = parsed.hostname || 'localhost';
  port = parsed.port ? Number(parsed.port) : 5432;
} catch {
  console.log('[db-bootstrap] Invalid DATABASE_URL; skipping prisma db push.');
  process.exit(force ? 1 : 0);
}

function isReachable(targetHost, targetPort) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: targetHost, port: targetPort });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1500, () => done(false));
    socket.on('connect', () => done(true));
    socket.on('error', () => done(false));
  });
}

const reachable = await isReachable(host, port);
if (!reachable) {
  console.log(`[db-bootstrap] Postgres at ${host}:${port} not reachable; skipping schema push.`);
  process.exit(force ? 1 : 0);
}

console.log(`[db-bootstrap] Syncing Prisma schema to ${host}:${port}...`);
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
execFileSync(npxCmd, ['prisma', 'db', 'push', '--skip-generate'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
console.log('[db-bootstrap] Schema sync complete.');
