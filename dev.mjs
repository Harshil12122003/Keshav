import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function launch(name, args, color) {
  const child = spawn(npmCmd, args, {
    cwd: __dirname,
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const prefix = `\x1b[${color}m[${name}]\x1b[0m `;

  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.trim()) process.stdout.write(`${prefix}${line}\n`);
    }
  });

  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.trim()) process.stderr.write(`${prefix}${line}\n`);
    }
  });

  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`${prefix}exited with code ${code}`);
    }
  });

  return child;
}

console.log('Starting BAPS Swaminarayan Admin Attendance System (Backend tsx + Frontend Vite)...');

const backend = launch('backend', ['--prefix', 'backend', 'run', 'dev'], '33');
const frontend = launch('frontend', ['--prefix', 'frontend', 'run', 'dev'], '36');

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
