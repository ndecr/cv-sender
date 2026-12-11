import { useState } from 'react';
import { Check, FileSearch, Plus, Trash2, Users } from 'lucide-react';
import type { AttachmentFile, CandidatePersona } from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './PersonasConfigCard.scss';

interface PersonasConfigCardProps {
  personas: CandidatePersona[];
  activePersonaId: number | null;
  attachments: AttachmentFile[];
  busyId: number | null;
  onCreatePersona: (payload: {
    name: string;
    defaultPoste: string;
    cvFilename?: string;
    stackKeywords?: string;
  }) => Promise<unknown>;
  onActivatePersona: (id: number) => void;
  onUpdatePersonaCv: (id: number, cvFilename: string) => void;
  onParsePersonaCv: (id: number, filename?: string) => void;
  onDeletePersona: (id: number) => void;
}

export function PersonasConfigCard({
  personas,
  activePersonaId,
  attachments,
  busyId,
  onCreatePersona,
  onActivatePersona,
  onUpdatePersonaCv,
  onParsePersonaCv,
  onDeletePersona,
}: PersonasConfigCardProps) {
  const [name, setName] = useState('');
  const [defaultPoste, setDefaultPoste] = useState('');
  const [cvFilename, setCvFilename] = useState('');
  const [stackKeywords, setStackKeywords] = useState('');
  const [creating, setCreating] = useState(false);

  const pdfOptions = [
    { value: '', label: 'Aucun CV spécifique' },
    ...attachments
      .filter((a) => a.filename.toLowerCase().endsWith('.pdf'))
      .map((a) => ({ value: a.filename, label: a.filename })),
  ];

  const handleCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      await onCreatePersona({
        name: name.trim(),
        defaultPoste: defaultPoste.trim() || name.trim(),
        cvFilename,
        stackKeywords: stackKeywords.trim(),
      });
      setName('');
      setDefaultPoste('');
      setCvFilename('');
      setStackKeywords('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="panel personas-config-card">
      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <Users size={14} className="personas-icon" />
            Profils / CV multiples ({personas.length})
          </span>
        </h2>

        <div className="field-hint">
          Créez plusieurs casquettes (ex. Développeur Full-Stack, Tech Lead, Chef de projet) avec
          chacune son CV PDF analysé et ses mots-clés. Basculez en 1 clic avant une campagne.
        </div>

        <div className="personas-list">
          {personas.map((p) => {
            const isActive = p.id === activePersonaId;
            const isBusy = busyId === p.id;
            const validCvFilename = pdfOptions.some((o) => o.value === p.cvFilename)
              ? p.cvFilename
              : '';
            return (
              <div
                key={p.id}
                className={`persona-row ${isActive ? 'persona-row-active' : ''}`}
              >
                <div className="persona-info">
                  <div className="persona-head">
                    <strong>{p.name}</strong>
                    {isActive && <span className="badge badge-ok">Actif</span>}
                    {p.isDefault && <span className="badge badge-sector">Principal</span>}
                  </div>
                  <div className="field-hint">
                    Poste : {p.defaultPoste || '—'}
                    {p.cvParsed ? ' · Synthèse IA en cache' : ' · CV non analysé'}
                  </div>
                  <div className="persona-cv-picker">
                    <AppSelect
                      ariaLabel={`CV PDF pour ${p.name}`}
                      size="sm"
                      minWidth={220}
                      options={pdfOptions}
                      value={validCvFilename}
                      onChange={(val) => onUpdatePersonaCv(p.id, val)}
                      placeholder="Associer un CV PDF…"
                    />
                  </div>
                </div>
                <div className="action-group">
                  {!isActive && (
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={isBusy}
                      onClick={() => onActivatePersona(p.id)}
                    >
                      <Check size={12} />
                      Activer
                    </button>
                  )}
                  {validCvFilename && (
                    <button
                      type="button"
                      className="btn btn-xs"
                      disabled={isBusy}
                      onClick={() => onParsePersonaCv(p.id, validCvFilename)}
                      title="Analyser le CV PDF de ce profil"
                    >
                      <FileSearch size={12} />
                      Analyser CV
                    </button>
                  )}
                  {!p.isDefault && (
                    <button
                      type="button"
                      className="btn btn-danger btn-xs"
                      disabled={isBusy}
                      onClick={() => onDeletePersona(p.id)}
                      aria-label={`Supprimer ${p.name}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="persona-create-box">
          <div className="field-grid">
            <div className="field">
              <label htmlFor="persona-name">Nom du profil</label>
              <input
                id="persona-name"
                className="input input-sm"
                placeholder="ex: Tech Lead Node/React"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="persona-poste">Poste par défaut ({'{{poste}}'})</label>
              <input
                id="persona-poste"
                className="input input-sm"
                placeholder="ex: Tech Lead Full-Stack"
                value={defaultPoste}
                onChange={(e) => setDefaultPoste(e.target.value)}
              />
            </div>
          </div>
          <div className="field-grid">
            <div className="field">
              <label>CV PDF associé</label>
              <AppSelect
                ariaLabel="CV PDF associé au profil"
                size="md"
                options={pdfOptions}
                value={cvFilename}
                onChange={setCvFilename}
                placeholder="Choisir un CV PDF…"
              />
            </div>
            <div className="field">
              <label htmlFor="persona-stack">Mots-clés détection (optionnel)</label>
              <input
                id="persona-stack"
                className="input input-sm"
                placeholder="react, node, architecture, management..."
                value={stackKeywords}
                onChange={(e) => setStackKeywords(e.target.value)}
              />
            </div>
          </div>
          <div className="persona-create-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={creating || !name.trim()}
              onClick={() => void handleCreate()}
            >
              <Plus size={14} />
              Ajouter ce profil
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
