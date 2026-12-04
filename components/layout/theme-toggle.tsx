"use client";

const STORAGE_KEY = "qarvon-theme";

// Sem useState: qual ícone mostrar é decidido só por CSS, a partir do
// atributo `data-theme` da <html> (já setado pelo script inline de
// app/layout.tsx antes do paint). Isso evita ler `document`/localStorage
// durante a renderização do componente, que produziria um resultado
// diferente no servidor (sem acesso a nenhum dos dois) e no cliente —
// um mismatch de hidratação. Os dois ícones sempre existem no HTML; só a
// visibilidade muda.
function toggleTheme() {
  const html = document.documentElement;
  const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
  html.setAttribute("data-theme", next);
  localStorage.setItem(STORAGE_KEY, next);
}

export function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Alternar tema claro/escuro"
      title="Alternar tema"
      className="flex h-7 w-7 items-center justify-center rounded-md text-foreground-secondary hover:bg-surface-hover"
    >
      <svg
        viewBox="0 0 16 16"
        width="14"
        height="14"
        fill="currentColor"
        aria-hidden="true"
        className="theme-icon theme-icon-sun"
      >
        <path d="M8 1a1 1 0 0 1 1 1v1a1 1 0 1 1-2 0V2a1 1 0 0 1 1-1Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0 1a1 1 0 0 1 1 1v1a1 1 0 1 1-2 0v-1a1 1 0 0 1 1-1Zm7-5a1 1 0 0 1-1 1h-1a1 1 0 1 1 0-2h1a1 1 0 0 1 1 1ZM4 8a1 1 0 0 1-1 1H2a1 1 0 1 1 0-2h1a1 1 0 0 1 1 1Zm9.07-4.95a1 1 0 0 1 0 1.41l-.71.71a1 1 0 1 1-1.41-1.41l.71-.71a1 1 0 0 1 1.41 0ZM4.95 11.14a1 1 0 0 1 0 1.41l-.7.71a1 1 0 1 1-1.42-1.41l.71-.71a1 1 0 0 1 1.41 0Zm8.12 1.41a1 1 0 0 1-1.41 0l-.71-.7a1 1 0 1 1 1.41-1.42l.71.71a1 1 0 0 1 0 1.41ZM4.25 4.25a1 1 0 0 1-1.41 0l-.71-.71a1 1 0 1 1 1.41-1.41l.71.7a1 1 0 0 1 0 1.42Z" />
      </svg>
      <svg
        viewBox="0 0 16 16"
        width="14"
        height="14"
        fill="currentColor"
        aria-hidden="true"
        className="theme-icon theme-icon-moon"
      >
        <path d="M6.5 1.5a6.5 6.5 0 1 0 8 8 6.5 6.5 0 0 1-8-8Z" />
      </svg>
    </button>
  );
}
