import { pool } from '../../db/pool.js';
import { getSenderProfile } from './senderProfileModel.js';

function mapPersonaRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    defaultPoste: r.default_poste || '',
    cvFilename: r.cv_filename || '',
    cvParsed: r.cv_parsed_json || null,
    stackKeywords: r.stack_keywords || '',
    defaultTemplateId: r.default_template_id ? Number(r.default_template_id) : null,
    isDefault: Boolean(r.is_default),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listPersonas() {
  const res = await pool.query(`SELECT * FROM candidate_personas ORDER BY is_default DESC, id ASC`);
  return res.rows.map(mapPersonaRow);
}

export async function getPersonaById(id) {
  const res = await pool.query(`SELECT * FROM candidate_personas WHERE id = $1`, [Number(id)]);
  return mapPersonaRow(res.rows[0]);
}

export async function createPersona(data) {
  const name = String(data.name || '').trim();
  if (!name) throw new Error('Le nom du profil (persona) est requis.');

  const res = await pool.query(
    `INSERT INTO candidate_personas (
       name, default_poste, cv_filename, cv_parsed_json, stack_keywords, default_template_id, is_default
     ) VALUES ($1, $2, $3, $4, $5, $6, FALSE)
     RETURNING *`,
    [
      name,
      String(data.defaultPoste || '').trim(),
      String(data.cvFilename || '').trim(),
      data.cvParsed ? JSON.stringify(data.cvParsed) : null,
      String(data.stackKeywords || '').trim(),
      data.defaultTemplateId ? Number(data.defaultTemplateId) : null,
    ]
  );
  return mapPersonaRow(res.rows[0]);
}

export async function updatePersona(id, data) {
  const existing = await getPersonaById(id);
  if (!existing) return null;

  let nextTemplateId = existing.defaultTemplateId;
  if (data.defaultTemplateId !== undefined) {
    nextTemplateId = data.defaultTemplateId ? Number(data.defaultTemplateId) : null;
  }

  const res = await pool.query(
    `UPDATE candidate_personas SET
       name = $2,
       default_poste = $3,
       cv_filename = $4,
       stack_keywords = $5,
       default_template_id = $6,
       updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      Number(id),
      data.name !== undefined ? String(data.name).trim() || existing.name : existing.name,
      data.defaultPoste !== undefined ? String(data.defaultPoste).trim() : existing.defaultPoste,
      data.cvFilename !== undefined ? String(data.cvFilename).trim() : existing.cvFilename,
      data.stackKeywords !== undefined ? String(data.stackKeywords).trim() : existing.stackKeywords,
      nextTemplateId,
    ]
  );
  return mapPersonaRow(res.rows[0]);
}

export async function savePersonaCvParsed(id, cvFilename, cvParsed) {
  const res = await pool.query(
    `UPDATE candidate_personas SET
       cv_filename = $2,
       cv_parsed_json = $3,
       updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [Number(id), String(cvFilename || '').trim(), cvParsed ? JSON.stringify(cvParsed) : null]
  );
  return mapPersonaRow(res.rows[0]);
}

export async function activatePersona(id) {
  const persona = await getPersonaById(id);
  if (!persona) return null;

  await pool.query(
    `UPDATE sender_profile SET
       active_persona_id = $1,
       default_poste = COALESCE(NULLIF($2, ''), default_poste),
       cv_filename = $3,
       cv_parsed_json = $4,
       stack_keywords = COALESCE(NULLIF($5, ''), stack_keywords),
       updated_at = NOW()
     WHERE id = 1`,
    [
      persona.id,
      persona.defaultPoste,
      persona.cvFilename,
      persona.cvParsed ? JSON.stringify(persona.cvParsed) : null,
      persona.stackKeywords,
    ]
  );
  const profile = await getSenderProfile();
  return { persona, profile };
}

export async function deletePersona(id) {
  const existing = await getPersonaById(id);
  if (!existing) return { deleted: false, reason: 'not_found' };
  if (existing.isDefault) return { deleted: false, reason: 'default_protected' };

  await pool.query(`DELETE FROM candidate_personas WHERE id = $1`, [Number(id)]);
  const profile = await getSenderProfile();
  if (profile?.activePersonaId === Number(id)) {
    const fallbackRes = await pool.query(
      `SELECT id FROM candidate_personas ORDER BY is_default DESC, id ASC LIMIT 1`
    );
    const fallbackId = fallbackRes.rows[0]?.id || null;
    if (fallbackId) {
      await activatePersona(fallbackId);
    } else {
      await pool.query(`UPDATE sender_profile SET active_persona_id = NULL WHERE id = 1`);
    }
  }
  return { deleted: true };
}
