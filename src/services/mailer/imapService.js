import { ImapFlow } from 'imapflow';
import { pool } from '../../db/pool.js';
import { insertCompanyActivity, updateCompanyFields } from '../../models/index.js';

const BOUNCE_SENDER_MARKERS = ['mailer-daemon', 'postmaster', 'mail-daemon', 'bounce', 'autoreply'];
const BOUNCE_SUBJECT_MARKERS = [
  'delivery status notification',
  'undelivered mail',
  'undeliverable',
  'mail delivery failed',
  'returned mail',
  'failure notice',
  'echec de remise',
  'non remis',
];

export function getImapConfigStatus() {
  const host = (process.env.IMAP_HOST || '').trim();
  const port = Number(process.env.IMAP_PORT) || 993;
  const secure = process.env.IMAP_SECURE !== 'false';
  const user = (process.env.IMAP_USER || process.env.SMTP_USER || '').trim();
  const pass = (process.env.IMAP_PASSWORD || process.env.SMTP_PASSWORD || '').trim();

  return {
    configured: Boolean(host && user && pass),
    host,
    port,
    secure,
    user,
  };
}

function createImapClient() {
  const cfg = getImapConfigStatus();
  if (!cfg.configured) {
    throw new Error(
      'Configuration IMAP incomplète. Renseignez IMAP_HOST (et vos identifiants) dans Configuration.'
    );
  }
  const pass = (process.env.IMAP_PASSWORD || process.env.SMTP_PASSWORD || '').trim();
  return new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass },
    logger: false,
  });
}

function isBounceMessage(fromAddr, subject) {
  const lowerFrom = String(fromAddr || '').toLowerCase();
  const lowerSubj = String(subject || '').toLowerCase();
  if (BOUNCE_SENDER_MARKERS.some((m) => lowerFrom.includes(m))) return true;
  return BOUNCE_SUBJECT_MARKERS.some((m) => lowerSubj.includes(m));
}

function extractBouncedEmail(rawText, knownEmailsSet) {
  const lower = String(rawText || '').toLowerCase();
  for (const candidate of knownEmailsSet) {
    if (lower.includes(candidate)) return candidate;
  }
  return '';
}

function normalizeMessageId(raw) {
  return String(raw || '').trim().replace(/^<|>$/g, '').toLowerCase();
}

export function classifyIncomingImapMessage(msg, indexes) {
  const fromAddr = String(msg.fromEmail || '').trim().toLowerCase();
  const subject = String(msg.subject || '');

  if (isBounceMessage(fromAddr, subject)) {
    const bouncedEmail = extractBouncedEmail(msg.bodySnippet || subject, indexes.knownEmails);
    if (!bouncedEmail) return null;
    const match = indexes.byEmail.get(bouncedEmail);
    if (!match) return null;
    return { kind: 'bounce', siren: match.company_siren, email: bouncedEmail, companyName: match.company_name };
  }

  const inReply = normalizeMessageId(msg.inReplyTo);
  if (inReply && indexes.byMessageId.has(inReply)) {
    const match = indexes.byMessageId.get(inReply);
    return { kind: 'reply', siren: match.company_siren, email: match.recipient_email, companyName: match.company_name };
  }

  if (fromAddr && indexes.byEmail.has(fromAddr)) {
    const match = indexes.byEmail.get(fromAddr);
    return { kind: 'reply', siren: match.company_siren, email: fromAddr, companyName: match.company_name };
  }

  return null;
}

export async function verifyImapConnection() {
  const client = createImapClient();
  try {
    await client.connect();
    await client.logout();
    const cfg = getImapConfigStatus();
    return { ok: true, message: `Connexion IMAP réussie (${cfg.host}:${cfg.port}).` };
  } catch (err) {
    return { ok: false, message: err.message || 'Échec connexion IMAP.' };
  }
}

