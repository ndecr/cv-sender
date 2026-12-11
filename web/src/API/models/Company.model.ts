import type { Company } from '../../utils/types';

export class CompanyModel {
  public static fromJSON(raw: Company): Company {
    return {
      ...raw,
      distance_km: Number(raw.distance_km || 0),
      score: Number(raw.score || 0),
      sent_count: Number(raw.sent_count || 0),
      email_duplicate_count: Number(raw.email_duplicate_count || 0),
      has_cover_letter: Boolean(raw.has_cover_letter),
      icebreaker: raw.icebreaker || '',
      all_emails: Array.isArray(raw.all_emails) ? raw.all_emails : [],
      detected_keywords: Array.isArray(raw.detected_keywords) ? raw.detected_keywords : [],
      is_hiring_tech: Boolean(raw.is_hiring_tech),
      mx_valid: raw.mx_valid === null || raw.mx_valid === undefined ? null : Boolean(raw.mx_valid),
    };
  }

  public static displayName(company: Company): string {
    return company.nom_marque || company.nom_commercial || company.raison_sociale;
  }
}
