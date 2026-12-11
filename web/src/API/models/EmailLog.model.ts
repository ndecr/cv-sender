import type { EmailLogEntry } from '../../utils/types';

export class EmailLogModel {
  public static fromJSON(raw: EmailLogEntry): EmailLogEntry {
    return {
      ...raw,
      attachments_json: Array.isArray(raw.attachments_json) ? raw.attachments_json : [],
      is_followup: Boolean(raw.is_followup),
      days_since: typeof raw.days_since === 'number' ? raw.days_since : Number(raw.days_since || 0),
    };
  }
}
