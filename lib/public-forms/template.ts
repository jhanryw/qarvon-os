import type { FormConfig } from "@/lib/public-forms/forms";

// Esqueleto neutro de um formulário novo (sem copy comercial): o conteúdo é
// escrito pelo proprietário no editor.
export function blankForm(slug: string, name: string): FormConfig {
  return {
    id: slug, slug, niche: name, version: "draft",
    theme: { primaryColor: "#111827", primaryColorHover: "#374151", onPrimaryColor: "#ffffff" },
    cover: { headline: "Título do formulário", subtitle: "", bullets: [], qualificationFooter: "", buttonText: "COMEÇAR" },
    questions: [
      { id: "name", type: "text", question: "Qual é o seu nome?", minLength: 2, maxLength: 80 },
      { id: "whatsapp", type: "phone", question: "Qual é o seu WhatsApp?", defaultCountry: "BR" },
    ],
    disqualifiedScreen: { title: "Obrigado pelo interesse", body: "No momento não temos uma solução adequada ao seu perfil." },
    qualifiedScreen: { title: "Tudo certo!", body: "Escolha o melhor horário para conversarmos.", buttonText: "ESCOLHER MEU HORÁRIO" },
    scheduling: { mode: "none" },
  };
}
