import type { FormEvent } from 'react';
import { Bot, ExternalLink, Save, Trash2, Wifi } from 'lucide-react';
import type { LlmFormState } from '../../../hooks/useConfigForm';
import type { CreditsStatus, SafeEnvSettings } from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './LlmConfigCard.scss';

const LLM_PROVIDER_OPTIONS = [
  { value: 'auto', label: 'Automatique (cascade)' },
  { value: 'gemini', label: 'Google Gemini (gratuit)' },
  { value: 'groq', label: 'Groq GPT-OSS 120B (gratuit)' },
  { value: 'mistral', label: 'Mistral AI (gratuit)' },
  { value: 'github', label: 'GitHub Models GPT-4o-mini (gratuit)' },
  { value: 'cerebras', label: 'Cerebras Qwen (gratuit)' },
  { value: 'openrouter', label: 'OpenRouter :free (gratuit)' },
  { value: 'openai', label: 'OpenAI API (payant)' },
  { value: 'anthropic', label: 'Anthropic Claude (payant)' },
];

type LlmSecretKey = Exclude<keyof LlmFormState, 'LLM_PROVIDER' | 'LLM_MODEL'>;

interface LlmProviderFieldMeta {
  key: LlmSecretKey;
  label: string;
  tag: string;
  url: string;
  placeholder: string;
  setFlag: keyof SafeEnvSettings;
  maskedKey: keyof SafeEnvSettings;
}

const LLM_KEY_ITEMS: LlmProviderFieldMeta[] = [
  {
    key: 'GEMINI_API_KEY',
    label: 'Google Gemini',
    tag: 'gratuit sans CB',
    url: 'https://aistudio.google.com/apikey',
    placeholder: 'AIza...',
    setFlag: 'GEMINI_API_KEY_SET',
    maskedKey: 'GEMINI_API_KEY_MASKED',
  },
  {
    key: 'GROQ_API_KEY',
    label: 'Groq',
    tag: 'gratuit sans CB',
    url: 'https://console.groq.com/keys',
    placeholder: 'gsk_...',
    setFlag: 'GROQ_API_KEY_SET',
    maskedKey: 'GROQ_API_KEY_MASKED',
  },
  {
    key: 'MISTRAL_API_KEY',
    label: 'Mistral AI',
    tag: 'Experiment gratuit',
    url: 'https://console.mistral.ai/api-keys',
    placeholder: 'Clé Mistral',
    setFlag: 'MISTRAL_API_KEY_SET',
    maskedKey: 'MISTRAL_API_KEY_MASKED',
  },
  {
    key: 'GITHUB_MODELS_TOKEN',
    label: 'GitHub Models (GPT-4o-mini)',
    tag: 'PAT GitHub gratuit',
    url: 'https://github.com/settings/tokens',
    placeholder: 'ghp_... ou github_pat_...',
    setFlag: 'GITHUB_MODELS_TOKEN_SET',
    maskedKey: 'GITHUB_MODELS_TOKEN_MASKED',
  },
  {
    key: 'CEREBRAS_API_KEY',
    label: 'Cerebras',
    tag: 'gratuit sans CB',
    url: 'https://cloud.cerebras.ai/',
    placeholder: 'csk-...',
    setFlag: 'CEREBRAS_API_KEY_SET',
    maskedKey: 'CEREBRAS_API_KEY_MASKED',
  },
  {
    key: 'OPENROUTER_API_KEY',
    label: 'OpenRouter',
    tag: 'modèles :free sans CB',
    url: 'https://openrouter.ai/keys',
    placeholder: 'sk-or-...',
    setFlag: 'OPENROUTER_API_KEY_SET',
    maskedKey: 'OPENROUTER_API_KEY_MASKED',
  },
  {
    key: 'OPENAI_API_KEY',
    label: 'OpenAI API',
    tag: 'optionnel, pay-as-you-go',
    url: 'https://platform.openai.com/api-keys',
    placeholder: 'sk-...',
    setFlag: 'OPENAI_API_KEY_SET',
    maskedKey: 'OPENAI_API_KEY_MASKED',
  },
  {
    key: 'ANTHROPIC_API_KEY',
    label: 'Anthropic Claude',
    tag: 'optionnel, pay-as-you-go',
    url: 'https://console.anthropic.com/settings/keys',
    placeholder: 'sk-ant-...',
    setFlag: 'ANTHROPIC_API_KEY_SET',
    maskedKey: 'ANTHROPIC_API_KEY_MASKED',
  },
];