async function loadSentLogsIndex() {
  const res = await pool.query(
    `SELECT company_siren, company_name, recipient_email, message_id
     FROM email_logs
     WHERE status = 'sent' AND company_siren IS NOT NULL
     ORDER BY sent_at DESC
     LIMIT 1000`
  );
  const byMessageId = new Map();
  const byEmail = new Map();
  const knownEmails = new Set();

  for (const row of res.rows) {
    const email = String(row.recipient_email || '').trim().toLowerCase();
    if (email) {
      knownEmails.add(email);
      if (!byEmail.has(email)) byEmail.set(email, row);
    }
    const mid = normalizeMessageId(row.message_id);
    if (mid && !byMessageId.has(mid)) {
      byMessageId.set(mid, row);
    }
  }

  return { byMessageId, byEmail, knownEmails };
}

function extractReadableReplySnippet(rawSource) {
  const str = String(rawSource || '').slice(0, 6000);
  const sep = str.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
  const idx = str.indexOf(sep);
  const body = idx >= 0 ? str.slice(idx + sep.length) : str;
  return body
    .replace(/<[^<>]{1,200}>/g, ' ')
    .replace(/=[0-9A-F]{2}/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
}

export async function syncImapReplies({ days = 30 } = {}) {
  const indexes = await loadSentLogsIndex();
  if (indexes.knownEmails.size === 0) {
    return {
      ok: true,
      scanned: 0,
      repliesDetected: 0,
      bouncesDetected: 0,
      updatedSirens: [],
      message: 'Aucun email envoyé en base à synchroniser.',
    };
  }

  const client = createImapClient();
  const sinceDate = new Date(Date.now() - Math.max(1, Number(days) || 30) * 86400_000);
  const replySirens = new Set();
  const bounceSirens = new Set();
  let scanned = 0;

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = await client.search({ since: sinceDate });
      const recentUids = uids.slice(-300);

      for await (const msg of client.fetch(recentUids, {
        envelope: true,
        source: { maxLength: 6000 },
      })) {
        scanned++;
        const fromEmail = msg.envelope?.from?.[0]?.address || '';
        const subject = msg.envelope?.subject || '';
        const inReplyTo = msg.envelope?.inReplyTo || '';
        const bodySnippet = msg.source ? msg.source.toString('utf8') : '';

        const match = classifyIncomingImapMessage(
          { fromEmail, subject, inReplyTo, bodySnippet },
          indexes
        );
        if (!match?.siren) continue;

        if (match.kind === 'bounce') {
          bounceSirens.add(match.siren);
          await updateCompanyFields(match.siren, { mx_valid: false, status: 'ignored' });
          await insertCompanyActivity({
            companySiren: match.siren,
            type: 'email_bounce',
            title: `Bounce détecté (${match.email})`,
            content: subject || 'Message non remis (Mailer-Daemon).',
            metadata: { fromEmail, subject },
          }).catch(() => {});
        } else if (match.kind === 'reply') {
          replySirens.add(match.siren);
          await pool.query(
            `UPDATE companies
             SET status = CASE WHEN status IN ('new', 'to_contact', 'sent') THEN 'replied' ELSE status END,
                 updated_at = NOW()
             WHERE siren = $1`,
            [match.siren]
          );
          await insertCompanyActivity({
            companySiren: match.siren,
            type: 'email_reply',
            title: `Réponse reçue : ${subject || '(sans objet)'}`,
            content: extractReadableReplySnippet(bodySnippet),
            metadata: { fromEmail, subject },
          }).catch(() => {});
        }
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (err) {
    try {
      client.close();
    } catch {
      // Ignore close error
    }
    throw new Error(`Erreur synchronisation IMAP : ${err.message}`, { cause: err });
  }

  return {
    ok: true,
    scanned,
    repliesDetected: replySirens.size,
    bouncesDetected: bounceSirens.size,
    updatedSirens: [...new Set([...replySirens, ...bounceSirens])],
    message: `IMAP synchronisé (${scanned} messages analysés) : ${replySirens.size} réponse(s), ${bounceSirens.size} bounce(s).`,
  };
}
