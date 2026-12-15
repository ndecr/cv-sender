import test from 'node:test';
import assert from 'node:assert/strict';
import {
  browserScraperService,
  domainFinderService,
  enricherService,
  llmExtractorService,
  osmService,
  websiteScraperService,
} from '../../src/services/index.js';

test('websiteScraperService : extrait emails normaux et obfusqués, priorise RH en jobMode et filtre la blacklist', () => {
  const html = `
    <html>
      <body>
        <a href="mailto:noreply@acme.fr">No reply</a>
        <a href="mailto:contact@acme.fr">Contact</a>
        <p>Rejoignez-nous : recrutement&#64;acme&#46;fr</p>
        <p>Debug : dev@sentry.io et test@example.com</p>
      </body>
    </html>
  `;
  const emails = websiteScraperService.extractEmailsFromHtml(html, 'www.acme.fr', true);
  assert.equal(emails[0], 'recrutement@acme.fr');
  assert.ok(emails.includes('contact@acme.fr'));
  assert.equal(emails.includes('noreply@acme.fr'), false);
  assert.equal(emails.includes('dev@sentry.io'), false);
  assert.equal(emails.includes('test@example.com'), false);
});

test('websiteScraperService : extrait téléphones FR, lien LinkedIn entreprise et mots-clés stack', () => {
  const html = `
    <footer>
      <p>Tél : 05 46 88 99 00</p>
      <a href="https://www.linkedin.com/company/acme-lyon/">LinkedIn</a>
      <div>Nous recrutons un développeur React TypeScript et Node.js</div>
    </footer>
  `;
  const phones = websiteScraperService.extractPhonesFromHtml(html);
  assert.ok(phones.includes('05 46 88 99 00'));

  const linkedin = websiteScraperService.extractLinkedinCompanyUrl(html);
  assert.equal(linkedin, 'https://www.linkedin.com/company/acme-lyon');

  const keywords = websiteScraperService.detectStackKeywords(html, 'react, typescript, python, node');
  assert.deepEqual(keywords.sort(), ['node', 'react', 'typescript']);
});

test('osmService : matchEntrepriseInOsm associe une entreprise proche par nom normalisé', () => {
  const index = osmService.buildOsmIndex([
    {
      name: 'Atelier Design Rhone',
      cleanName: 'design rhone',
      email: 'contact@atelier-design.example',
      phone: '04 72 11 22 33',
      website: 'https://atelier-design.example',
      lat: 45.764,
      lon: 4.835,
    },
  ]);

  const match = osmService.matchEntrepriseInOsm(
    {
      raison_sociale: 'ATELIER DESIGN RHONE SARL',
      nom_commercial: '',
      latitude: 45.765,
      longitude: 4.836,
    },
    index
  );

  assert.ok(match);
  assert.equal(match.email, 'contact@atelier-design.example');
  assert.equal(match.website, 'https://atelier-design.example');
});

test('llmExtractorService : anti-régression des modèles gratuits vérifiés dans LLM_PROVIDER_CATALOG', () => {
  const byId = Object.fromEntries(llmExtractorService.LLM_PROVIDER_CATALOG.map((p) => [p.id, p]));
  assert.equal(byId.gemini.defaultModel, 'gemini-3.1-flash-lite');
  assert.equal(byId.groq.defaultModel, 'openai/gpt-oss-120b');
  assert.equal(byId.cerebras.defaultModel, 'qwen-3.8-27b');
  assert.equal(byId.openrouter.defaultModel, 'openrouter/free');
  assert.equal(byId.mistral.defaultModel, 'mistral-small-latest');
  assert.ok(byId.openai, 'Provider optionnel openai présent');
  assert.ok(byId.anthropic, 'Provider optionnel anthropic présent');
});

test('browserScraperService : getHeadlessBrowserStatus retourne un statut structuré', () => {
  const status = browserScraperService.getHeadlessBrowserStatus();
  assert.equal(typeof status.available, 'boolean');
  assert.equal(typeof status.executablePath, 'string');
});

test('enricherService.applyOsmStep : complète email, site, téléphone et sources depuis un index OSM', () => {
  const osmIndex = osmService.buildOsmIndex([
    {
      name: 'Studio Horizon',
      cleanName: 'studio horizon',
      email: 'bonjour@studio-horizon.example',
      phone: '05 46 11 22 33',
      website: 'https://studio-horizon.example',
      lat: 46.16,
      lon: -1.15,
    },
  ]);

  const entreprise = {
    raison_sociale: 'STUDIO HORIZON SAS',
    nom_commercial: 'Studio Horizon',
    latitude: 46.1605,
    longitude: -1.1502,
    email: '',
    site_web: '',
    telephone: '',
  };
  const emailBag = new Set();
  const sources = new Set();

  enricherService.applyOsmStep(entreprise, osmIndex, emailBag, sources);

  assert.equal(entreprise.email, 'bonjour@studio-horizon.example');
  assert.equal(entreprise.site_web, 'https://studio-horizon.example');
  assert.equal(entreprise.telephone, '05 46 11 22 33');
  assert.ok(emailBag.has('bonjour@studio-horizon.example'));
  assert.ok(sources.has('osm'));
});

test('domainFinderService & llmExtractorService court-circuitent immédiatement si AbortSignal est annulé', async () => {
  const controller = new AbortController();
  controller.abort();
  const sample = { raison_sociale: 'ACME SAS', commune: 'LYON', code_postal: '69001', siren: '123456789' };

  assert.equal(await domainFinderService.lookupSerperWebsite(sample, 'fake-key', controller.signal), null);
  assert.equal(await domainFinderService.lookupBraveWebsite(sample, 'fake-key', controller.signal), null);
  assert.equal(await domainFinderService.lookupGooglePlaces(sample, 'fake-key', controller.signal), null);
  assert.equal(await domainFinderService.probeVerifiedDomain(sample, controller.signal), null);
  assert.deepEqual(
    await domainFinderService.lookupHunterEmail('https://acme.example', 'fake-key', true, controller.signal),
    { email: '', allEmails: [] }
  );
  assert.equal(
    await llmExtractorService.extractContactsWithLlm({
      entreprise: sample,
      textDigest: 'Texte suffisant de plus de 40 caractères pour passer la validation de longueur.',
      signal: controller.signal,
    }),
    null
  );
});


test('enricherService.enrichEntreprises flush uniquement les deltas O(N) sur onCheckpoint (anti-régression OOM)', async () => {
  const entreprises = Array.from({ length: 6 }, (_, i) => ({
    siren: `MAN-CHK00${i}`,
    nom_marque: `Test Co ${i}`,
    raison_sociale: `Test Co ${i}`,
    email: '',
    site_web: '',
    all_emails: [],
  }));
  const flushedBatches = [];

  await enricherService.enrichEntreprises({
    entreprises,
    concurrency: 2,
    useOsm: false,
    useDomainGuess: false,
    useSerper: false,
    useBrave: false,
    useGooglePlaces: false,
    useWebsiteCrawl: false,
    useHunter: false,
    useLlm: false,
    useInpi: false,
    useHeadlessBrowser: false,
    checkpointEvery: 2,
    onCheckpoint: async (batch) => {
      flushedBatches.push(batch.map((c) => c.siren));
    },
  });

  const totalFlushed = flushedBatches.reduce((acc, b) => acc + b.length, 0);
  assert.equal(totalFlushed, 6, 'Chaque fiche ne doit être écrite qu’une seule fois (O(N), jamais O(N²))');
  assert.equal(flushedBatches.length, 3);
  assert.equal(new Set(flushedBatches.flat()).size, 6);
});
