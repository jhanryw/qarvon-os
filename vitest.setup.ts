import "@testing-library/jest-dom/vitest";

// Proteção: a suíte nunca pode rodar apontando para um Supabase real (dados fictícios em produção).
// Só aceita ausência de URL ou host local/de teste; qualquer outra coisa aborta antes do 1º teste.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (supabaseUrl) {
  const host = (() => { try { return new URL(supabaseUrl).hostname; } catch { return supabaseUrl; } })();
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$|\.(localhost|test)$/.test(host)) {
    throw new Error(`Testes abortados: NEXT_PUBLIC_SUPABASE_URL aponta para ${host}. Use um banco local/descartável (nunca produção).`);
  }
}
