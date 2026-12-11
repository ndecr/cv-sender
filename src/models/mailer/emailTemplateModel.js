import { pool } from '../../db/pool.js';

function mapTemplateRow(r) {
  return {
    id: r.id,
    name: r.name,
    sectorIds: Array.isArray(r.sector_ids) ? r.sector_ids : [],
    subject: r.subject,
    greetingWithContact: r.greeting_with_contact,
    defaultGreeting: r.default_greeting,
    message: r.message,
    signature: r.signature,
    attachments: Array.isArray(r.attachments_json) ? r.attachments_json : [],
    isDefault: Boolean(r.is_default),
    isFollowup: Boolean(r.is_followup),
    updatedAt: r.updated_at,
  };
}

export async function listEmailTemplates() {
  const res = await pool.query(
    `SELECT * FROM email_templates ORDER BY is_default DESC, is_followup ASC, id ASC`
  );
  return res.rows.map(mapTemplateRow);
}

export async function saveEmailTemplate(data) {
  const sectorIds = Array.isArray(data.sectorIds) ? data.sectorIds : [];
  const attachments = Array.isArray(data.attachments) ? data.attachments : [];

  if (data.isDefault) {
    await pool.query('UPDATE email_templates SET is_default = FALSE WHERE id <> COALESCE($1, -1)', [
      data.id || null,
    ]);
  }

  if (data.id) {
    const res = await pool.query(
      `UPDATE email_templates SET
         name = $2,
         sector_ids = $3,
         subject = $4,
         greeting_with_contact = $5,
         default_greeting = $6,
         message = $7,
         signature = $8,
         attachments_json = $9,
         is_default = $10,
         is_followup = $11,
         updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        Number(data.id),
        (data.name || 'Sans nom').trim(),
        JSON.stringify(sectorIds),
        data.subject || '',
        data.greetingWithContact || 'Bonjour {{contactName}},',
        data.defaultGreeting || 'Madame, Monsieur,',
        data.message || '',
        data.signature || '',
        JSON.stringify(attachments),
        Boolean(data.isDefault),
        Boolean(data.isFollowup),
      ]
    );
    return res.rows[0] ? mapTemplateRow(res.rows[0]) : null;
  }

  const res = await pool.query(
    `INSERT INTO email_templates (
       name, sector_ids, subject, greeting_with_contact, default_greeting,
       message, signature, attachments_json, is_default, is_followup
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [
      (data.name || 'Nouveau template').trim(),
      JSON.stringify(sectorIds),
      data.subject || 'Candidature {{poste}} - {{senderName}}',
      data.greetingWithContact || 'Bonjour {{contactName}},',
      data.defaultGreeting || 'Madame, Monsieur,',
      data.message || '',
      data.signature || '',
      JSON.stringify(attachments),
      Boolean(data.isDefault),
      Boolean(data.isFollowup),
    ]
  );
  return mapTemplateRow(res.rows[0]);
}

export async function deleteEmailTemplate(id) {
  await pool.query('DELETE FROM email_templates WHERE id = $1 AND is_default = FALSE', [Number(id)]);
}
