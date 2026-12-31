// Telefone canônico: só dígitos com DDI. Sem DDI assume Brasil. Celular BR sem o nono dígito (como o wa_id às vezes
// chega) é completado, para o mesmo número não virar dois contatos.
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const international = input.trim().startsWith("+");
  let d = input.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (!international && (d.length === 10 || d.length === 11)) d = `55${d}`;
  if (d.length === 12 && d.startsWith("55") && /[6-9]/.test(d[4])) d = `${d.slice(0, 4)}9${d.slice(4)}`;
  return /^\d{8,15}$/.test(d) ? d : null;
}
