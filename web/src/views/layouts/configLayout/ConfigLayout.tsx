import { useEffect } from 'react';
import { useConfigForm, useDeliverability, usePersonas } from '../../../hooks';
import {
  CandidateKnowledgeCard,
  DataMaintenanceCard,
  DeliverabilityCard,
  EnvKeysConfigCard,
  LlmConfigCard,
  PersonasConfigCard,
  ProfileConfigCard,
  SmtpConfigCard,
} from '../../components';
import './ConfigLayout.scss';

export function ConfigLayout() {
  const c = useConfigForm();
  const deliv = useDeliverability();
  const personas = usePersonas();

  const attachmentsKey = c.attachments.map((a) => a.filename).join('|');
  useEffect(() => {
    void personas.loadPersonas();
  }, [attachmentsKey, c.profileDraft?.cvFilename, personas.loadPersonas]);

  return (
    <div className="config-grid">
      <div className="config-stack">
        <ProfileConfigCard
          profileDraft={c.profileDraft}
          setProfileDraft={c.setProfileDraft}
          dailyQuota={c.dailyQuota}
          attachments={c.attachments}
          attachmentsDir={c.localEnvForm.ATTACHMENTS_DIR}
          savingProfile={c.savingProfile}
          fileInputRef={c.fileInputRef}
          onSaveProfile={c.handleSaveProfile}
          onFileUpload={(file) => void c.handleFileUpload(file)}
          onDeleteAttachment={(filename) => void c.handleDeleteAttachment(filename)}
        />

        <PersonasConfigCard
          personas={personas.personas}
          activePersonaId={personas.activePersonaId}
          attachments={c.attachments}
          busyId={personas.busyId}
          onCreatePersona={personas.createPersona}
          onActivatePersona={(id) => void personas.activatePersona(id)}
          onUpdatePersonaCv={(id, filename) => void personas.updatePersonaCv(id, filename)}
          onParsePersonaCv={(id, filename) => void personas.parsePersonaCv(id, filename)}
          onDeletePersona={(id) => void personas.removePersona(id)}
        />

        <CandidateKnowledgeCard
          profileDraft={c.profileDraft}
          setProfileDraft={c.setProfileDraft}
          attachments={c.attachments}
          envInfo={c.envInfo}
          parsingCv={c.parsingCv}
          syncingLinkedin={c.syncingLinkedin}
          linkedinTokenDraft={c.linkedinTokenDraft}
          setLinkedinTokenDraft={c.setLinkedinTokenDraft}
          signatureImageUrl={c.signatureImageUrl}
          signatureInputRef={c.signatureInputRef}
          linkedinPdfInputRef={c.linkedinPdfInputRef}
          onParseCv={(filename) => void c.handleParseCv(filename)}
          onUploadSignature={(file) => void c.handleUploadSignature(file)}
          onDeleteSignature={() => void c.handleDeleteSignature()}
          onUploadLinkedinPdf={(file) => void c.handleUploadLinkedinPdf(file)}
          onSyncLinkedinUrl={() => void c.handleSyncLinkedinUrl()}
          onSaveLinkedinManual={(h, s, k) => void c.handleSaveLinkedinManual(h, s, k)}
        />

        <DataMaintenanceCard
          runs={c.runs}
          counts={c.counts}
          blacklist={c.blacklist}
          cleaningData={c.cleaningData}
          onDeleteRun={(runId, withCompanies) => void c.handleDeleteRun(runId, withCompanies)}
          onDeleteAllRuns={(withCompanies) => void c.handleDeleteAllRuns(withCompanies)}
          onPurgeCompaniesWithoutEmail={() => void c.handlePurgeCompaniesWithoutEmail()}
          onPurgeEmailLogs={(status) => void c.handlePurgeEmailLogs(status)}
          onAddBlacklist={(t, v, r) => void c.handleAddBlacklist(t, v, r)}
          onRemoveBlacklist={(id) => void c.handleRemoveBlacklist(id)}
        />
      </div>

      <div className="config-stack">
        <SmtpConfigCard
          smtpForm={c.smtpForm}
          setSmtpForm={c.setSmtpForm}
          envInfo={c.envInfo}
          savingSmtp={c.savingSmtp}
          verifyingSmtp={c.verifyingSmtp}
          verifyingImap={c.verifyingImap}
          onSaveSmtp={c.handleSaveSmtp}
          onVerifySmtp={() => void c.handleVerifySmtp()}
          onVerifyImap={() => void c.handleVerifyImap()}
        />

        <DeliverabilityCard
          dnsAudit={deliv.dnsAudit}
          warmup={deliv.warmup}
          auditing={deliv.auditingDns}
          onRunAudit={() => void deliv.runDnsAudit()}
        />

        <EnvKeysConfigCard
          keysForm={c.keysForm}
          setKeysForm={c.setKeysForm}
          localEnvForm={c.localEnvForm}
          setLocalEnvForm={c.setLocalEnvForm}
          envInfo={c.envInfo}
          credits={c.credits}
          dbStatus={c.dbStatus}
          savingKeys={c.savingKeys}
          migratingDb={c.migratingDb}
          onSaveKeys={c.handleSaveKeys}
          onClearSecret={(keyName) => void c.handleClearSecret(keyName)}
          onDbInit={() => void c.handleDbInit()}
        />

        <LlmConfigCard
          llmForm={c.llmForm}
          setLlmForm={c.setLlmForm}
          envInfo={c.envInfo}
          credits={c.credits}
          savingLlm={c.savingLlm}
          testingLlm={c.testingLlm}
          onSaveLlm={c.handleSaveLlm}
          onTestLlm={() => void c.handleTestLlm()}
          onClearSecret={(keyName) => void c.handleClearSecret(keyName)}
        />
      </div>
    </div>
  );
}
