import type { FormConfig } from "@/lib/public-forms/forms";

interface CoverScreenProps {
  cover: FormConfig["cover"];
  onStart: () => void;
  privacy?: { noticeVersion: string; noticeText: string; promotionalOption: boolean };
  promotional?: boolean;
  onPromotionalChange?: (value: boolean) => void;
}

export function CoverScreen({ cover, onStart, privacy, promotional = false, onPromotionalChange }: CoverScreenProps) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-5 px-6 py-10 sm:px-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl leading-snug font-extrabold text-neutral-900 sm:text-3xl">
          {cover.headline}
        </h1>

        {cover.subtitle && (
          <p className="text-base text-neutral-600 sm:text-lg">
            {cover.subtitle}
          </p>
        )}
      </div>

      <ul className="flex flex-col gap-2">
        {cover.bullets.map((bullet) => (
          <li key={bullet} className="text-base text-neutral-800 sm:text-lg">
            {bullet}
          </li>
        ))}
      </ul>

      {cover.subtitle && (
  <p className="text-base text-neutral-600 sm:text-lg">
    {cover.subtitle}
  </p>
)}

      {privacy && (
        <div className="flex flex-col gap-2 text-xs text-neutral-500">
          <p>{privacy.noticeText}</p>
          {privacy.promotionalOption && (
            <label className="flex items-start gap-2 text-neutral-700">
              <input type="checkbox" checked={promotional} onChange={(e) => onPromotionalChange?.(e.target.checked)} className="mt-0.5" />
              <span>Aceito receber também comunicações promocionais adicionais (opcional).</span>
            </label>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onStart}
        className="w-full rounded-full bg-[var(--form-primary)] px-8 py-4 text-base font-bold tracking-wide text-[var(--form-on-primary)] transition-colors hover:bg-[var(--form-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-primary)] focus-visible:ring-offset-2 sm:w-auto sm:self-start"
      >
        {cover.buttonText}
      </button>
    </div>
  );
}