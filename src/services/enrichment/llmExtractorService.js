import { fetchWithRetry, isAbortError, RateLimiter, normalizeFrenchPhone } from '../../utils/index.js';
import { recordApiUsage } from '../../models/index.js';

/**
 * Extracteur de contacts assisté par LLM avec FALLBACK AUTOMATIQUE EN CASCADE
 * et cooldown anti-rate-limit (429 / 5xx / 402).
 *
 * 6 providers 100 % GRATUITS sans carte bancaire :
 *  - gemini      (Google AI Studio)  -> gemini-2.5-flash
 *  - groq        (Groq Cloud)        -> llama-3.3-70b-versatile
 *  - mistral     (Mistral Studio)    -> mistral-small-latest
 *  - github      (GitHub Models)     -> openai/gpt-4o-mini (vrai GPT-4o-mini gratuit !)
 *  - cerebras    (Cerebras Cloud)    -> qwen-3.8-27b
 *  - openrouter  (OpenRouter)        -> openrouter/free
 *
 * + 2 providers OPTIONNELS (pay-as-you-go si vous avez déjà des crédits) :
 *  - openai      (OpenAI API)        -> gpt-4o-mini
 *  - anthropic   (Anthropic Claude)  -> claude-3-5-haiku-latest
 */

export const LLM_PROVIDER_CATALOG = [
  {
    id: 'gemini',
    label: 'Google Gemini (3.1 Flash-Lite)',
    envKey: 'GEMINI_API_KEY',
    defaultModel: 'gemini-3.1-flash-lite',
    free: true,
    docsUrl: 'https://aistudio.google.com/apikey',
    kind: 'gemini',
  },
  {
    id: 'groq',
    label: 'Groq (GPT-OSS 120B)',
    envKey: 'GROQ_API_KEY',
    defaultModel: 'openai/gpt-oss-120b',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    free: true,
    docsUrl: 'https://console.groq.com/keys',
    kind: 'openai-compat',
    supportsJsonMode: true,
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    envKey: 'MISTRAL_API_KEY',
    defaultModel: 'mistral-small-latest',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    free: true,
    docsUrl: 'https://console.mistral.ai/api-keys',
    kind: 'openai-compat',
    supportsJsonMode: true,
  },
  {
    id: 'github',
    label: 'GitHub Models (GPT-4o-mini)',
    envKey: 'GITHUB_MODELS_TOKEN',
    defaultModel: 'openai/gpt-4o-mini',
    endpoint: 'https://models.github.ai/inference/chat/completions',
    free: true,
    docsUrl: 'https://github.com/settings/tokens',
    kind: 'openai-compat',
    supportsJsonMode: true,
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    envKey: 'CEREBRAS_API_KEY',
    defaultModel: 'qwen-3.8-27b',
    endpoint: 'https://api.cerebras.ai/v1/chat/completions',
    free: true,
    docsUrl: 'https://cloud.cerebras.ai/',
    kind: 'openai-compat',
    supportsJsonMode: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (:free)',
    envKey: 'OPENROUTER_API_KEY',
    defaultModel: 'openrouter/free',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    free: true,
    docsUrl: 'https://openrouter.ai/keys',
    kind: 'openai-compat',
    supportsJsonMode: false,
  },
  {
    id: 'openai',
    label: 'OpenAI API (optionnel)',
    envKey: 'OPENAI_API_KEY',
    defaultModel: 'gpt-4o-mini',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    free: false,
    docsUrl: 'https://platform.openai.com/api-keys',
    kind: 'openai-compat',
    supportsJsonMode: true,
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude (optionnel)',
    envKey: 'ANTHROPIC_API_KEY',
    defaultModel: 'claude-3-5-haiku-latest',
    endpoint: 'https://api.anthropic.com/v1/messages',
    free: false,
    docsUrl: 'https://console.anthropic.com/settings/keys',
    kind: 'anthropic',
  },
];

const PROVIDER_BY_ID = Object.fromEntries(LLM_PROVIDER_CATALOG.map((p) => [p.id, p]));

// Cooldown par provider en cas de 429 / 402 / 5xx pour basculer instantanément sur le suivant
const cooldownUntil = new Map();
const providerLimiters = new Map();

function getLimiter(providerId) {
  if (!providerLimiters.has(providerId)) {
    providerLimiters.set(providerId, new RateLimiter(1.2));
  }
  return providerLimiters.get(providerId);
}

export function clearLlmCooldowns() {
  cooldownUntil.clear();
}

