import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const STAGES = [
  { id: 'arch', label: 'Architecture, SCSS & Sécurité', cmd: 'npm', args: ['run', 'test:arch'], kind: 'node-test' },
  { id: 'sonar', label: 'SonarJS (--max-warnings 0)', cmd: 'npm', args: ['run', 'test:sonar'], kind: 'lint' },
  { id: 'unit', label: 'Tests unitaires backend', cmd: 'npm', args: ['run', 'test:unit'], kind: 'node-test' },
  { id: 'api', label: 'Intégration API (PostgreSQL)', cmd: 'npm', args: ['run', 'test:api'], kind: 'node-test' },
  { id: 'web', label: 'Tests frontend (Vitest)', cmd: 'npm', args: ['run', 'test:web'], kind: 'vitest' },
  { id: 'build', label: 'Build TypeScript & Vite', cmd: 'npm', args: ['run', 'build:web'], kind: 'build' },
  { id: 'e2e', label: 'Tests E2E (Playwright)', cmd: 'npm', args: ['run', 'test:e2e'], kind: 'playwright' },
];

function stripAnsi(text) {
  return String(text || '').replace(/\x1b\[[0-9;]*m/g, '');
}

function parseNodeTest(output) {
  const passMatch = output.match(/ℹ\s+pass\s+(\d+)/);
  const failMatch = output.match(/ℹ\s+fail\s+(\d+)/);
  const passed = passMatch ? Number(passMatch[1]) : 0;
  const failed = failMatch ? Number(failMatch[1]) : 0;
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('✔ ') || l.startsWith('✖ '));
  return { passed, failed, total: passed + failed, details: lines };
}

function parseVitest(output) {
  const testsLine = output.match(/Tests\s+([^\r\n]+)/);
  const line = testsLine?.[1] || '';
  const failMatch = line.match(/(\d+)\s+failed/);
  const passMatch = line.match(/(\d+)\s+passed/);
  const totalMatch = line.match(/\((\d+)\)/);
  const failed = failMatch ? Number(failMatch[1]) : 0;
  const passed = passMatch ? Number(passMatch[1]) : 0;
  const total = totalMatch ? Number(totalMatch[1]) : passed + failed;
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^(?:[✓×❯]|FAIL)\s+/.test(l) && l.includes('test'));
  return { passed, failed, total, details: lines };
}

function parsePlaywright(output) {
  const passMatch = output.match(/(\d+)\s+passed/);
  const failMatch = output.match(/(\d+)\s+failed/);
  const passed = passMatch ? Number(passMatch[1]) : 0;
  const failed = failMatch ? Number(failMatch[1]) : 0;
  const lines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^[✓✘×]\s+\d+\s+/.test(l));
  return { passed, failed, total: passed + failed, details: lines };
}

function parseStageOutput(kind, output, ok) {
  if (kind === 'node-test' || kind === 'vitest' || kind === 'playwright') {
    let parsed;
    if (kind === 'node-test') parsed = parseNodeTest(output);
    else if (kind === 'vitest') parsed = parseVitest(output);
    else parsed = parsePlaywright(output);

    if (!ok && parsed.details.length === 0) {
      parsed.details = output.trim().split(/\r?\n/).slice(-20);
    }
    return parsed;
  }
  if (kind === 'lint') {
    return {
      passed: ok ? 1 : 0,
      failed: ok ? 0 : 1,
      total: 1,
      details: ok ? ['✔ 0 erreur, 0 warning SonarJS (src/ + web/src/)'] : output.trim().split(/\r?\n/).slice(-20),
    };
  }
  const chunkLines = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('dist/'));
  return {
    passed: ok ? 1 : 0,
    failed: ok ? 0 : 1,
    total: 1,
    details: ok ? chunkLines : output.trim().split(/\r?\n/).slice(-20),
  };
}

function formatDuration(ms) {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

const results = [];
let buildFailed = false;

for (const stage of STAGES) {
  if (stage.id === 'e2e' && buildFailed) {
    results.push({
      ...stage,
      ok: false,
      skipped: true,
      durationMs: 0,
      parsed: { passed: 0, failed: 0, total: 0, details: ['Ignoré suite à l’échec de build:web.'] },
    });
    continue;
  }

  console.log(`\n=== [${stage.id}] ${stage.label} ===`);
  const started = Date.now();
  const proc = spawnSync(stage.cmd, stage.args, {
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  const durationMs = Date.now() - started;

  const combined = stripAnsi(`${proc.stdout || ''}\n${proc.stderr || ''}`);
  if (proc.stdout) process.stdout.write(proc.stdout);
  if (proc.stderr) process.stderr.write(proc.stderr);

  const ok = proc.status === 0;
  if (stage.id === 'build' && !ok) buildFailed = true;

  const parsed = parseStageOutput(stage.kind, combined, ok);
  results.push({ ...stage, ok, skipped: false, durationMs, parsed });
}

const totalTests = results
  .filter((r) => ['node-test', 'vitest', 'playwright'].includes(r.kind))
  .reduce((acc, r) => acc + r.parsed.total, 0);
const passedTests = results
  .filter((r) => ['node-test', 'vitest', 'playwright'].includes(r.kind))
  .reduce((acc, r) => acc + r.parsed.passed, 0);
const totalDurationMs = results.reduce((acc, r) => acc + r.durationMs, 0);
const allOk = results.every((r) => r.ok);

const md = [
  `## ${allOk ? '✅' : '❌'} CV Sender — Résumé CI (${passedTests}/${totalTests} tests · ${formatDuration(totalDurationMs)})`,
  '',
  '| Étape | Statut | Détail | Durée |',
  '| :--- | :---: | :---: | ---: |',
];

for (const r of results) {
  let statusIcon = r.ok ? '✅ Réussi' : '❌ Échec';
  if (r.skipped) statusIcon = '⏭️ Ignoré';
  let countText = r.ok ? 'OK' : 'Échec';
  if (['node-test', 'vitest', 'playwright'].includes(r.kind)) {
    countText = `${r.parsed.passed} / ${r.parsed.total}`;
  } else if (r.kind === 'lint' && r.ok) {
    countText = '0 erreur / 0 warning';
  }
  md.push(`| **${r.label}** | ${statusIcon} | ${countText} | ${formatDuration(r.durationMs)} |`);
}

md.push('', '### Détail des tests par étape', '');

for (const r of results) {
  if (!r.parsed.details || r.parsed.details.length === 0) continue;
  const openAttr = r.ok ? '' : ' open';
  md.push(
    `<details${openAttr}>`,
    `<summary>${r.ok ? '✅' : '❌'} <strong>${r.label}</strong> (${formatDuration(r.durationMs)})</summary>`,
    '',
    '```text',
    ...r.parsed.details,
    '```',
    '</details>',
    ''
  );
}

const markdown = md.join('\n');
const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  fs.appendFileSync(summaryPath, `${markdown}\n`, 'utf8');
  console.log(`\nRésumé Markdown écrit dans ${summaryPath}`);
} else {
  console.log('\n' + markdown);
}

if (!allOk) {
  process.exit(1);
}
