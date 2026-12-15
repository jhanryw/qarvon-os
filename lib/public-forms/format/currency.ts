const brlFormatter = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Converte centavos (inteiro) para exibição "R$ 547,00". */
export function centsToBRLDisplay(cents: number): string {
  return brlFormatter.format(cents / 100);
}

/** Extrai só os dígitos digitados, tratando-os como centavos. */
export function digitsToCents(rawInput: string): number {
  const digitsOnly = rawInput.replace(/\D/g, "");
  return digitsOnly ? Number.parseInt(digitsOnly, 10) : 0;
}