/**
 * Retourne la liste ordonnée des providers configurés (le provider préféré en tête,
 * puis tous les autres en fallback automatique).
 */
export function resolveOrderedLlmProviders({ ignoreCooldown = false } = {}) {
  const preferred = (process.env.LLM_PROVIDER || 'auto').trim().toLowerCase();
  const customModel = (process.env.LLM_MODEL || '').trim();
  const now = Date.now();

  const ids =
    preferred !== 'auto' && PROVIDER_BY_ID[preferred]
      ? [preferred, ...LLM_PROVIDER_CATALOG.map((p) => p.id).filter((id) => id !== preferred)]
      : LLM_PROVIDER_CATALOG.map((p) => p.id);

  const list = [];
  for (const id of ids) {
    const cfg = PROVIDER_BY_ID[id];
    const apiKey = (process.env[cfg.envKey] || '').trim();
    if (!apiKey) continue;

    const blockedUntil = cooldownUntil.get(id) || 0;
    if (!ignoreCooldown && blockedUntil > now) continue;

    // Modèle personnalisé appliqué uniquement au provider explicitement choisi
    const model =
      customModel && (preferred === id || (preferred === 'auto' && list.length === 0))
        ? customModel
        : cfg.defaultModel;

    list.push({ ...cfg, apiKey, model });
  }

  return list;
}

export function resolveActiveLlmProvider() {
  return resolveOrderedLlmProviders({ ignoreCooldown: true })[0] || null;
}

export function getLlmStatus() {
  const configuredList = resolveOrderedLlmProviders({ ignoreCooldown: true });
  const active = configuredList[0] || null;
  const providersMap = {};
  for (const p of LLM_PROVIDER_CATALOG) {
    providersMap[p.id] = Boolean((process.env[p.envKey] || '').trim());
  }

  return {
    configured: configuredList.length > 0,
    configuredCount: configuredList.length,
    fallbackChain: configuredList.map((p) => p.id),
    activeProvider: active?.id || null,
    activeLabel: active?.label || null,
    activeModel: active?.model || null,
    preferredProvider: (process.env.LLM_PROVIDER || 'auto').trim().toLowerCase(),
    customModel: (process.env.LLM_MODEL || '').trim(),
    providers: providersMap,
  };
}

