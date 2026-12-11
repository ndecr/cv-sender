import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

const connectionString =
  process.env.DATABASE_URL || `postgres://${process.env.USER || 'postgres'}@localhost:5432/cv_sender`;

export const pool = new Pool({ connectionString });

/**
 * Initialise / migre le schéma PostgreSQL et pré-remplit sender_profile + email_templates si vides.
 */
export async function initDb() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);

  const existingProfile = await pool.query('SELECT id FROM sender_profile WHERE id = 1');
  if (existingProfile.rows.length === 0) {
    let seed = {
      firstName: '',
      lastName: '',
      email: process.env.SMTP_USER || '',
      subject: 'Candidature {{poste}} - {{senderName}}',
      greetingWithContact: 'Bonjour {{contactName}},',
      defaultGreeting: 'Madame, Monsieur,',
      message: [
        'Je me permets de vous contacter afin de vous proposer ma candidature au sein de {{companyName}}.',
        '',
        "Actuellement à la recherche d'une nouvelle opportunité en tant que {{poste}}, votre entreprise a particulièrement retenu mon attention.",
        '',
        'Vous trouverez ci-joint mon CV ainsi que ma lettre de motivation détaillant mon parcours et mes motivations.',
        '',
        'Je reste à votre disposition pour un entretien à votre convenance.',
      ].join('\n'),
      signature: 'Cordialement,\n{{senderName}}',
      allowNoAttachments: false,
      defaultPoste: 'Développeur Full-Stack',
    };

    const seedFile = path.join(ROOT_DIR, 'data', 'sender.seed.json');
    if (fs.existsSync(seedFile)) {
      try {
        const raw = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
        seed = {
          firstName: raw.firstName || seed.firstName,
          lastName: raw.lastName || seed.lastName,
          email: raw.email || seed.email,
          subject: raw.subject || seed.subject,
          greetingWithContact: raw.greetingWithContact || seed.greetingWithContact,
          defaultGreeting: raw.defaultGreeting || seed.defaultGreeting,
          message: Array.isArray(raw.message) ? raw.message.join('\n') : raw.message || seed.message,
          signature: Array.isArray(raw.signature)
            ? raw.signature.join('\n')
            : raw.signature || seed.signature,
          allowNoAttachments: Boolean(raw.allowNoAttachments),
          defaultPoste: raw.defaultPoste || seed.defaultPoste,
        };
      } catch {
        // Ignorer seed invalide
      }
    }

    await pool.query(
      `INSERT INTO sender_profile (
         id, first_name, last_name, email, default_poste, subject,
         greeting_with_contact, default_greeting, message, signature, allow_no_attachments
       ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        seed.firstName,
        seed.lastName,
        seed.email,
        seed.defaultPoste,
        seed.subject,
        seed.greetingWithContact,
        seed.defaultGreeting,
        seed.message,
        seed.signature,
        seed.allowNoAttachments,
      ]
    );
  }

  const existingTemplates = await pool.query('SELECT COUNT(*)::int AS cnt FROM email_templates');
  if ((existingTemplates.rows[0]?.cnt || 0) === 0) {
    const profileRes = await pool.query('SELECT * FROM sender_profile WHERE id = 1');
    const profile = profileRes.rows[0] || null;
    const sig = profile?.signature || 'Cordialement,\n{{senderName}}';

    const defaultTemplates = [
      {
        name: 'Général (Par défaut)',
        sectorIds: [],
        subject: profile?.subject || 'Candidature {{poste}} - {{senderName}}',
        greetingWithContact: profile?.greeting_with_contact || 'Bonjour {{contactName}},',
        defaultGreeting: profile?.default_greeting || 'Madame, Monsieur,',
        message:
          profile?.message ||
          [
            'Je me permets de vous contacter afin de vous proposer ma candidature au sein de {{companyName}}.',
            '',
            "Actuellement à la recherche d'une nouvelle opportunité en tant que {{poste}}, votre entreprise a particulièrement retenu mon attention.",
            '',
            'Vous trouverez ci-joint mon CV détaillant mon parcours et mes réalisations.',
            '',
            'Je reste à votre disposition pour un entretien à votre convenance.',
          ].join('\n'),
        signature: sig,
        isDefault: true,
        isFollowup: false,
      },
      {
        name: 'Tech, ESN & Éditeurs',
        sectorIds: ['tech'],
        subject: 'Candidature {{poste}} - {{senderName}}',
        greetingWithContact: 'Bonjour {{contactName}},',
        defaultGreeting: 'Bonjour,',
        message: [
          "Passionné par le développement web moderne (TypeScript, React, Node.js), je suis actuellement à la recherche d'un poste de {{poste}} à proximité de {{ville}}.",
          '',
          "L'activité technique de {{companyName}} a retenu mon attention et je serais ravi de contribuer à vos projets produits ou clients.",
          '',
          'Vous trouverez mon CV en pièce jointe. Je suis disponible pour un premier échange technique ou visio quand cela vous arrange.',
        ].join('\n'),
        signature: sig,
        isDefault: false,
        isFollowup: false,
      },
      {
        name: 'Agence digitale & Design',
        sectorIds: ['agences'],
        subject: 'Candidature {{poste}} — {{companyName}}',
        greetingWithContact: 'Bonjour {{contactName}},',
        defaultGreeting: 'Bonjour l’équipe {{companyName}},',
        message: [
          'Je vous écris pour vous proposer ma candidature en tant que {{poste}} au sein de {{companyName}}.',
          '',
          "Habitué à travailler sur des interfaces soignées, rapides et sur-mesure (React, TypeScript, Node.js), j'apprécie particulièrement la variété des projets menés en agence.",
          '',
          'Vous trouverez mon CV ci-joint et serais ravi de vous présenter mes réalisations lors d’un échange.',
        ].join('\n'),
        signature: sig,
        isDefault: false,
        isFollowup: false,
      },
      {
        name: 'DSI, PME & Grands Comptes',
        sectorIds: ['assurance-finance', 'nautisme-industrie', 'ecommerce', 'conseil', 'logistique', 'sante', 'energie'],
        subject: 'Candidature spontanée {{poste}} - {{senderName}}',
        greetingWithContact: 'Bonjour {{contactName}},',
        defaultGreeting: 'Madame, Monsieur,',
        message: [
          "Dans le cadre de ma recherche d'un poste de {{poste}} à proximité de {{ville}}, je me permets de vous adresser ma candidature spontanée.",
          '',
          "Votre secteur ({{secteur}}) et l'envergure de {{companyName}} correspondent pleinement aux environnements applicatifs dans lesquels je souhaite m'investir durablement.",
          '',
          'Vous trouverez mon CV en pièce jointe. Je reste à votre entière disposition pour échanger sur vos besoins actuels ou à venir.',
        ].join('\n'),
        signature: sig,
        isDefault: false,
        isFollowup: false,
      },
      {
        name: 'Relance J+7 (Follow-up)',
        sectorIds: [],
        subject: 'Re: Candidature {{poste}} - {{senderName}}',
        greetingWithContact: 'Bonjour {{contactName}},',
        defaultGreeting: 'Madame, Monsieur,',
        message: [
          'Je me permets de revenir brièvement vers vous suite à ma candidature envoyée la semaine dernière pour un poste de {{poste}} au sein de {{companyName}}.',
          '',
          'Toujours très intéressé par vos projets, je reste à votre disposition pour un rapide échange téléphonique ou visio si un besoin se profile au sein de vos équipes.',
        ].join('\n'),
        signature: sig,
        isDefault: false,
        isFollowup: true,
      },
      {
        name: 'Relance J+14 (Dernière relance)',
        sectorIds: [],
        subject: 'Dernier suivi : Candidature {{poste}} - {{senderName}}',
        greetingWithContact: 'Bonjour {{contactName}},',
        defaultGreeting: 'Madame, Monsieur,',
        message: [
          'Je vous adresse un tout dernier message concernant ma candidature au poste de {{poste}} chez {{companyName}}.',
          '',
          'Si le timing n’est pas idéal actuellement, n’hésitez pas à conserver mon profil pour vos prochains besoins. Je reste bien entendu disponible pour un court échange.',
        ].join('\n'),
        signature: sig,
        isDefault: false,
        isFollowup: true,
      },
    ];

    for (const t of defaultTemplates) {
      await pool.query(
        `INSERT INTO email_templates (
           name, sector_ids, subject, greeting_with_contact, default_greeting,
           message, signature, attachments_json, is_default, is_followup
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, '[]'::jsonb, $8, $9)`,
        [
          t.name,
          JSON.stringify(t.sectorIds),
          t.subject,
          t.greetingWithContact,
          t.defaultGreeting,
          t.message,
          t.signature,
          t.isDefault,
          t.isFollowup,
        ]
      );
    }
  }

  const existingPersonas = await pool.query('SELECT COUNT(*)::int AS cnt FROM candidate_personas');
  if ((existingPersonas.rows[0]?.cnt || 0) === 0) {
    const profileRes = await pool.query('SELECT * FROM sender_profile WHERE id = 1');
    const p = profileRes.rows[0];
    if (p) {
      const inserted = await pool.query(
        `INSERT INTO candidate_personas (
           name, default_poste, cv_filename, cv_parsed_json, stack_keywords, is_default
         ) VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id`,
        [
          p.default_poste || 'Profil principal',
          p.default_poste || 'Développeur Full-Stack',
          p.cv_filename || '',
          p.cv_parsed_json ? JSON.stringify(p.cv_parsed_json) : null,
          p.stack_keywords || '',
        ]
      );
      const personaId = inserted.rows[0]?.id || null;
      if (personaId) {
        await pool.query('UPDATE sender_profile SET active_persona_id = $1 WHERE id = 1', [personaId]);
      }
    }
  }
}
