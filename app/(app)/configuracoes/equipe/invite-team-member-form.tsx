"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { inviteTeamMemberAction } from "@/app/(app)/configuracoes/equipe/actions";

// O link de convite (Supabase Auth, uso único) nunca é enviado por
// e-mail automaticamente — depende de SMTP configurado na instância
// self-hosted, que não presumimos disponível (CLAUDE.md §13). O ADMIN
// copia e envia manualmente por WhatsApp/e-mail. Nunca é logado.
export function InviteTeamMemberForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "SALES" | "PRODUCTION">("SALES");
  const [error, setError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInviteLink(null);

    startTransition(async () => {
      const result = await inviteTeamMemberAction({ name: name.trim(), email: email.trim(), role });
      if (result.success && result.data) {
        setInviteLink(result.data.inviteLink);
        setName("");
        setEmail("");
        setRole("SALES");
        router.refresh();
      } else {
        setError(result.message ?? "Falha ao convidar usuário.");
      }
    });
  }

  return (
    <Card className="mb-6">
      <form onSubmit={handleSubmit}>
        <h2 className="mb-1 text-base font-semibold text-foreground">Convidar usuário</h2>
        <p className="mb-4 text-sm text-foreground-secondary">
          Gera um link de acesso de uso único — copie e envie manualmente para a pessoa.
        </p>

        {error && (
          <p role="alert" className="mb-4 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        {inviteLink && (
          <div role="status" className="mb-4 rounded-md bg-success-subtle px-3 py-2 text-sm text-success">
            <p className="mb-2">Convite criado. Envie este link para a pessoa (funciona uma única vez):</p>
            <Input readOnly value={inviteLink} onFocus={(e) => e.target.select()} />
          </div>
        )}

        <div className="mb-4 grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="invite-name">Nome</Label>
            <Input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="invite-email">E-mail</Label>
            <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="invite-role">Função</Label>
            <Select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as "ADMIN" | "SALES" | "PRODUCTION")}>
              <option value="ADMIN">Administrador</option>
              <option value="SALES">Operacional</option>
              <option value="PRODUCTION">Produção de conteúdo</option>
            </Select>
          </div>
        </div>

        <Button type="submit" disabled={isPending}>
          {isPending ? "Convidando..." : "Convidar"}
        </Button>
      </form>
    </Card>
  );
}
