import type { Question } from "@/lib/public-forms/forms";
import type { AnswerValue } from "@/lib/public-forms/forms/answers";

export interface FieldComponentProps {
  question: Question;
  value: AnswerValue | undefined;
  onSubmit: (value: AnswerValue) => void;
}
