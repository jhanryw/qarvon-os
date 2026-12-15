"use client";

import { useState } from "react";
import type { FormConfig } from "@/lib/public-forms/forms";
import type { AnswerValue } from "@/lib/public-forms/forms/answers";
import { createInitialContext, transition } from "@/lib/public-forms/machine/formMachine";
import { CoverScreen } from "@/components/public-forms/form/CoverScreen";
import { QuestionScreen } from "@/components/public-forms/form/QuestionScreen";
import { QualifiedScreen } from "@/components/public-forms/form/QualifiedScreen";
import { DisqualifiedScreen } from "@/components/public-forms/form/DisqualifiedScreen";
import { toThemeVars } from "@/components/public-forms/form/theme";

// Modo de teste isolado: usa a MESMA máquina e as MESMAS telas do formulário
// público, sem storage, sem rede, sem Pixel e sem redirecionamento real.
export function PreviewRunner({ form }: { form: FormConfig }) {
  const [ctx, setCtx] = useState(() => createInitialContext());
  const [note, setNote] = useState<string | null>(null);
  const q = form.questions[ctx.questionIndex];
  const scheduling = form.scheduling?.mode ?? "external";
  return (
    <div style={toThemeVars(form.theme)} className="min-h-screen bg-white">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-amber-100 px-3 py-1 text-xs text-amber-900">
        <span>PREVIEW — nada é gravado, nenhum lead é criado, nenhuma integração é acionada.</span>
        <button className="underline" onClick={() => { setCtx(createInitialContext()); setNote(null); }}>Reiniciar</button>
      </div>
      {ctx.state === "cover" && <CoverScreen cover={form.cover} privacy={form.privacy} onStart={() => setCtx(transition(ctx, { type: "START" }, form.questions))} />}
      {ctx.state === "question" && q && (
        <QuestionScreen key={ctx.questionIndex} question={q} value={ctx.answers[q.id]} onBack={() => setCtx(transition(ctx, { type: "BACK" }, form.questions))}
          onAnswer={(value: AnswerValue) => setCtx(transition(ctx, { type: "ANSWER", questionId: q.id, value }, form.questions))} />
      )}
      {ctx.state === "disqualified" && <DisqualifiedScreen screen={form.disqualifiedScreen} />}
      {(ctx.state === "qualified" || ctx.state === "finished") && (
        <>
          <QualifiedScreen screen={form.qualifiedScreen} status="idle" hideSchedule={scheduling === "none"}
            onScheduleClick={() => setNote(`Simulação: o visitante seria redirecionado para ${scheduling === "native" ? "a agenda nativa do OS (link do próprio lead)" : (form.scheduling?.url ?? "o agendamento padrão")}. Nenhuma requisição foi feita.`)} />
          {note && <p className="mx-auto max-w-xl px-6 text-sm text-amber-700">{note}</p>}
        </>
      )}
      {ctx.state === "disqualified" && <p className="mx-auto max-w-xl px-6 text-xs text-neutral-500">Motivo registrado: {ctx.disqualificationReason}</p>}
    </div>
  );
}
