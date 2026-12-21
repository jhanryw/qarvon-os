"use client";

import { useEffect, useRef, useState } from "react";
import type { FormConfig } from "@/lib/public-forms/forms";
import type { AnswerValue } from "@/lib/public-forms/forms/answers";
import { useFormMachine } from "@/lib/public-forms/hooks/useFormMachine";
import { useWebhookSync } from "@/lib/public-forms/hooks/useWebhookSync";
import { useMetaPixelSync } from "@/lib/public-forms/hooks/useMetaPixelSync";
import { useScheduleRedirect } from "@/lib/public-forms/hooks/useScheduleRedirect";
import { CoverScreen } from "./CoverScreen";
import { QuestionScreen } from "./QuestionScreen";
import { QualifiedScreen } from "./QualifiedScreen";
import { QualificationPendingScreen } from "./QualificationPendingScreen";
import { DisqualifiedScreen } from "./DisqualifiedScreen";
import { SchedulingRedirectScreen } from "./SchedulingRedirectScreen";
import { hasExternalScheduleTarget } from "@/lib/public-forms/hooks/useScheduleRedirect";
import { toThemeVars } from "./theme";

/**
 * Orquestrador puro: renderiza a tela correspondente ao estado atual da
 * máquina de estados. Navegação, validação, qualificação, persistência,
 * sincronização com o webhook, com o Meta Pixel e o redirecionamento para o
 * Cal.com vivem em @/lib e @/hooks — este componente só repassa os pontos de
 * clique/resposta para cada um.
 */
export function FormRunner({ form }: { form: FormConfig }) {
  const machine = useFormMachine(form);
  const { context, start, back, confirm } = machine;

  const consentKey = `qarvon_form_consent:${form.slug}`;
  const [promotional, setPromotional] = useState<boolean>(() => typeof window !== "undefined" && window.localStorage.getItem(consentKey) === "1");
  function changePromotional(value: boolean) {
    setPromotional(value);
    try { window.localStorage.setItem(consentKey, value ? "1" : "0"); } catch { /* storage indisponível */ }
  }

  const { handleAnswer, qualificationSync, retryQualification, sendCalendarRedirect } = useWebhookSync({
    form,
    context,
    sessionId: machine.sessionId,
    startedAt: machine.startedAt,
    tracking: machine.tracking,
    pendingEvents: machine.pendingEvents,
    answer: machine.answer,
    confirm,
    enqueueEvent: machine.enqueueEvent,
    dequeueEvent: machine.dequeueEvent,
    markEventAttempt: machine.markEventAttempt,
    consent: form.privacy ? { notice_version: form.privacy.noticeVersion, promotional: form.privacy.promotionalOption && promotional } : undefined,
  });

  const { handleStart, trackFormStep, trackScheduleIntent } = useMetaPixelSync({
    form,
    context,
    isHydrated: machine.isHydrated,
    sessionId: machine.sessionId,
    trackingEvents: machine.trackingEvents,
    markViewFormFired: machine.markViewFormFired,
    markStartFormFired: machine.markStartFormFired,
    markEndFormFired: machine.markEndFormFired,
    markScheduleIntentFired: machine.markScheduleIntentFired,
    markFormStepFired: machine.markFormStepFired,
  });

  const { status: scheduleStatus, handleClick: handleScheduleClick } = useScheduleRedirect({
    form,
    sessionId: machine.sessionId,
    tracking: machine.tracking,
    trackScheduleIntent,
    sendCalendarRedirect,
  });

  // Agendamento nativo: concluído o formulário (respostas já persistidas e confirmadas), segue direto para os
  // horários — sem tela intermediária e sem outro clique. Roda uma vez por montagem; falha mostra "tentar de novo".
  const isNativeScheduling = form.scheduling?.mode === "native";
  const autoScheduleRef = useRef(false);
  useEffect(() => {
    if (isNativeScheduling && context.state === "finished" && machine.sessionId && !autoScheduleRef.current) {
      autoScheduleRef.current = true;
      void handleScheduleClick();
    }
  }, [isNativeScheduling, context.state, machine.sessionId, handleScheduleClick]);

  const themeVars = toThemeVars(form.theme);
  const currentQuestion = form.questions[context.questionIndex];

  function handleCoverStart() {
    handleStart();
    start();
  }

  function handleQuestionAnswer(value: AnswerValue) {
    if (!currentQuestion) return;
    trackFormStep(currentQuestion.id, context.questionIndex);
    handleAnswer(currentQuestion.id, value);
  }

  if (!machine.isHydrated) {
    return <div style={themeVars} className="min-h-screen bg-white" />;
  }

  return (
    <div style={themeVars} className="min-h-screen bg-white">
      {context.state === "cover" && <CoverScreen cover={form.cover} onStart={handleCoverStart} privacy={form.privacy} promotional={promotional} onPromotionalChange={changePromotional} />}

      {context.state === "question" && currentQuestion && (
        <QuestionScreen
          key={`question-${context.questionIndex}`}
          question={currentQuestion}
          value={context.answers[currentQuestion.id]}
          onBack={back}
          onAnswer={handleQuestionAnswer}
        />
      )}

      {context.state === "qualified" && (
        <QualificationPendingScreen
          status={qualificationSync === "error" ? "error" : "pending"}
          onRetry={qualificationSync === "error" ? retryQualification : undefined}
        />
      )}

      {context.state === "disqualified" && (
        <DisqualifiedScreen screen={form.disqualifiedScreen} />
      )}

      {context.state === "finished" && isNativeScheduling && (
        <SchedulingRedirectScreen
          status={scheduleStatus}
          onRetry={() => void handleScheduleClick()}
          fallbackHref={form.scheduling?.bookingType ? `/agendar/${form.scheduling.bookingType}` : undefined}
        />
      )}

      {context.state === "finished" && !isNativeScheduling && (
        <QualifiedScreen
          screen={form.qualifiedScreen}
          status={scheduleStatus}
          onScheduleClick={() => void handleScheduleClick()}
          hideSchedule={form.scheduling?.mode === "none" || !hasExternalScheduleTarget(form)}
        />
      )}
    </div>
  );
}
