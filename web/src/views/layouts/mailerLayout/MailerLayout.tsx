import { useEffect } from 'react';
import { useBatchAiReview, useDeliverability, useMailer, usePersonas } from '../../../hooks';
import {
  BatchAiReviewModal,
  CampaignControlCard,
  DryRunModal,
  MailerQueueCard,
  TemplateEditorCard,
} from '../../components';
import './MailerLayout.scss';

export function MailerLayout() {
  const m = useMailer();
  const deliv = useDeliverability();
  const personas = usePersonas();
  const aiReview = useBatchAiReview();

  useEffect(() => {
    if (m.lastBatchAiSirens.length > 0) {
      void aiReview.openReviewForSirens(m.lastBatchAiSirens);
      m.clearBatchAiSirens();
    }
  }, [m.lastBatchAiSirens, m.clearBatchAiSirens, aiReview.openReviewForSirens]);

  const handleCheckSpam = () => {
    if (!m.tplDraft) return;
    const atts =
      m.tplDraft.attachments.length > 0
        ? m.tplDraft.attachments
        : [...m.checkedGlobalAttachments];
    void deliv.runSpamCheck({
      subject: m.tplDraft.subject,
      message: m.tplDraft.message,
      signature: m.tplDraft.signature,
      attachments: atts,
    });
  };

  const handleReviewQueueAi = async () => {
    const sirens = await m.resolveTargetSirens();
    if (sirens.length > 0) {
      void aiReview.openReviewForSirens(sirens.slice(0, 40));
    }
  };

  return (
    <div className="mailer-grid">
      <TemplateEditorCard
        templates={m.templates}
        activeTemplateId={m.activeTemplateId}
        tplDraft={m.tplDraft}
        setTplDraft={m.setTplDraft}
        savingTpl={m.savingTpl}
        categories={m.categories}
        attachments={m.attachments}
        checkedGlobalAttachments={m.checkedGlobalAttachments}
        previewCompany={m.previewCompany}
        profile={m.profile}
        showVarGuide={m.showVarGuide}
        setShowVarGuide={m.setShowVarGuide}
        focusedField={m.focusedField}
        setFocusedField={m.setFocusedField}
        fieldRefs={m.fieldRefs}
        onCreateTemplate={m.handleCreateTemplate}
        onSaveTemplate={m.handleSaveTemplate}
        onSelectTemplate={m.handleSelectTemplate}
        onDeleteTemplate={m.handleDeleteTemplate}
        onToggleSector={m.toggleSectorOnTemplate}
        onToggleAttachment={m.toggleAttachmentOnTemplate}
        onToggleGlobalAttachment={m.toggleGlobalAttachment}
        onInsertVariable={m.insertVariable}
        spamReport={deliv.spamReport}
        checkingSpam={deliv.checkingSpam}
        onCheckSpam={handleCheckSpam}
      />

      <div className="mailer-right-col">
        <CampaignControlCard
          smtp={m.smtp}
          profile={m.profile}
          dailyQuota={m.dailyQuota}
          activeTemplateName={m.tplDraft?.name}
          selectedCount={m.selectedSirens.size}
          queueTotal={m.pagination.total}
          campaignLimit={m.campaignLimit}
          setCampaignLimit={m.setCampaignLimit}
          delayMinSec={m.delayMinSec}
          setDelayMinSec={m.setDelayMinSec}
          delayMaxSec={m.delayMaxSec}
          setDelayMaxSec={m.setDelayMaxSec}
          autoMatchSector={m.autoMatchSector}
          setAutoMatchSector={m.setAutoMatchSector}
          verifyMx={m.verifyMx}
          setVerifyMx={m.setVerifyMx}
          respectDailyLimit={m.respectDailyLimit}
          setRespectDailyLimit={m.setRespectDailyLimit}
          attachCoverLetter={m.attachCoverLetter}
          setAttachCoverLetter={m.setAttachCoverLetter}
          autoGenerateCoverLetter={m.autoGenerateCoverLetter}
          setAutoGenerateCoverLetter={m.setAutoGenerateCoverLetter}
          businessHoursOnly={m.businessHoursOnly}
          setBusinessHoursOnly={m.setBusinessHoursOnly}
          scheduledAt={m.scheduledAt}
          setScheduledAt={m.setScheduledAt}
          forceResend={m.forceResend}
          setForceResend={m.setForceResend}
          isCampaignRunning={m.isCampaignRunning}
          isCancelling={m.isCancelling}
          progress={m.progress}
          logs={m.logs}
          preview={m.preview}
          previewCompany={m.previewCompany}
          previewCoverLetterPdfUrl={
            m.previewCompany ? m.getPreviewCoverLetterPdfUrl(m.previewCompany.siren) : ''
          }
          generatingPreviewLetter={m.generatingPreviewLetter}
          onGeneratePreviewLetter={() => void m.handleGeneratePreviewCoverLetter()}
          onReviewPreviewLetter={(siren) => void aiReview.openReviewForSirens([siren])}
          onPrepareQueueAi={() => void m.handlePrepareQueueAi()}
          onReviewQueueAi={() => void handleReviewQueueAi()}
          personas={personas.personas}
          activePersonaId={personas.activePersonaId}
          onSwitchPersona={(id) => void personas.activatePersona(id)}
          checkedGlobalAttachments={m.checkedGlobalAttachments}
          onCancelCampaign={m.handleCancelCampaign}
          onVerifyQueueMx={m.handleVerifyQueueMx}
          onLaunchCampaign={m.handleLaunchCampaign}
        />

        <MailerQueueCard
          queueSearch={m.queueSearch}
          onlyNotSent={m.onlyNotSent}
          onlyPriorityA={m.onlyPriorityA}
          onlyValidMx={m.onlyValidMx}
          queueItems={m.queueItems}
          pagination={m.pagination}
          loadingQueue={m.loadingQueue}
          selectedSirens={m.selectedSirens}
          previewSiren={m.previewSiren}
          onSetQueueSearch={m.handleSetQueueSearch}
          onToggleQueueFilter={m.toggleQueueFilter}
          onToggleSelect={m.toggleSelect}
          onSelectMany={m.selectMany}
          onClearSelection={m.clearSelection}
          onSelectAllQueue={m.handleSelectAllQueue}
          onSelectPreview={m.handleSelectPreview}
          onPageChange={m.setPage}
          onPageSizeChange={m.handlePageSizeChange}
        />
      </div>

      <DryRunModal
        previews={m.lastDryRunPreviews}
        profile={m.profile}
        onClose={m.clearDryRunPreviews}
        onLaunchRealSend={() => void m.handleLaunchCampaign(false)}
      />

      <BatchAiReviewModal
        open={aiReview.open}
        loading={aiReview.loading}
        saving={aiReview.saving}
        items={aiReview.items}
        onClose={aiReview.closeReview}
        onSaveItem={aiReview.saveReviewItem}
        getPdfUrl={aiReview.getPdfUrl}
      />
    </div>
  );
}
