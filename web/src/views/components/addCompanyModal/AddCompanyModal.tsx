import { useEffect, useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { useDialogLifecycle } from '../../../hooks';
import type { ActivityCategory, CreateManualCompanyPayload } from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './AddCompanyModal.scss';

interface AddCompanyModalProps {
  open: boolean;
  categories: ActivityCategory[];
  defaultPoste: string;
  onClose: () => void;
  onSubmit: (payload: CreateManualCompanyPayload) => Promise<void>;
}

export function AddCompanyModal({
  open,
  categories,
  defaultPoste,
  onClose,
  onSubmit,
}: AddCompanyModalProps) {
  const { dialogRef, handleBackdropClick } = useDialogLifecycle(open, onClose);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    nom_marque: '',
    email: '',
    contact_name: '',
    poste: defaultPoste,
    secteur_id: 'tech',
    site_web: '',
    page_recrutement: '',
    linkedin_url: '',
    commune: '',
    code_postal: '',
    notes: '',
  });

  useEffect(() => {
    if (open) {
      setForm((prev) => ({ ...prev, poste: prev.poste || defaultPoste }));
    }
  }, [open, defaultPoste]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.nom_marque.trim()) return;
    setSaving(true);
    try {
      const cat = categories.find((c) => c.id === form.secteur_id);
      await onSubmit({
        ...form,
        secteur: cat?.shortLabel || 'Tech & Logiciel',
      });
      setForm({
        nom_marque: '',
        email: '',
        contact_name: '',
        poste: defaultPoste,
        secteur_id: 'tech',
        site_web: '',
        page_recrutement: '',
        linkedin_url: '',
        commune: '',
        code_postal: '',
        notes: '',
      });
      onClose();
    } catch {
      // Erreur déjà notifiée par useCompanies : on laisse la modale ouverte pour correction
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog add-company-dialog"
      aria-labelledby="add-company-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={handleBackdropClick}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <form className="dialog-shell" onSubmit={handleSubmit}>
        <div className="dialog-header">
          <h2 id="add-company-title">Ajouter une entreprise manuellement</h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Fermer">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          <div className="field-stack">
            <div className="field-grid">
              <div className="field">
                <label htmlFor="add-name">Nom de l’entreprise *</label>
                <input
                  id="add-name"
                  className="input"
                  required
                  placeholder="ex: Acme Tech"
                  value={form.nom_marque}
                  onChange={(e) => setForm({ ...form, nom_marque: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Secteur</label>
                <AppSelect
                  ariaLabel="Secteur"
                  size="md"
                  value={form.secteur_id}
                  options={categories.map((c) => ({ value: c.id, label: c.shortLabel }))}
                  onChange={(val) => setForm({ ...form, secteur_id: val })}
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="add-email">Adresse email</label>
                <input
                  id="add-email"
                  className="input"
                  type="email"
                  placeholder="recrutement@entreprise.fr"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="add-contact">Nom du contact</label>
                <input
                  id="add-contact"
                  className="input"
                  placeholder="Optionnel"
                  value={form.contact_name}
                  onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="add-poste">Poste visé</label>
                <input
                  id="add-poste"
                  className="input"
                  value={form.poste}
                  onChange={(e) => setForm({ ...form, poste: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="add-ville">Ville</label>
                <input
                  id="add-ville"
                  className="input"
                  placeholder="ex: Lyon"
                  value={form.commune}
                  onChange={(e) => setForm({ ...form, commune: e.target.value })}
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="add-site">Site web</label>
                <input
                  id="add-site"
                  className="input"
                  placeholder="https://..."
                  value={form.site_web}
                  onChange={(e) => setForm({ ...form, site_web: e.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="add-linkedin">LinkedIn / Offre</label>
                <input
                  id="add-linkedin"
                  className="input"
                  placeholder="https://www.linkedin.com/company/..."
                  value={form.linkedin_url}
                  onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="add-notes">Notes (offre repérée, stack, contact…)</label>
              <textarea
                id="add-notes"
                className="textarea"
                style={{ minHeight: 74 }}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Plus size={15} />
            {saving ? 'Ajout…' : 'Ajouter en BDD'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
