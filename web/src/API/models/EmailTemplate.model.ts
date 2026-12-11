import type { EmailTemplate } from '../../utils/types';

export class EmailTemplateModel {
  public static fromJSON(raw: EmailTemplate): EmailTemplate {
    return {
      ...raw,
      sectorIds: Array.isArray(raw.sectorIds) ? raw.sectorIds : [],
      attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
      isDefault: Boolean(raw.isDefault),
      isFollowup: Boolean(raw.isFollowup),
    };
  }
}
