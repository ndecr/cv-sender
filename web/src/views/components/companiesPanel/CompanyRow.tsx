import { memo } from 'react';
import { Briefcase, ExternalLink, Linkedin, PanelRightOpen } from 'lucide-react';
import {
  COMPANY_STATUS_OPTIONS,
  getMxDotClass,
  getMxDotTitle,
  getPriorityBadgeClass,
} from '../../../utils/scripts';
import type { Company, CompanyStatus } from '../../../utils/types';
import { AppSelect } from '../appSelect';

interface CompanyRowProps {
  row: Company;
  checked: boolean;
  onToggleSelect: (siren: string) => void;
  onSaveField: (siren: string, patch: Partial<Company>) => void;
  onOpenDrawer: (company: Company) => void;
}

export const CompanyRow = memo(function CompanyRow({
  row,
  checked,
  onToggleSelect,
  onSaveField,
  onOpenDrawer,
}: CompanyRowProps) {
  const prioClass = getPriorityBadgeClass(row.priorite);

  return (
    <tr className={checked ? 'row-selected' : ''}>
      <td data-label="Sélection">
        <input
          type="checkbox"
          aria-label={`Sélectionner ${row.nom_marque || row.raison_sociale}`}
          checked={checked}
          onChange={() => onToggleSelect(row.siren)}
        />
      </td>
      <td data-label="Priorité">
        <span className={`badge ${prioClass}`} title={`Score : ${row.score}/100`}>
          {row.priorite} · {row.score}
        </span>
      </td>
      <td data-label="Statut">
        <AppSelect<CompanyStatus>
          ariaLabel={`Statut de ${row.nom_marque}`}
          variant="status"
          statusTone={row.status}
          minWidth={122}
          value={row.status}
          options={COMPANY_STATUS_OPTIONS}
          onChange={(val) => onSaveField(row.siren, { status: val })}
        />
      </td>
      <td data-label="Entreprise">
        <input
          className="inline-input cell-company-name"
          aria-label="Nom de marque"
          defaultValue={row.nom_marque || row.raison_sociale}
          key={`${row.siren}-name-${row.nom_marque}`}
          onBlur={(e) => {
            const val = e.target.value.trim();
            if (val && val !== row.nom_marque) {
              onSaveField(row.siren, { nom_marque: val });
            }
          }}
        />
        <span className="cell-sub">{row.raison_sociale}</span>
      </td>
      <td data-label="Email & Contact">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0, width: '100%' }}>
          {row.email && (
            <span
              className={`mx-dot ${getMxDotClass(row.mx_valid)}`}
              title={(() => {
                if (row.email_verification_status === 'verified') return 'Boîte confirmée SMTP (250 OK)';
                if (row.email_verification_status === 'catch_all') return 'Domaine Catch-All (accepte tout)';
                if (row.email_verification_status === 'invalid') return 'Boîte rejetée ou MX invalide';
                return getMxDotTitle(row.mx_valid);
              })()}
            />
          )}
          {row.email && row.email_trust_grade && (
            <span
              className={`badge ${row.email_trust_grade === 'D' ? 'badge-danger' : 'badge-sector'}`}
              style={{ fontSize: '0.66rem', padding: '0.05rem 0.32rem' }}
              title={`Fiabilité email : ${row.email_trust_grade} (${row.email_trust_score || 0}/100 · ${row.email_verification_status || 'mx'})`}
            >
              {row.email_trust_grade}
            </span>
          )}
          <input
            className="inline-input"
            type="email"
            placeholder="Aucun email"
            aria-label="Adresse email"
            defaultValue={row.email}
            key={`${row.siren}-email-${row.email}`}
            onBlur={(e) => {
              const val = e.target.value.trim();
              if (val !== row.email) {
                onSaveField(row.siren, { email: val });
              }
            }}
          />
        </div>
        <input
          className="inline-input cell-sub"
          type="text"
          placeholder="Aucun contact"
          title="Laisser vide pour utiliser « Madame, Monsieur, » dans l'email"
          aria-label="Contact"
          defaultValue={row.contact_name || ''}
          key={`${row.siren}-contact-${row.contact_name || ''}`}
          onBlur={(e) => {
            const val = e.target.value.trim();
            if (val !== (row.contact_name || '')) {
              onSaveField(row.siren, { contact_name: val });
            }
          }}
        />
        {row.all_emails.length > 1 && (
          <button type="button" className="link-btn" onClick={() => onOpenDrawer(row)}>
            +{row.all_emails.length - 1} autre(s) email(s)
          </button>
        )}
      </td>
      <td data-label="Secteur">
        <div className="chips" style={{ gap: '0.25rem' }}>
          <span className="badge badge-sector">{row.secteur}</span>
          {row.is_hiring_tech && (
            <span
              className="badge badge-tech"
              title={
                row.detected_keywords.length > 0
                  ? `Mots-clés détectés : ${row.detected_keywords.join(', ')}`
                  : 'Signal recrutement détecté sur le site'
              }
            >
              Recrute
            </span>
          )}
          {row.ats_provider && (
            <span
              className="badge badge-a"
              title={`Portail recrutement ATS détecté : ${row.ats_provider}`}
            >
              ATS · {row.ats_provider}
            </span>
          )}
        </div>
        <span className="cell-sub" title={row.activite}>
          {row.activite.length > 42 ? `${row.activite.slice(0, 42)}…` : row.activite}
        </span>
      </td>
      <td data-label="Effectif">
        <div>{row.effectif}</div>
        {row.categorie_entreprise && <span className="cell-sub">{row.categorie_entreprise}</span>}
      </td>
      <td data-label="Localisation">
        <div>
          {row.code_postal} {row.commune}
        </div>
        <span className="cell-sub">{row.distance_km} km</span>
      </td>
      <td data-label="Liens">
        <div className="links-cell">
          {row.page_recrutement && (
            <a className="ext-link" href={row.page_recrutement} target="_blank" rel="noreferrer">
              <Briefcase size={13} aria-hidden="true" />
              Recrutement
            </a>
          )}
          {row.linkedin_url && (
            <a className="ext-link" href={row.linkedin_url} target="_blank" rel="noreferrer">
              <Linkedin size={13} aria-hidden="true" />
              LinkedIn
            </a>
          )}
          {row.site_web && (
            <a className="ext-link" href={row.site_web} target="_blank" rel="noreferrer">
              <ExternalLink size={13} aria-hidden="true" />
              Site web
            </a>
          )}
          {row.telephone && <span className="cell-sub">{row.telephone}</span>}
        </div>
      </td>
      <td data-label="Fiche">
        <button
          type="button"
          className="btn"
          style={{ minHeight: 28, padding: '0.2rem 0.45rem' }}
          title="Ouvrir la fiche détaillée & notes"
          onClick={() => onOpenDrawer(row)}
        >
          <PanelRightOpen size={14} />
        </button>
      </td>
    </tr>
  );
});
