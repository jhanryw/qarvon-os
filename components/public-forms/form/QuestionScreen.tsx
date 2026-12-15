import type { Question } from "@/lib/public-forms/forms";
import type { AnswerValue } from "@/lib/public-forms/forms/answers";
import { StepShell } from "./StepShell";
import { fieldComponents } from "./fields/registry";

interface QuestionScreenProps {
  question: Question;
  value: AnswerValue | undefined;
  onBack: () => void;
  onAnswer: (value: AnswerValue) => void;
}

export function QuestionScreen({ question, value, onBack, onAnswer }: QuestionScreenProps) {
  const FieldComponent = fieldComponents[question.type];

  return (
    <StepShell onBack={onBack} question={question.question} helperText={question.helperText}>
      <FieldComponent question={question} value={value} onSubmit={onAnswer} />
      {question.optional && (
        <button type="button" onClick={() => onAnswer("")} className="mt-3 text-sm text-neutral-500 underline">
          Pular esta pergunta
        </button>
      )}
    </StepShell>
  );
}
