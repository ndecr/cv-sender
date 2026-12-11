#!/usr/bin/env node
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const api = spawn(process.execPath, ['--watch', path.join(rootDir, 'src', 'server.js')], {
  cwd: rootDir,
  stdio: 'inherit',
});

const web = spawn('npm', ['--prefix', path.join(rootDir, 'web'), 'run', 'dev'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

const shutdown = () => {
  api.kill('SIGTERM');
  web.kill('SIGTERM');
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

api.on('exit', (code) => {
  if (code && code !== 0) {
    web.kill('SIGTERM');
    process.exit(code);
  }
});

web.on('exit', (code) => {
  if (code && code !== 0) {
    api.kill('SIGTERM');
    process.exit(code);
  }
});
