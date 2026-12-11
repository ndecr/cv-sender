import test from 'node:test';
import assert from 'node:assert/strict';
import { companyService } from '../../src/services/index.js';

test('parseCompanyQueryFilters normalise pagination, booléens et bornes pageSize', () => {
  const defaults = companyService.parseCompanyQueryFilters({});
  assert.equal(defaults.page, 1);
  assert.equal(defaults.pageSize, 25);
  assert.equal(defaults.onlyWithEmail, false);
  assert.equal(defaults.sortKey, 'score');
  assert.equal(defaults.sortDir, 'desc');

  const parsed = companyService.parseCompanyQueryFilters({
    page: '-5',
    pageSize: '9999',
    runId: '12',
    search: '  lyon ',
    onlyWithEmail: 'true',
    onlyHiringTech: '1',
    sirens: '111,222, 333',
  });
  assert.equal(parsed.page, 1);
  assert.equal(parsed.pageSize, 200, 'pageSize doit être plafonné à 200');
  assert.equal(parsed.runId, 12);
  assert.equal(parsed.search, 'lyon');
  assert.equal(parsed.onlyWithEmail, true);
  assert.equal(parsed.onlyHiringTech, true);
  assert.deepEqual(parsed.sirens, ['111', '222', '333']);
});

test('buildCollectFiltersFromBody fusionne catégories, codes NAF personnalisés et effectifs', () => {
  const { categoryIds, apiFilters } = companyService.buildCollectFiltersFromBody({
    categories: ['tech'],
    customNaf: '47.91B; 73.11Z',
    effectifs: ['11', '12'],
    categoriesEntreprise: ['PME'],
    excludeAdmin: true,
    excludeAssociations: false,
  });

  assert.deepEqual(categoryIds, ['tech']);
  assert.ok(apiFilters.naf.includes('62.01Z'));
  assert.ok(apiFilters.naf.includes('47.91B'));
  assert.ok(apiFilters.naf.includes('73.11Z'));
  assert.equal(apiFilters.effectif, '11,12');
  assert.equal(apiFilters.categorie, 'PME');
  assert.equal(apiFilters.excludeAdmin, true);
  assert.equal(apiFilters.excludeAssociations, false);
});
