/* global document */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { getResourceLimits } from '../../utils/index.js';
import {
  detectStackKeywords,
  extractEmailsFromHtml,
  extractLinkedinCompanyUrl,
  extractPhonesFromHtml,
  isJobEmail,
} from './websiteScraperService.js';

const FALLBACK_CHROME_PATHS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
];

const ANTI_BOT_MARKERS =
  /cf-turnstile|challenges\.cloudflare\.com|g-recaptcha|hcaptcha\.com|verify you are human|just a moment\.\.\./i;

const JOB_HREF_TERMS = ['recrut', 'carri', 'rejoindre', 'emploi', 'job', 'career'];
const CONTACT_HREF_TERMS = ['contact', 'mentions', 'legal'];

function isContactOrJobLink(href, text) {
  const hay = `${href || ''} ${text || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return (
    JOB_HREF_TERMS.some((term) => hay.includes(term)) ||
    CONTACT_HREF_TERMS.some((term) => hay.includes(term))
  );
}

function isJobLinkText(href, text) {
  const hay = `${href || ''} ${text || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return JOB_HREF_TERMS.some((term) => hay.includes(term));
}

export function findLocalChromePath() {
  const custom = process.env.CHROME_PATH?.trim();
  const candidates = custom ? [custom, ...FALLBACK_CHROME_PATHS] : FALLBACK_CHROME_PATHS;
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // Ignore
    }
  }
  return '';
}

export function getHeadlessBrowserStatus() {
  const executablePath = findLocalChromePath();
  return {
    available: Boolean(executablePath),
    executablePath,
  };
}

let sharedBrowser = null;
let launchPromise = null;
let pagesRenderedSinceLaunch = 0;
let browserSerialQueue = Promise.resolve();

function enqueueBrowserTask(fn) {
  const run = browserSerialQueue.then(fn, fn);
  browserSerialQueue = run.catch(() => {});
  return run;
}

async function getSharedBrowser() {
  const recycleLimit = getResourceLimits().browserRecycleEvery;
  if (sharedBrowser && pagesRenderedSinceLaunch >= recycleLimit) {
    await closeSharedBrowser();
  }
  if (sharedBrowser && sharedBrowser.connected) return sharedBrowser;
  if (launchPromise) return launchPromise;

  const executablePath = findLocalChromePath();
  if (!executablePath) return null;

  launchPromise = puppeteer
    .launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-default-apps',
        '--disable-sync',
        '--mute-audio',
        '--js-flags=--max-old-space-size=192',
      ],
    })
    .then((browser) => {
      sharedBrowser = browser;
      pagesRenderedSinceLaunch = 0;
      browser.on('disconnected', () => {
        if (sharedBrowser === browser) sharedBrowser = null;
      });
      return browser;
    })
    .catch(() => null)
    .finally(() => {
      launchPromise = null;
    });

  return launchPromise;
}

export async function closeSharedBrowser() {
  pagesRenderedSinceLaunch = 0;
  if (sharedBrowser) {
    try {
      await sharedBrowser.close();
    } catch {
      // Ignore
    }
    sharedBrowser = null;
  }
}

async function renderPageInTab(browser, url, timeoutMs = 11000) {
  const page = await browser.newPage();
  try {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const type = req.resourceType();
      if (['image', 'media', 'font', 'stylesheet'].includes(type)) {
        req.abort().catch(() => {});
      } else {
        req.continue().catch(() => {});
      }
    });

    await page.setUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    );
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'fr-FR,fr;q=0.9' });

    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    if (!response || response.status() >= 400) return null;

    // Attente courte pour laisser les SPA (React/Vue/Wix) hydrater le DOM / footer
    await new Promise((r) => setTimeout(r, 900));

    pagesRenderedSinceLaunch++;
    const html = (await page.content()).slice(0, 500_000);
    // Respect strict : si page protégée par CAPTCHA / Turnstile, on abandonne immédiatement
    if (ANTI_BOT_MARKERS.test(html)) {
      return { blockedByBotGate: true };
    }

    const finalUrl = page.url();
    const visibleText = await page.evaluate(() => (document.body?.innerText || '').slice(0, 4500));
    const links = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a[href]')).map((a) => ({
        href: a.getAttribute('href') || '',
        text: (a.textContent || '').trim(),
      }))
    );

    return { html, finalUrl, visibleText, links, blockedByBotGate: false };
  } catch {
    return null;
  } finally {
    await page.close().catch(() => {});
  }
}

