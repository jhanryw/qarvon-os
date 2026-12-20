// Slug público de formulário: sugestão a partir do nome, normalização e URL canônica.
// Função pura, usada pela UI (sugestão/prévia) e pelo servidor (validação).
export const FORM_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,60}$/;
// Segmentos que colidem com rotas do domínio público.
export const RESERVED_SLUGS = new Set(["f", "api", "agendar", "c", "admin", "login", "forms", "health", "_next", "static"]);

export function slugifyForm(input: string): string {
  return input
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 61)
    .replace(/-+$/g, "");
}

export function validateFormSlug(slug: string): string | null {
  if (!slug) return "Informe o slug (ex.: cirurgia-refrativa).";
  if (!FORM_SLUG_RE.test(slug)) return "Slug inválido: use só minúsculas, números e hífen.";
  if (RESERVED_SLUGS.has(slug)) return `"${slug}" é reservado; escolha outro slug.`;
  return null;
}

export function formPublicUrl(host: string, slug: string): string {
  return `https://${host}/f/${slug}`;
}
