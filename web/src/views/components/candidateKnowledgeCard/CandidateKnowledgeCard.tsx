import { useEffect, useState, type RefObject } from 'react';
import {
  FileText,
  Linkedin,
  PenTool,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatDateTimeFr } from '../../../utils/scripts';
import type { AttachmentFile, SafeEnvSettings, SenderProfile } from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './CandidateKnowledgeCard.scss';

interface CandidateKnowledgeCardProps {
  profileDraft: SenderProfile | null;
  setProfileDraft: (draft: SenderProfile) => void;
  attachments: AttachmentFile[];
  envInfo: SafeEnvSettings | null;
  parsingCv: boolean;
  syncingLinkedin: boolean;
  linkedinTokenDraft: string;
  setLinkedinTokenDraft: (val: string) => void;
  signatureImageUrl: string;
  signatureInputRef: RefObject<HTMLInputElement | null>;
  linkedinPdfInputRef: RefObject<HTMLInputElement | null>;
  onParseCv: (filename: string) => void;
  onUploadSignature: (file: File | undefined) => void;
  onDeleteSignature: () => void;
  onUploadLinkedinPdf: (file: File | undefined) => void;
  onSyncLinkedinUrl: () => void;
  onSaveLinkedinManual: (headline: string, summary: string, skills: string) => void;
}

