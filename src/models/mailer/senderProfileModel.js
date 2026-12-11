import { pool } from '../../db/pool.js';

function mapProfileRow(r) {
  if (!r) return null;
  return {
    firstName: r.first_name,
    lastName: r.last_name,
    senderName: `${r.first_name} ${r.last_name}`.trim(),
    email: r.email,
    phone: r.phone || '',
    addressLine: r.address_line || '',
    postalCode: r.postal_code || '',
    city: r.city || '',
    linkedinUrl: r.linkedin_url || '',
    defaultPoste: r.default_poste,
    subject: r.subject,
    greetingWithContact: r.greeting_with_contact,
    defaultGreeting: r.default_greeting,
    message: r.message,
    signature: r.signature,
    allowNoAttachments: Boolean(r.allow_no_attachments),
    dailyLimit: Number(r.daily_limit) || 35,
    stackKeywords: r.stack_keywords || '',
    cvFilename: r.cv_filename || '',
    cvParsed: r.cv_parsed_json || null,
    linkedinData: r.linkedin_data_json || null,
    signatureFilename: r.signature_filename || '',
    warmupEnabled: Boolean(r.warmup_enabled),
    warmupStartDate: r.warmup_start_date ? new Date(r.warmup_start_date).toISOString().slice(0, 10) : null,
    activePersonaId: r.active_persona_id ? Number(r.active_persona_id) : null,
    updatedAt: r.updated_at,
  };
}

export async function getSenderProfile() {
  const res = await pool.query('SELECT * FROM sender_profile WHERE id = 1');
  return mapProfileRow(res.rows[0]);
}

export async function saveSenderProfile(data) {
  await pool.query(
    `UPDATE sender_profile SET
       first_name = $1,
       last_name = $2,
       email = $3,
       phone = $4,
       address_line = $5,
       postal_code = $6,
       city = $7,
       linkedin_url = $8,
       default_poste = $9,
       subject = $10,
       greeting_with_contact = $11,
       default_greeting = $12,
       message = $13,
       signature = $14,
       allow_no_attachments = $15,
       daily_limit = $16,
       stack_keywords = $17,
       warmup_enabled = $18,
       warmup_start_date = CASE
         WHEN $18 = TRUE AND warmup_start_date IS NULL THEN CURRENT_DATE
         WHEN $18 = FALSE THEN NULL
         ELSE COALESCE($19::date, warmup_start_date)
       END,
       updated_at = NOW()
     WHERE id = 1`,
    [
      (data.firstName || '').trim(),
      (data.lastName || '').trim(),
      (data.email || '').trim(),
      (data.phone || '').trim(),
      (data.addressLine || '').trim(),
      (data.postalCode || '').trim(),
      (data.city || '').trim(),
      (data.linkedinUrl || '').trim(),
      (data.defaultPoste || '').trim(),
      data.subject || 'Candidature {{poste}} - {{senderName}}',
      data.greetingWithContact || 'Bonjour {{contactName}},',
      data.defaultGreeting || 'Madame, Monsieur,',
      data.message || '',
      data.signature || '',
      Boolean(data.allowNoAttachments),
      Math.max(1, Math.min(500, Number(data.dailyLimit) || 35)),
      String(data.stackKeywords || '').trim(),
      Boolean(data.warmupEnabled),
      data.warmupStartDate || null,
    ]
  );
  return getSenderProfile();
}

export async function saveCvParsedProfile(cvFilename, cvParsed) {
  await pool.query(
    `UPDATE sender_profile SET
       cv_filename = $1,
       cv_parsed_json = $2,
       updated_at = NOW()
     WHERE id = 1`,
    [String(cvFilename || '').trim(), cvParsed ? JSON.stringify(cvParsed) : null]
  );
  return getSenderProfile();
}

export async function saveLinkedinProfileData(linkedinUrl, linkedinData) {
  await pool.query(
    `UPDATE sender_profile SET
       linkedin_url = COALESCE(NULLIF($1, ''), linkedin_url),
       linkedin_data_json = $2,
       updated_at = NOW()
     WHERE id = 1`,
    [String(linkedinUrl || '').trim(), linkedinData ? JSON.stringify(linkedinData) : null]
  );
  return getSenderProfile();
}

export async function clearDeletedCvReferences(deletedFilename, fallbackFilename = '') {
  const safeDeleted = String(deletedFilename || '').trim();
  if (!safeDeleted) return getSenderProfile();
  await pool.query(
    `UPDATE sender_profile
     SET cv_filename = $2,
         cv_parsed_json = NULL,
         updated_at = NOW()
     WHERE id = 1 AND cv_filename = $1`,
    [safeDeleted, String(fallbackFilename || '').trim()]
  );
  await pool.query(
    `UPDATE candidate_personas
     SET cv_filename = '',
         cv_parsed_json = NULL,
         updated_at = NOW()
     WHERE cv_filename = $1`,
    [safeDeleted]
  );
  return getSenderProfile();
}

export async function saveSignatureFilename(filename) {
  await pool.query(
    `UPDATE sender_profile SET
       signature_filename = $1,
       updated_at = NOW()
     WHERE id = 1`,
    [String(filename || '').trim()]
  );
  return getSenderProfile();
}
