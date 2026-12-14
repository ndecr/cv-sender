import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MANAGED_KEYS } from '../src/utils/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

test('Backend MVC (Olympe) : aucun fichier métier à la racine de models/services/controllers/routes', () => {
  for (const layer of ['models', 'services', 'controllers', 'routes']) {
    const dir = path.join(ROOT, 'src', layer);
    assert.ok(fs.existsSync(dir), `Dossier manquant : src/${layer}`);
    assert.ok(fs.existsSync(path.join(dir, 'index.js')), `Barrel manquant : src/${layer}/index.js`);

    const strayFiles = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name !== 'index.js')
      .map((e) => e.name);

    assert.deepEqual(
      strayFiles,
      [],
      `Fichiers métier interdits à la racine de src/${layer} : ${strayFiles.join(', ')}`
    );
  }
});

test('Backend MVC (Olympe) : src/utils ne dépend jamais de services ni de models', () => {
  const utilFiles = walkFiles(path.join(ROOT, 'src', 'utils')).filter((f) => f.endsWith('.js'));
  const violations = [];
  for (const file of utilFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (/from\s+['"][^'"]*\/(services|models)/.test(content)) {
      violations.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(violations, [], `Import remontant interdit dans src/utils : ${violations.join(', ')}`);
});

test('Frontend (USV/Script) : pas de dossiers web/src/components ni web/src/layouts à la racine', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'web', 'src', 'components')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'web', 'src', 'layouts')), false);
});

test('Frontend (USV/Script) : zéro type any et zéro <select> natif dans web/src', () => {
  const tsFiles = walkFiles(path.join(ROOT, 'web', 'src')).filter((f) => /\.(ts|tsx)$/.test(f));
  const anyViolations = [];
  const selectViolations = [];

  for (const file of tsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (/:\s*any\b|\bas\s+any\b|<any>/.test(content)) {
      anyViolations.push(path.relative(ROOT, file));
    }
    if (/<select[\s>]/.test(content)) {
      selectViolations.push(path.relative(ROOT, file));
    }
  }

  assert.deepEqual(anyViolations, [], `Utilisation interdite de "any" : ${anyViolations.join(', ')}`);
  assert.deepEqual(
    selectViolations,
    [],
    `Utilisation interdite de <select> natif (utiliser AppSelect) : ${selectViolations.join(', ')}`
  );
});

