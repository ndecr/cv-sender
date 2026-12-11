import { describe, expect, it } from 'vitest';
import { CompanyModel, EmailLogModel, EmailTemplateModel } from '..';
import type { Company, EmailLogEntry, EmailTemplate } from '../../../utils/types';

describe('API/models', () => {
  it('CompanyModel.fromJSON normalise les nombres, tableaux et booléens', () => {
    const raw = {
      siren: '123456789',
      nom_marque: 'Acme',
      nom_commercial: '',
      raison_sociale: 'ACME SAS',
      distance_km: '12.5' as unknown as number,
      score: '80' as unknown as number,
      sent_count: '2' as unknown as number,
      all_emails: null as unknown as string[],
      detected_keywords: null as unknown as string[],
      is_hiring_tech: 1 as unknown as boolean,
      mx_valid: null,
    } as Company;

    const normalized = CompanyModel.fromJSON(raw);
    expect(normalized.distance_km).toBe(12.5);
    expect(normalized.score).toBe(80);
    expect(normalized.sent_count).toBe(2);
    expect(normalized.all_emails).toEqual([]);
    expect(normalized.detected_keywords).toEqual([]);
    expect(normalized.is_hiring_tech).toBe(true);
    expect(normalized.mx_valid).toBeNull();
    expect(CompanyModel.displayName(normalized)).toBe('Acme');
  });

  it('EmailTemplateModel.fromJSON garantit sectorIds et attachments en tableaux', () => {
    const normalized = EmailTemplateModel.fromJSON({
      id: 1,
      name: 'Test',
      sectorIds: null as unknown as string[],
      attachments: undefined as unknown as string[],
      subject: 'S',
      greetingWithContact: 'G1',
      defaultGreeting: 'G2',
      message: 'M',
      signature: 'Sig',
      isDefault: 0 as unknown as boolean,
      isFollowup: 1 as unknown as boolean,
    } as EmailTemplate);

    expect(normalized.sectorIds).toEqual([]);
    expect(normalized.attachments).toEqual([]);
    expect(normalized.isDefault).toBe(false);
    expect(normalized.isFollowup).toBe(true);
  });

  it('EmailLogModel.fromJSON normalise days_since et attachments_json', () => {
    const normalized = EmailLogModel.fromJSON({
      id: 10,
      company_siren: '900000001',
      company_name: 'Alpha',
      recipient_email: 'rh@alpha.fr',
      subject: 'Sub',
      body: 'Body',
      attachments_json: null as unknown as string[],
      status: 'sent',
      is_followup: 0 as unknown as boolean,
      template_name: 'Tech',
      message_id: null,
      error_code: null,
      error_message: null,
      sent_at: '2026-01-01T10:00:00Z',
      days_since: '8.5' as unknown as number,
    } as EmailLogEntry);

    expect(normalized.attachments_json).toEqual([]);
    expect(normalized.is_followup).toBe(false);
    expect(normalized.days_since).toBe(8.5);
  });
});