interface LlmConfigCardProps {
  llmForm: LlmFormState;
  setLlmForm: (next: LlmFormState) => void;
  envInfo: SafeEnvSettings | null;
  credits: CreditsStatus | null;
  savingLlm: boolean;
  testingLlm: boolean;
  onSaveLlm: (e: FormEvent) => void;
  onTestLlm: () => void;
  onClearSecret: (keyName: string) => void;
}

export function LlmConfigCard({
  llmForm,
  setLlmForm,
  envInfo,
  credits,
  savingLlm,
  testingLlm,
  onSaveLlm,
  onTestLlm,
  onClearSecret,
}: LlmConfigCardProps) {
  return (
    <section className="panel llm-config-card">
      <form className="settings-section" onSubmit={onSaveLlm}>
        <h2 className="section-title">
          <span>
            <Bot size={14} className="llm-title-icon" />
            Extraction IA / LLM gratuit (sans CB)
          </span>
          <div className="action-group">
            <button type="button" className="btn" disabled={testingLlm} onClick={onTestLlm}>
              <Wifi size={14} />
              {testingLlm ? 'Test…' : 'Tester LLM'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingLlm}>
              <Save size={14} />
              {savingLlm ? 'Enreg…' : 'Enregistrer'}
            </button>
          </div>
        </h2>

        <div className="field-stack">
          <div className="field-hint">
            En cas de limite (HTTP 429) ou d’indisponibilité, l’app bascule{' '}
            <strong>automatiquement sur le fournisseur suivant</strong>.
            {credits?.llm?.fallbackChain && credits.llm.fallbackChain.length > 0 && (
              <>
                {' '}
                Chaîne active : <strong>{credits.llm.fallbackChain.join(' → ')}</strong> (
                {credits.llm.usedLocal || 0} appels).
              </>
            )}
          </div>

          <div className="field-grid">
            <div className="field">
              <label>Fournisseur prioritaire</label>
              <AppSelect
                ariaLabel="Fournisseur LLM prioritaire"
                size="md"
                value={llmForm.LLM_PROVIDER}
                onChange={(val) => setLlmForm({ ...llmForm, LLM_PROVIDER: val })}
                options={LLM_PROVIDER_OPTIONS}
              />
            </div>
            <div className="field">
              <label htmlFor="llm-model">Modèle personnalisé (opt.)</label>
              <input
                id="llm-model"
                name="cv_sender_custom_model"
                autoComplete="off"
                className="input"
                placeholder="Laisser vide = modèle par défaut"
                value={llmForm.LLM_MODEL}
                onChange={(e) => setLlmForm({ ...llmForm, LLM_MODEL: e.target.value })}
              />
            </div>
          </div>

          {LLM_KEY_ITEMS.map((item) => {
            const isSet = Boolean(envInfo?.[item.setFlag]);
            const masked = String(envInfo?.[item.maskedKey] || '');
            return (
              <div key={item.key} className="field">
                <label htmlFor={`k-${item.key}`}>
                  <span>
                    {item.label}{' '}
                    <a className="ext-link" href={item.url} target="_blank" rel="noreferrer">
                      ({item.tag} <ExternalLink size={11} />)
                    </a>
                  </span>
                  <span className="field-hint">{isSet ? masked : 'Non configurée'}</span>
                </label>
                <div className="secret-row">
                  <input
                    id={`k-${item.key}`}
                    name={`secret_${item.key}`}
                    autoComplete="new-password"
                    className="input"
                    type="password"
                    placeholder={isSet ? 'Laisser vide pour conserver' : item.placeholder}
                    value={llmForm[item.key]}
                    onChange={(e) => setLlmForm({ ...llmForm, [item.key]: e.target.value })}
                  />
                  {isSet && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => onClearSecret(item.key)}
                      title={`Effacer ${item.key}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </form>
    </section>
  );
}
