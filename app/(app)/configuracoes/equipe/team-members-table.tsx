"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { updateTeamMemberAction } from "@/app/(app)/configuracoes/equipe/actions";
import type { TeamMemberWithTaskCount } from "@/lib/team/queries";

interface TeamMembersTableProps {
  members: TeamMemberWithTaskCount[];
  canEdit: boolean;
  currentProfileId: string;
}

// Uma linha por vez entra em edição (mesmo padrão simples de outras
// telas de configuração deste projeto, ex.: ServiceCategorySettingsClient)
// — nunca uma matriz de permissões por módulo (instrução explícita:
// "não crie uma matriz excessivamente granular de permissões").
export function TeamMembersTable({ members, canEdit, currentProfileId }: TeamMembersTableProps) {
  const [rows, setRows] = useState(members);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftRole, setDraftRole] = useState<"ADMIN" | "SALES" | "PRODUCTION">("SALES");
  const [draftActive, setDraftActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function startEdit(member: TeamMemberWithTaskCount) {
    setError(null);
    setEditingId(member.id);
    setDraftName(member.name);
    setDraftRole(member.role);
    setDraftActive(member.active);
  }

  function cancelEdit() {
    setEditingId(null);
    setError(null);
  }

  function saveEdit(profileId: string) {
    setError(null);
    startTransition(async () => {
      const result = await updateTeamMemberAction({
        profileId,
        name: draftName.trim(),
        role: draftRole,
        active: draftActive,
      });
      if (result.success && result.data) {
        setRows((current) => current.map((m) => (m.id === profileId ? { ...m, ...result.data! } : m)));
        setEditingId(null);
      } else {
        setError(result.message ?? "Falha ao salvar.");
      }
    });
  }

  return (
    <Card>
      {error && (
        <p role="alert" className="mb-3 rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-foreground-muted">
              <th className="px-3 py-2">Nome</th>
              <th className="px-3 py-2">E-mail</th>
              <th className="px-3 py-2">Função</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Tarefas atribuídas</th>
              {canEdit && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((member) => {
              const isEditing = editingId === member.id;
              return (
                <tr key={member.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2">
                    {isEditing ? (
                      <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} />
                    ) : (
                      <span className="text-foreground">
                        {member.name}
                        {member.id === currentProfileId && (
                          <span className="ml-2 text-xs text-foreground-muted">(você)</span>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-foreground-secondary">{member.email}</td>
                  <td className="px-3 py-2">
                    {isEditing ? (
                      <Select value={draftRole} onChange={(e) => setDraftRole(e.target.value as "ADMIN" | "SALES" | "PRODUCTION")}>
                        <option value="ADMIN">Administrador</option>
                        <option value="SALES">Operacional</option>
                        <option value="PRODUCTION">Produção de conteúdo</option>
                      </Select>
                    ) : member.role === "ADMIN" ? (
                      "Administrador"
                    ) : (
                      "Operacional"
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {isEditing ? (
                      <label className="flex items-center gap-2 text-foreground-secondary">
                        <input type="checkbox" checked={draftActive} onChange={(e) => setDraftActive(e.target.checked)} />
                        Ativo
                      </label>
                    ) : member.active ? (
                      <span className="text-success">Ativo</span>
                    ) : (
                      <span className="text-foreground-muted">Inativo</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {member.assignedProductionTaskCount > 0 ? (
                      <Link
                        href={`/producao/todas?responsavel=${member.id}`}
                        className="text-accent hover:underline"
                      >
                        {member.assignedProductionTaskCount}
                      </Link>
                    ) : (
                      <span className="text-foreground-muted">0</span>
                    )}
                  </td>
                  {canEdit && (
                    <td className="px-3 py-2 text-right">
                      {isEditing ? (
                        <div className="flex justify-end gap-2">
                          <Button type="button" variant="ghost" onClick={cancelEdit} disabled={isPending}>
                            Cancelar
                          </Button>
                          <Button type="button" onClick={() => saveEdit(member.id)} disabled={isPending}>
                            {isPending ? "Salvando..." : "Salvar"}
                          </Button>
                        </div>
                      ) : (
                        <Button type="button" variant="secondary" onClick={() => startEdit(member)}>
                          Editar
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
