import { CheckCircle2, Flame, RefreshCw, ShieldAlert, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { DomainDeliverabilityAudit, WarmupStatus } from '../../../utils/types';
import './DeliverabilityCard.scss';

interface DeliverabilityCardProps {
  dnsAudit: DomainDeliverabilityAudit | null;
  warmup: WarmupStatus | null;
  auditing: boolean;
  onRunAudit: () => void;
}

export function DeliverabilityCard({
  dnsAudit,
  warmup,
  auditing,
  onRunAudit,
}: DeliverabilityCardProps) {
  return (
    <div className="panel deliverability-card">
      <div className="settings-section">
        <h2 className="section-title">
          <span>
            <ShieldCheck size={14} className="deliv-icon" />
            Audit Délivrabilité DNS (SPF · DMARC · DKIM)
          </span>
          <button type="button" className="btn btn-primary" disabled={auditing} onClick={onRunAudit}>
            <RefreshCw size={14} />
            {auditing ? 'Analyse DNS…' : 'Lancer l’audit DNS'}
          </button>
        </h2>

        <div className="field-hint">
          Vérifie gratuitement via DNS que votre domaine expéditeur ne risque pas de tomber en spam
          (SPF, DMARC, DKIM, MX) et suit votre montée en charge (warm-up).
        </div>

        {warmup?.warmupActive && (
          <div className="deliv-warmup-banner">
            <Flame size={15} />
            <span>
              <strong>Warm-up actif :</strong> {warmup.stageLabel} (plafond cible :{' '}
              {warmup.configuredLimit}/jour)
            </span>
          </div>
        )}

        {dnsAudit ? (
          <div className="deliv-results">
            <div className="deliv-header">
              <div>
                <strong>Domaine analysé :</strong> {dnsAudit.domain || 'Non configuré'}
              </div>
              <span className={`badge deliv-grade deliv-grade-${dnsAudit.grade.toLowerCase()}`}>
                Note {dnsAudit.grade} · {dnsAudit.score}/100
              </span>
            </div>

            <div className="deliv-checks">
              {dnsAudit.checks.map((c) => (
                <div key={c.id} className={`deliv-check-item deliv-check-${c.status}`}>
                  <div className="deliv-check-head">
                    {c.status === 'ok' && <CheckCircle2 size={14} />}
                    {c.status === 'warn' && <AlertTriangle size={14} />}
                    {c.status === 'error' && <ShieldAlert size={14} />}
                    <span>{c.label}</span>
                  </div>
                  {c.tip && <div className="field-hint">{c.tip}</div>}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="deliv-empty">
            Cliquez sur « Lancer l’audit DNS » pour tester la configuration de votre adresse
            expéditeur.
          </div>
        )}
      </div>
    </div>
  );
}