test('Frontend (USV/Script) : aucune vue (components/layouts) n’importe directement API/services', () => {
  const viewFiles = walkFiles(path.join(ROOT, 'web', 'src', 'views')).filter(
    (f) => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__')
  );
  const violations = [];

  for (const file of viewFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (/API\/services|\.service['"]/.test(content)) {
      violations.push(path.relative(ROOT, file));
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Import direct de service interdit dans web/src/views : ${violations.join(', ')}`
  );
});

test('Frontend (USV/Script) : chaque dossier de composant, layout et contexte possède son barrel index.ts', () => {
  const groups = [
    path.join(ROOT, 'web', 'src', 'views', 'components'),
    path.join(ROOT, 'web', 'src', 'views', 'layouts'),
    path.join(ROOT, 'web', 'src', 'context'),
  ];

  const missing = [];
  for (const groupDir of groups) {
    if (!fs.existsSync(path.join(groupDir, 'index.ts'))) {
      missing.push(path.relative(ROOT, path.join(groupDir, 'index.ts')));
    }
    for (const entry of fs.readdirSync(groupDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const barrel = path.join(groupDir, entry.name, 'index.ts');
      if (!fs.existsSync(barrel)) {
        missing.push(path.relative(ROOT, barrel));
      }
    }
  }

  assert.deepEqual(missing, [], `Barrels index.ts manquants : ${missing.join(', ')}`);
});


test('Sécurité GitHub : aucun fichier .env, seed perso ou document CV (PDF/DOCX) n’est suivi par Git', () => {
  const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);

  const forbiddenTracked = tracked.filter(
    (f) =>
      f === '.env' ||
      (f.startsWith('.env.') && f !== '.env.example') ||
      f.endsWith('sender.seed.json') ||
      /\.(pdf|docx?)$/i.test(f) ||
      (f.startsWith('data/attachments/') && f !== 'data/attachments/.gitkeep') ||
      f.startsWith('data/signatures/') ||
      f.startsWith('data/cover-letters/') ||
      f.startsWith('data/sent_archive/')
  );

  assert.deepEqual(
    forbiddenTracked,
    [],
    `Fichiers sensibles ou documents perso suivis par Git : ${forbiddenTracked.join(', ')}`
  );
});

test('Sécurité GitHub : aucun secret API ni mot de passe en clair dans les fichiers suivis par Git', () => {
  const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(
      (f) =>
        Boolean(f) &&
        !f.endsWith('package-lock.json') &&
        !f.endsWith('naf.json') &&
        f !== 'tests/architecture.test.js'
    );

  const secretPatterns = [
    /AIza[0-9A-Za-z_-]{30,}/,
    /gsk_[0-9A-Za-z]{20,}/,
    /sk-or-v1-[0-9A-Za-z]{20,}/,
    /sk-ant-[0-9A-Za-z_-]{20,}/,
    /github_pat_[0-9A-Za-z_]{20,}/,
    /ghp_[0-9A-Za-z]{20,}/,
    /csk-[0-9A-Za-z]{20,}/,
    /postgres:\/\/[^:\s]+:[^@\s]+@/,
  ];

  const leaks = [];
  for (const rel of tracked) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) continue;
    const content = fs.readFileSync(abs, 'utf8');
    for (const pattern of secretPatterns) {
      if (pattern.test(content)) {
        leaks.push(`${rel} (${pattern})`);
      }
    }
  }

  assert.deepEqual(leaks, [], `Secrets potentiels détectés dans les fichiers suivis : ${leaks.join(', ')}`);
});

test('Sécurité .env : toutes les clés gérées par envManager sont documentées dans .env.example', () => {
  const exampleContent = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
  const missingKeys = MANAGED_KEYS.filter(
    (key) => !new RegExp(`^${key}=`, 'm').test(exampleContent)
  );
  assert.deepEqual(
    missingKeys,
    [],
    `Clés manquantes dans .env.example : ${missingKeys.join(', ')}`
  );
});


test('Frontend SCSS : pas de styles.css monolithique, 1 composant = 1 .scss, zéro sélecteur "&" ni @import', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'web', 'src', 'styles.css')), false);
  assert.ok(fs.existsSync(path.join(ROOT, 'web', 'src', 'utils', 'styles', '_variables.scss')));
  assert.ok(fs.existsSync(path.join(ROOT, 'web', 'src', 'utils', 'styles', '_mixins.scss')));
  assert.ok(fs.existsSync(path.join(ROOT, 'web', 'src', 'utils', 'styles', 'global.scss')));
  assert.ok(fs.existsSync(path.join(ROOT, 'web', 'src', 'utils', 'styles', 'index.scss')));

  const componentsDir = path.join(ROOT, 'web', 'src', 'views', 'components');
  const missingScss = [];
  for (const entry of fs.readdirSync(componentsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const files = fs.readdirSync(path.join(componentsDir, entry.name));
    if (!files.some((f) => f.endsWith('.scss'))) {
      missingScss.push(`web/src/views/components/${entry.name}`);
    }
  }
  assert.deepEqual(missingScss, [], `Composants sans fichier .scss dédié : ${missingScss.join(', ')}`);

  const scssFiles = walkFiles(path.join(ROOT, 'web', 'src')).filter((f) => f.endsWith('.scss'));
  const ampViolations = [];
  const importViolations = [];
  for (const file of scssFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (/(?:^|\s)&(?:[:._-]|\[)/m.test(content)) {
      ampViolations.push(path.relative(ROOT, file));
    }
    if (/^\s*@import\s+/m.test(content)) {
      importViolations.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(ampViolations, [], `Usage interdit de "&" en SCSS : ${ampViolations.join(', ')}`);
  assert.deepEqual(
    importViolations,
    [],
    `Usage interdit de @import (utiliser @use) : ${importViolations.join(', ')}`
  );
});