function collectCandidateSubUrls(links, baseUrl) {
  const candidateSubUrls = [];
  const seen = new Set([baseUrl.href]);

  for (const link of links || []) {
    if (!isContactOrJobLink(link.href, link.text)) continue;
    try {
      const resolved = new URL(link.href, baseUrl);
      if (resolved.hostname !== baseUrl.hostname || seen.has(resolved.href)) continue;
      seen.add(resolved.href);
      candidateSubUrls.push({ href: resolved.href, isJob: isJobLinkText(link.href, link.text) });
    } catch {
      // Ignorer URL malformée
    }
  }

  return candidateSubUrls.sort((a, b) => Number(b.isJob) - Number(a.isJob));
}

function mergePageIntoState(state, html, hostname, jobMode, stackKeywords) {
  for (const e of extractEmailsFromHtml(html, hostname, jobMode)) state.emails.add(e);
  for (const p of extractPhonesFromHtml(html)) state.phones.add(p);
  if (!state.linkedinUrl) state.linkedinUrl = extractLinkedinCompanyUrl(html);
  for (const kw of detectStackKeywords(html, stackKeywords)) state.keywordSet.add(kw);
}

function hasSatisfiedEmail(emails, jobMode) {
  if (emails.size === 0) return false;
  return !jobMode || [...emails].some(isJobEmail);
}

/**
 * Fallback navigateur headless (Chrome local via puppeteer-core) utilisé uniquement
 * quand fetch() n'a pas trouvé d'email (sites SPA React/Vue/Wix ou emails injectés en JS).
 */
export function scrapeWebsiteWithBrowser(websiteUrl, options = {}) {
  if (!websiteUrl || options?.signal?.aborted) return Promise.resolve(null);
  return enqueueBrowserTask(() => runBrowserScrapeUnlocked(websiteUrl, options));
}

async function runBrowserScrapeUnlocked(websiteUrl, options = {}) {
  const { jobMode = true, stackKeywords = undefined, signal = null } = options;
  if (!websiteUrl || signal?.aborted) return null;

  const browser = await getSharedBrowser();
  if (!browser || signal?.aborted) return null;

  const home = await renderPageInTab(browser, websiteUrl);
  if (!home || home.blockedByBotGate || signal?.aborted) return null;

  let baseUrl;
  try {
    baseUrl = new URL(home.finalUrl || websiteUrl);
  } catch {
    return null;
  }

  const state = {
    emails: new Set(),
    phones: new Set(),
    linkedinUrl: '',
    keywordSet: new Set(),
  };
  mergePageIntoState(state, home.html, baseUrl.hostname, jobMode, stackKeywords);
  const textParts = [`[JS-ACCUEIL ${baseUrl.href}]\n${home.visibleText}`];

  const candidateSubUrls = collectCandidateSubUrls(home.links, baseUrl);
  const firstJobPage = candidateSubUrls.find((u) => u.isJob)?.href || '';

  if (!hasSatisfiedEmail(state.emails, jobMode) && !signal?.aborted) {
    for (const subItem of candidateSubUrls.slice(0, 2)) {
      if (signal?.aborted) break;
      const sub = await renderPageInTab(browser, subItem.href, 9000);
      if (!sub || sub.blockedByBotGate) continue;

      textParts.push(`[JS-PAGE ${subItem.href}]\n${sub.visibleText}`);
      mergePageIntoState(state, sub.html, baseUrl.hostname, jobMode, stackKeywords);
      if (hasSatisfiedEmail(state.emails, jobMode)) break;
    }
  }

  const allEmails = [...state.emails].slice(0, 6);
  return {
    email: allEmails[0] || '',
    allEmails,
    phone: [...state.phones][0] || '',
    jobPageUrl: firstJobPage,
    linkedinUrl: state.linkedinUrl,
    matchedKeywords: [...state.keywordSet].slice(0, 12),
    textDigest: textParts.join('\n\n').slice(0, 9000),
  };
}