export function CandidateKnowledgeCard({
  profileDraft,
  setProfileDraft,
  attachments,
  envInfo,
  parsingCv,
  syncingLinkedin,
  linkedinTokenDraft,
  setLinkedinTokenDraft,
  signatureImageUrl,
  signatureInputRef,
  linkedinPdfInputRef,
  onParseCv,
  onUploadSignature,
  onDeleteSignature,
  onUploadLinkedinPdf,
  onSyncLinkedinUrl,
  onSaveLinkedinManual,
}: CandidateKnowledgeCardProps) {
  const pdfAttachments = attachments.filter((a) => a.filename.toLowerCase().endsWith('.pdf'));
  const pdfNamesKey = pdfAttachments.map((a) => a.filename).join('|');
  const [selectedCv, setSelectedCv] = useState(() => {
    const existing = pdfAttachments.find((a) => a.filename === profileDraft?.cvFilename);
    return existing?.filename || pdfAttachments[0]?.filename || '';
  });
  const [liHeadline, setLiHeadline] = useState(profileDraft?.linkedinData?.headline || '');
  const [liSummary, setLiSummary] = useState(profileDraft?.linkedinData?.summary || '');
  const [liSkills, setLiSkills] = useState((profileDraft?.linkedinData?.skills || []).join(', '));

  useEffect(() => {
    const names = pdfNamesKey ? pdfNamesKey.split('|') : [];
    setSelectedCv((prev) => {
      if (prev && names.includes(prev)) return prev;
      if (profileDraft?.cvFilename && names.includes(profileDraft.cvFilename)) {
        return profileDraft.cvFilename;
      }
      return names[0] || '';
    });
  }, [pdfNamesKey, profileDraft?.cvFilename]);

  useEffect(() => {
    if (profileDraft?.linkedinData) {
      setLiHeadline(profileDraft.linkedinData.headline || '');
      setLiSummary(profileDraft.linkedinData.summary || '');
      setLiSkills((profileDraft.linkedinData.skills || []).join(', '));
    }
  }, [profileDraft?.linkedinData]);

  const cvParsed = profileDraft?.cvParsed || null;

  return (
    <section className="panel candidate-knowledge-card">
      {/* 1. Signature manuscrite pour PDF */}
      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <PenTool size={14} className="ck-title-icon" />
            Signature manuscrite (Lettres PDF)
          </span>
          <div className="action-group">
            <button
              type="button"
              className="btn"
              onClick={() => signatureInputRef.current?.click()}
            >
              <Upload size={14} />
              {signatureImageUrl ? 'Remplacer' : 'Uploader signature'}
            </button>
            {signatureImageUrl && (
              <button
                type="button"
                className="btn btn-danger"
                title="Supprimer la signature"
                onClick={onDeleteSignature}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
          <input
            ref={signatureInputRef}
            type="file"
            accept=".png,.jpg,.jpeg"
            className="ck-hidden-input"
            onChange={(e) => onUploadSignature(e.target.files?.[0])}
          />
        </h2>

        <div className="field-stack">
          <span className="field-hint">
            PNG (fond transparent idéal) ou JPG stocké localement dans <code>data/signatures/</code>{' '}
            (ignoré par Git). Apposée en bas à droite de chaque lettre de motivation PDF.
          </span>
          {signatureImageUrl ? (
            <div className="signature-preview-box">
              <img src={signatureImageUrl} alt="Aperçu de la signature manuscrite" />
            </div>
          ) : (
            <div className="field-hint">Aucune signature uploadée pour le moment.</div>
          )}
        </div>
      </div>

      {/* 2. Passe 1 : Analyse CV PDF en mémoire */}
      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <FileText size={14} className="ck-title-icon" />
            Mémoire IA du CV (Passe 1)
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={parsingCv || !selectedCv}
            onClick={() => onParseCv(selectedCv)}
          >
            <RefreshCw size={14} />
            {(() => {
              if (parsingCv) return 'Analyse…';
              return cvParsed ? 'Refresh CV' : 'Analyser le CV';
            })()}
          </button>
        </h2>

        <div className="field-stack">
          <span className="field-hint">
            Lit votre CV PDF <strong>une seule fois</strong> et garde vos expériences &amp;
            compétences en mémoire pour toutes vos lettres de motivation et accroches IA.
          </span>

          {pdfAttachments.length === 0 ? (
            <div className="field-hint">
              Uploadez d’abord votre CV au format <code>.pdf</code> dans « Pièces jointes » ci-dessus.
            </div>
          ) : (
            <div className="field">
              <label>CV PDF source</label>
              <AppSelect
                ariaLabel="Choisir le CV PDF à analyser"
                size="md"
                value={selectedCv}
                onChange={setSelectedCv}
                options={pdfAttachments.map((a) => ({ value: a.filename, label: a.filename }))}
              />
            </div>
          )}

          {cvParsed && (
            <div className="parsed-summary-box">
              <div className="parsed-summary-head">
                <strong>{cvParsed.headline || cvParsed.sourceFilename || 'CV en mémoire'}</strong>
                {cvParsed.parsedAt && (
                  <span className="field-hint">
                    Analysé le {formatDateTimeFr(cvParsed.parsedAt)} ({cvParsed.parsedBy || 'IA'})
                  </span>
                )}
              </div>
              {cvParsed.summary && <p className="parsed-summary-text">{cvParsed.summary}</p>}
              <div className="field-hint">
                {cvParsed.experiences?.length || 0} expérience(s) · {cvParsed.skills?.length || 0}{' '}
                compétence(s) extraites
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Profil LinkedIn */}
      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <Linkedin size={14} className="ck-title-icon" />
            Profil LinkedIn (enrichissement lettres IA)
          </span>
          <div className="action-group">
            <button
              type="button"
              className="btn"
              disabled={syncingLinkedin}
              onClick={() => linkedinPdfInputRef.current?.click()}
              title="LinkedIn → Plus → Enregistrer au format PDF (100% gratuit et complet)"
            >
              <Upload size={14} />
              Import PDF LinkedIn
            </button>
            <button
              type="button"
              className="btn"
              disabled={syncingLinkedin || !profileDraft?.linkedinUrl}
              onClick={onSyncLinkedinUrl}
            >
              <Sparkles size={14} />
              {syncingLinkedin ? 'Sync…' : 'Sync URL'}
            </button>
          </div>
          <input
            ref={linkedinPdfInputRef}
            type="file"
            accept=".pdf"
            className="ck-hidden-input"
            onChange={(e) => onUploadLinkedinPdf(e.target.files?.[0])}
          />
        </h2>

        <div className="field-stack">
          <div className="field-grid">
            <div className="field">
              <label htmlFor="cfg-linkedin-url">URL de votre profil LinkedIn</label>
              <input
                id="cfg-linkedin-url"
                className="input"
                placeholder="https://www.linkedin.com/in/votre-profil"
                value={profileDraft?.linkedinUrl || ''}
                onChange={(e) =>
                  profileDraft && setProfileDraft({ ...profileDraft, linkedinUrl: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="cfg-linkedin-token">
                <span>Token API LinkedIn (opt. Scrapingdog)</span>
                {envInfo?.LINKEDIN_API_TOKEN_SET && (
                  <span className="field-hint">{envInfo.LINKEDIN_API_TOKEN_MASKED}</span>
                )}
              </label>
              <input
                id="cfg-linkedin-token"
                name="secret_linkedin_token"
                autoComplete="new-password"
                className="input"
                type="password"
                placeholder={
                  envInfo?.LINKEDIN_API_TOKEN_SET
                    ? 'Laisser vide pour conserver'
                    : 'Optionnel (sinon Import PDF LinkedIn gratuit)'
                }
                value={linkedinTokenDraft}
                onChange={(e) => setLinkedinTokenDraft(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="cfg-li-headline">Titre / Accroche LinkedIn (éditable)</label>
            <input
              id="cfg-li-headline"
              className="input input-sm"
              placeholder="ex: Directeur Technique / Développeur Full-Stack"
              value={liHeadline}
              onChange={(e) => setLiHeadline(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-li-summary">Infos / Résumé LinkedIn retenu pour les lettres</label>
            <textarea
              id="cfg-li-summary"
              className="textarea ck-textarea"
              placeholder="Collez ou ajustez votre section Infos / expériences LinkedIn (ou utilisez Import PDF LinkedIn ci-dessus)."
              value={liSummary}
              onChange={(e) => setLiSummary(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="cfg-li-skills">Compétences LinkedIn (séparées par des virgules)</label>
            <div className="secret-row">
              <input
                id="cfg-li-skills"
                className="input input-sm"
                value={liSkills}
                onChange={(e) => setLiSkills(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                disabled={syncingLinkedin}
                onClick={() => onSaveLinkedinManual(liHeadline, liSummary, liSkills)}
              >
                <Save size={14} />
                Mémoriser
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
