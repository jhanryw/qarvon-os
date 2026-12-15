import type { FormConfig } from "./types";

import { trafegoForm } from "./sofa";
import { trafegoPorcelanatoForm } from "./porcelanato";
import { trafegoGeralForm } from "./geral";

const forms: Record<string, FormConfig> = {
  [trafegoForm.slug]: trafegoForm,
  [trafegoPorcelanatoForm.slug]: trafegoPorcelanatoForm,
  [trafegoGeralForm.slug]: trafegoGeralForm,
};

export function getFormBySlug(slug: string): FormConfig | undefined {
  return forms[slug];
}

export type {
  FormConfig,
  Question,
  TextQuestion,
  InstagramQuestion,
  PhoneQuestion,
  ChoiceQuestion,
  ChoiceOption,
  FormTheme,
} from "./types";

export type {
  Answers,
  AnswerValue,
  InstagramAnswer,
  PhoneAnswer,
} from "./answers";
// Fonte da importação inicial para o Supabase (B2). Em execução, o motor lê
// apenas as versões publicadas do banco.
export function listStaticForms(): FormConfig[] {
  return Object.values(forms);
}