function parseJsonFromLlmText(rawText) {
  if (!rawText) return null;
  let cleaned = String(rawText).trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?/i, '').trim();
  }
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.slice(0, -3).trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callSingleProviderJson(provider, systemPrompt, userPrompt, signal = null) {
  await getLimiter(provider.id).wait(signal);

  if (provider.kind === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(provider.apiKey)}`;
    const res = await fetchWithRetry(url, {
      method: 'POST',
      timeoutMs: 18000,
      retries: 0,
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 140)}`);
      err.status = res.status;
      throw err;
    }
    await recordApiUsage('llm', 1);
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return parseJsonFromLlmText(text);
  }

  if (provider.kind === 'anthropic') {
    const res = await fetchWithRetry(provider.endpoint, {
      method: 'POST',
      timeoutMs: 18000,
      retries: 0,
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': provider.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 600,
        temperature: 0,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`Anthropic HTTP ${res.status}: ${errText.slice(0, 140)}`);
      err.status = res.status;
      throw err;
    }
    await recordApiUsage('llm', 1);
    const data = await res.json();
    const text = data.content?.[0]?.text || '';
    return parseJsonFromLlmText(text);
  }

  // OpenAI-compatible (Groq, Mistral, GitHub Models, Cerebras, OpenRouter, OpenAI)
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${provider.apiKey}`,
  };
  if (provider.id === 'openrouter') {
    headers['HTTP-Referer'] = 'http://localhost:5173';
    headers['X-Title'] = 'CV Sender';
  }

  const bodyPayload = {
    model: provider.model,
    temperature: 0,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };
  if (provider.supportsJsonMode) {
    bodyPayload.response_format = { type: 'json_object' };
  }

  const res = await fetchWithRetry(provider.endpoint, {
    method: 'POST',
    timeoutMs: 18000,
    retries: 0,
    signal,
    headers,
    body: JSON.stringify(bodyPayload),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(`${provider.label} HTTP ${res.status}: ${errText.slice(0, 140)}`);
    err.status = res.status;
    throw err;
  }
  await recordApiUsage('llm', 1);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || '';
  return parseJsonFromLlmText(text);
}

/**
 * Exécute un appel JSON avec bascule automatique sur toute la chaîne de fallback LLM.
 */
export async function callLlmWithFallback(systemPrompt, userPrompt, signal = null) {
  if (signal?.aborted) return null;
  const candidates = resolveOrderedLlmProviders({ ignoreCooldown: false });
  if (candidates.length === 0) return null;

  for (const provider of candidates) {
    if (signal?.aborted) return null;
    try {
      const parsed = await callSingleProviderJson(provider, systemPrompt, userPrompt, signal);
      if (parsed && typeof parsed === 'object') {
        return { provider, parsed };
      }
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) return null;
      const status = err.status || 0;
      if (status === 429) {
        // Rate limit : pause de 2 minutes sur ce provider, bascule immédiate sur le suivant
        cooldownUntil.set(provider.id, Date.now() + 2 * 60 * 1000);
      } else if (status === 401 || status === 402 || status === 403) {
        // Clé invalide ou quota épuisé : pause de 15 minutes
        cooldownUntil.set(provider.id, Date.now() + 15 * 60 * 1000);
      } else {
        // Erreur réseau / 5xx : courte pause de 30s
        cooldownUntil.set(provider.id, Date.now() + 30 * 1000);
      }
    }
  }

  return null;
}

const EMAIL_VALID_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/i;
const FORBIDDEN_DOMAINS = [
  'example.com',
  'exemple.fr',
  'domaine.fr',
  'domain.com',
  'sentry.io',
  'wixpress.com',
  'wix.com',
  'ovh.com',
  'ovh.net',
  'ovhcloud.com',
  'o2switch.fr',
  'ionos.fr',
  '1and1.fr',
  'gandi.net',
  'cloudflare.com',
  'wordpress.org',
  'shopify.com',
];

function sanitizeLlmEmail(rawEmail, sourceText) {
  if (!rawEmail || typeof rawEmail !== 'string') return '';
  const cleaned = rawEmail.trim().toLowerCase();
  if (!EMAIL_VALID_REGEX.test(cleaned)) return '';
  const [local, domain] = cleaned.split('@');
  if (/^(noreply|no-reply|donotreply|mailer-daemon|postmaster|abuse)/.test(local)) return '';
  if (FORBIDDEN_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return '';

  // Garde-fou anti-hallucination : le texte source (avec espaces/brackets retirés) doit contenir le domaine ou la partie locale
  const normSource = sourceText.toLowerCase();
  const compactSource = normSource.replace(/[\s[\]()]+/g, '');
  const domainBase = domain.split('.')[0];
  if (
    !normSource.includes(domain) &&
    !compactSource.includes(domain) &&
    !normSource.includes(local) &&
    !(domainBase.length >= 4 && normSource.includes(domainBase) && normSource.includes(local))
  ) {
    return '';
  }
  return cleaned;
}

export async function extractContactsWithLlm({ entreprise, textDigest, jobMode = true, signal = null }) {
  if (!textDigest || textDigest.trim().length < 40 || signal?.aborted) return null;

  const systemPrompt = [
    'Tu es un expert en extraction OSINT B2B et recrutement en France.',
    'Ta mission : analyser le texte brut extrait du site web d’une entreprise cible et en extraire UNIQUEMENT les coordonnées réelles de CETTE entreprise pour une candidature ou prise de contact.',
    '',
    'RÈGLES STRICTES :',
    '1. ZERO HALLUCINATION : n’invente JAMAIS un email (ex: ne construis jamais "contact@domaine.fr" s’il n’est pas explicitement présent dans le texte). Si absent, renvoie null.',
    '2. DÉ-OBFUSCATION : reconstruis les emails volontairement masqués présents dans le texte (ex: "recrutement [at] societe [point] fr", "rh (arobase) exemple . com", espaces autour du @ ou du point).',
    '3. FILTRE ANTI-PIÈGE (CRUCIAL) : IGNORE impérativement les emails et téléphones appartenant à des tiers cités dans les mentions légales ou le footer — notamment l’agence web créatrice du site ("Site réalisé par…"), l’hébergeur (OVH, o2switch, IONOS, Gandi, Wix, Shopify…), le médiateur ou la CNIL.',
    '4. PRIORISATION DES EMAILS :',
    jobMode
      ? '   - Priorité 1 : emails RH / recrutement (recrutement@, rh@, drh@, jobs@, candidature@, talent@, carriere@, emploi@).\n   - Priorité 2 : email nominatif d’un responsable RH, dirigeant ou manager identifié.\n   - Priorité 3 : emails généraux de l’entreprise (direction@, contact@, bonjour@, accueil@, info@, secretariat@).\n   - Écarte noreply@, compta@, facturation@ et dpo@/rgpd@ (sauf si dpo@ est le seul email existant).'
      : '   - Priorité 1 : contact@, bonjour@, accueil@, info@, commercial@, direction@.\n   - Priorité 2 : email nominatif d’un dirigeant.\n   - Écarte noreply@, dpo@, rgpd@.',
    '5. CONTACT HUMAIN : pour "contact_name", renvoie uniquement "Prénom Nom" d’une personne physique travaillant dans l’entreprise cible (DRH, recruteur, gérant, directeur de publication). Ne renvoie jamais un nom de société, un prénom seul, ou un titre seul.',
    '6. SIGNAL RECRUTEMENT : mets "is_hiring" à true si le texte évoque des postes ouverts, une équipe qui recrute ou invite explicitement aux candidatures spontanées.',
    '',
    'FORMAT DE SORTIE : réponds UNIQUEMENT avec un objet JSON valide (sans texte autour, sans markdown) respectant exactement ce schéma :',
    '{',
    '  "email": string | null,',
    '  "all_emails": string[],',
    '  "contact_name": string | null,',
    '  "telephone": string | null,',
    '  "linkedin_url": string | null,',
    '  "is_hiring": boolean',
    '}',
  ].join('\n');

  const userPrompt = [
    `=== ENTREPRISE CIBLE ===`,
    `Nom : ${entreprise.nom_marque || entreprise.raison_sociale}`,
    `Raison sociale : ${entreprise.raison_sociale || ''}`,
    `Localisation : ${entreprise.code_postal || ''} ${entreprise.commune || ''}`.trim(),
    `Activité : ${entreprise.activite || entreprise.secteur || ''}`,
    `Site web officiel : ${entreprise.site_web || ''}`,
    '',
    '=== TEXTE EXTRAIT DU SITE WEB ===',
    textDigest.slice(0, 8000),
  ].join('\n');

  const outcome = await callLlmWithFallback(systemPrompt, userPrompt, signal);
  if (!outcome) return null;

  const { provider, parsed } = outcome;
  const allEmails = new Set();
  const primary = sanitizeLlmEmail(parsed.email, textDigest);
  if (primary) allEmails.add(primary);
  if (Array.isArray(parsed.all_emails)) {
    for (const item of parsed.all_emails) {
      const clean = sanitizeLlmEmail(item, textDigest);
      if (clean) allEmails.add(clean);
    }
  }

  const phone = normalizeFrenchPhone(parsed.telephone || '');
  const linkedin =
    typeof parsed.linkedin_url === 'string' &&
    /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/company\//i.test(parsed.linkedin_url.trim())
      ? parsed.linkedin_url.trim()
      : '';

  const contactName =
    typeof parsed.contact_name === 'string' &&
    parsed.contact_name.trim().split(/\s+/).length >= 2 &&
    parsed.contact_name.trim().length <= 50
      ? parsed.contact_name.trim()
      : '';

  return {
    provider: provider.id,
    email: primary || [...allEmails][0] || '',
    allEmails: [...allEmails],
    contactName,
    phone,
    linkedinUrl: linkedin,
    isHiring: Boolean(parsed.is_hiring),
  };
}

/**
 * Teste TOUS les providers LLM configurés (pour vérifier la chaîne de fallback).
 */
export async function testLlmConnection() {
  clearLlmCooldowns();
  const providers = resolveOrderedLlmProviders({ ignoreCooldown: true });
  if (providers.length === 0) {
    return {
      ok: false,
      message: 'Aucune clé LLM configurée (Gemini, Groq, Mistral, GitHub Models, Cerebras, OpenRouter…).',
      results: [],
    };
  }

  const results = [];
  for (const provider of providers) {
    try {
      const res = await callSingleProviderJson(
        provider,
        'Réponds uniquement en JSON valide: {"status":"ok"}',
        'Ping'
      );
      results.push({
        id: provider.id,
        label: provider.label,
        model: provider.model,
        ok: Boolean(res),
        message: res ? 'OK' : 'Réponse invalide',
      });
    } catch (err) {
      results.push({
        id: provider.id,
        label: provider.label,
        model: provider.model,
        ok: false,
        message: err.message,
      });
    }
  }

  const working = results.filter((r) => r.ok);
  const summary = results
    .map((r) => `${r.label}: ${r.ok ? 'OK' : 'Échec'}`)
    .join(' · ');

  return {
    ok: working.length > 0,
    message:
      working.length > 0
        ? `${working.length}/${results.length} LLM opérationnel(s) — ${summary}`
        : `Aucun LLM n’a répondu — ${summary}`,
    results,
  };
}
