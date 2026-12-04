"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { upsertMetaMarketingSettingsAction } from "@/app/(app)/configuracoes/integracoes/meta-marketing/actions";
import type { MetaMarketingIntegrationSettings } from "@/lib/meta-marketing/integration";

interface MetaMarketingSettingsFormProps {
  initialSettings: MetaMarketingIntegrationSettings;
}

// accessToken NUNCA é pré-preenchido com o valor real (mesmo contrato do
// MetaSettingsForm da Conversions API) — em branco ao salvar preserva o
// token já configurado.
export function MetaMarketingSettingsForm({ initialSettings }: MetaMarketingSettingsFormProps) {
  const router = useRouter();
  const [settings, setSettings] = useState(initialSettings);
  const [apiVersion, setApiVersion] = useState(initialSettings.apiVersion);
  const [accessToken, setAccessToken] = useState("");
  const [active, setActive] = useState(initialSettings.active);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    startTransition(async () => {
      const result = await upsertMetaMarketingSettingsAction({
        apiVersion: apiVersion.trim() || null,
        accessToken: accessToken.trim() || null,
        active,
      });

      if (result.success && result.data) {
        setSettings(result.data);
        setAccessToken("");
        setSuccess("Configuração salva.");
        router.refresh();
      } else {
        setError(result.message ?? "Falha ao salvar configuração.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2 className="mb-4 text-base font-semibold text-foreground">Meta Marketing API</h2>
      <p className="mb-4 text-sm text-foreground-secondary">
        Credenciais de um usuário de sistema (system user) com permissão{" "}
        <code className="rounded bg-surface-hover px-1 py-0.5 text-xs">ads_read</code>, só leitura — ver{" "}
        docs/META_SETUP.md para o passo a passo de geração do token.
      </p>

      {error && (
        <p role="alert" className="mb-4 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="mb-4 rounded-md bg-success-subtle px-3 py-2 text-sm text-success">
          {success}
        </p>
      )}

      <div className="mb-4">
        <Label htmlFor="meta-marketing-api-version">Versão da API</Label>
        <Input
          id="meta-marketing-api-version"
          value={apiVersion}
          onChange={(event) => setApiVersion(event.target.value)}
          placeholder="Ex.: v24.0"
        />
      </div>

      <div className="mb-4">
        <Label htmlFor="meta-marketing-access-token">Access Token (system user)</Label>
        <Input
          id="meta-marketing-access-token"
          type="password"
          autoComplete="off"
          value={accessToken}
          onChange={(event) => setAccessToken(event.target.value)}
          placeholder={
            settings.hasAccessToken
              ? "•••••••••••• já configurado — deixe em branco para manter"
              : "Cole o access token"
          }
        />
        <p className="mt-1 text-xs text-foreground-muted">
          {settings.hasAccessToken
            ? "Um token já está configurado e nunca é reexibido aqui. Preencha só se quiser trocá-lo."
            : "Nenhum token configurado ainda — a descoberta de contas e a sincronização ficam indisponíveis até haver um."}
        </p>
      </div>

      <div className="mb-4 flex items-center gap-2">
        <input
          id="meta-marketing-active"
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
        />
        <Label htmlFor="meta-marketing-active" className="mb-0">
          Integração ativa
        </Label>
      </div>

      <Button type="submit" disabled={isPending}>
        {isPending ? "Salvando..." : "Salvar configuração"}
      </Button>
    </form>
  );
}
