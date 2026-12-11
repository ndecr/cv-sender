import { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import { useDialogLifecycle } from '../../../hooks';
import { AppSelect } from '../appSelect';
import './ImportCsvModal.scss';

interface ImportCsvModalProps {
  open: boolean;
  defaultPoste: string;
  onClose: () => void;
  onImport: (payload: {
    csvText: string;
    mapping: Record<string, string>;
    defaultPoste: string;
  }) => Promise<void>;
}

const TARGET_FIELDS = [
  { key: 'nom_marque', label: 'Entreprise / Raison sociale' },
  { key: 'email', label: 'Email' },
  { key: 'contact_name', label: 'Contact / Dirigeant' },
  { key: 'commune', label: 'Ville / Commune' },
  { key: 'code_postal', label: 'Code postal' },
  { key: 'site_web', label: 'Site web' },
  { key: 'telephone', label: 'Téléphone' },
  { key: 'secteur', label: 'Secteur' },
  { key: 'poste', label: 'Poste visé' },
  { key: 'siren', label: 'SIREN (opt.)' },
  { key: 'notes', label: 'Notes' },
];

function extractCsvPreview(csvText: string) {
  const cleaned = csvText.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [] as string[], sampleCount: 0 };
  const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.replace(/^"|"$/g, '').trim());
  return { headers, sampleCount: Math.max(0, lines.length - 1) };
}

export function ImportCsvModal({ open, defaultPoste, onClose, onImport }: ImportCsvModalProps) {
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(open, onClose);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [filename, setFilename] = useState('');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);

  const preview = useMemo(() => extractCsvPreview(csvText), [csvText]);

  const headerOptions = useMemo(
    () => [
      { value: '', label: '— Auto / Ignorer —' },
      ...preview.headers.map((h) => ({ value: h, label: h })),
    ],
    [preview.headers]
  );

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setFilename(file.name);
    setCsvText(text);
    setMapping({});
  };

  const handleConfirm = async () => {
    if (!csvText.trim()) return;
    setImporting(true);
    try {
      await onImport({ csvText, mapping, defaultPoste });
      setCsvText('');
      setFilename('');
      setMapping({});
      onClose();
    } catch {
      // Erreur notifiée par useCompanies
    } finally {
      setImporting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog import-csv-dialog"
      aria-labelledby="import-csv-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-shell">
        <div className="dialog-header">
          <h2 id="import-csv-title">
            <FileSpreadsheet size={16} className="import-title-icon" />
            Importer des entreprises depuis un CSV
          </h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          <div className="field-stack">
            <div className="import-drop-row">
              <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                <Upload size={14} />
                Choisir un fichier .csv
              </button>
              <span className="field-hint">
                {filename
                  ? `${filename} (${preview.sampleCount} ligne(s), ${preview.headers.length} colonnes)`
                  : 'Séparateur virgule (,) ou point-virgule (;) détecté automatiquement.'}
              </span>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="import-hidden-input"
                onChange={(e) => void handleFilePick(e.target.files?.[0])}
              />
            </div>

            <div className="field">
              <label htmlFor="csv-paste">Ou collez directement votre CSV ici</label>
              <textarea
                id="csv-paste"
                className="textarea import-csv-textarea"
                placeholder="Entreprise;Email;Ville;Contact&#10;Acme Tech;recrutement@acme.example;Lyon;Camille Durand"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
              />
            </div>

            {preview.headers.length > 0 && (
              <div className="field-stack">
                <div className="detail-meta-label">
                  Mapping optionnel des colonnes (laissez « Auto » pour la détection automatique)
                </div>
                <div className="import-mapping-grid">
                  {TARGET_FIELDS.map((field) => (
                    <div key={field.key} className="field">
                      <label>{field.label}</label>
                      <AppSelect
                        ariaLabel={`Colonne CSV pour ${field.label}`}
                        size="sm"
                        minWidth={130}
                        value={mapping[field.key] || ''}
                        options={headerOptions}
                        onChange={(val) => setMapping((prev) => ({ ...prev, [field.key]: val }))}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={importing || preview.sampleCount === 0}
            onClick={() => void handleConfirm()}
          >
            <Upload size={14} />
            {importing ? 'Import en cours…' : `Importer (${preview.sampleCount})`}
          </button>
        </div>
      </div>
    </dialog>
  );
}
