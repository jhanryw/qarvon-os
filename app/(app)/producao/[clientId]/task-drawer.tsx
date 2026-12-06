"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  loadProductionTaskAction,
  addProductionTaskCommentAction,
  archiveProductionTaskAction,
  unarchiveProductionTaskAction,
  deleteProductionTaskAction,
  deleteProductionTaskCommentAction,
  type ProductionTaskFormActionState,
} from "@/lib/production/actions";
import { TaskEditForm } from "@/app/(app)/producao/[clientId]/task-edit-form";
import type { ProductionTask, ProductionTaskCommentWithAuthor } from "@/lib/production/queries";
import type { ProfileOption } from "@/lib/profiles/queries";

interface TaskDrawerProps {
  taskId: string | null;
  profiles: ProfileOption[];
  onClose: () => void;
  onCommentAdded: () => void;
  onArchiveChanged?: () => void;
}

const initialCommentState: ProductionTaskFormActionState = { status: "idle" };

function formatDate(value: string | null): string | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00`).toLocaleDateString("pt-BR");
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("pt-BR");
}

export function TaskDrawer({ taskId, profiles, onClose, onCommentAdded, onArchiveChanged }: TaskDrawerProps) {
  const [task, setTask] = useState<ProductionTask | null>(null);
  const [comments, setComments] = useState<ProductionTaskCommentWithAuthor[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isArchivePending, setIsArchivePending] = useState(false);
  const [isDeletingTask, setIsDeletingTask] = useState(false);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [isDeletingComment, setIsDeletingComment] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [, startLoadTransition] = useTransition();

  const boundCommentAction = addProductionTaskCommentAction.bind(null, taskId ?? "");
  const [commentState, commentFormAction, isCommentPending] = useActionState(
    boundCommentAction,
    initialCommentState,
  );
  const commentFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!taskId) return;
    let cancelled = false;

    startLoadTransition(async () => {
      const result = await loadProductionTaskAction(taskId);
      if (cancelled) return;

      setTask(null);
      setLoadError(null);
      setIsEditing(false);
      if (result.status === "success" && result.task) {
        setTask(result.task);
        setComments(result.comments ?? []);
      } else {
        setLoadError(result.message ?? "Não foi possível carregar a tarefa.");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [taskId]);

  function reload() {
    if (!taskId) return;
    loadProductionTaskAction(taskId).then((result) => {
      if (result.status === "success") {
        setTask(result.task ?? null);
        setComments(result.comments ?? []);
      }
    });
  }

  async function handleArchiveToggle() {
    if (!task) return;
    setIsArchivePending(true);
    const action = task.archived_at ? unarchiveProductionTaskAction : archiveProductionTaskAction;
    const result = await action(task.id, task.client_id);
    setIsArchivePending(false);
    if (result.success) {
      reload();
      onArchiveChanged?.();
    }
  }

  async function handleDeleteTask() {
    if (!task) return;
    setIsDeletingTask(true);
    setActionError(null);
    const result = await deleteProductionTaskAction(task.id, task.client_id);
    setIsDeletingTask(false);
    setConfirmDeleteTask(false);
    if (result.success) {
      onArchiveChanged?.();
      onClose();
    } else {
      setActionError(result.message ?? "Não foi possível excluir a tarefa.");
    }
  }

  async function handleDeleteComment(commentId: string) {
    setIsDeletingComment(true);
    setActionError(null);
    const result = await deleteProductionTaskCommentAction(commentId);
    setIsDeletingComment(false);
    setDeletingCommentId(null);
    if (result.success) {
      reload();
    } else {
      setActionError(result.message ?? "Não foi possível excluir o comentário.");
    }
  }

  useEffect(() => {
    if (commentState.status === "success" && taskId) {
      commentFormRef.current?.reset();
      onCommentAdded();
      loadProductionTaskAction(taskId).then((result) => {
        if (result.status === "success") setComments(result.comments ?? []);
      });
    }
  }, [commentState, taskId, onCommentAdded]);

  return (
    <Sheet open={taskId !== null} onClose={onClose} title={task?.title ?? "Tarefa"}>
      {loadError && (
        <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
          {loadError}
        </p>
      )}

      {!task && !loadError && (
        <p className="text-sm text-foreground-muted">Carregando...</p>
      )}

      {task && isEditing && (
        <TaskEditForm
          task={task}
          profiles={profiles}
          onSuccess={() => {
            setIsEditing(false);
            reload();
          }}
          onCancel={() => setIsEditing(false)}
        />
      )}

      {task && !isEditing && (
        <div className="space-y-4">
          {task.archived_at && (
            <p className="rounded-md bg-foreground-muted/10 px-3 py-2 text-xs text-foreground-muted">
              Tarefa arquivada em {formatDateTime(task.archived_at)}.
            </p>
          )}

          {actionError && (
            <p role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
              {actionError}
            </p>
          )}

          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsEditing(true)}>
              Editar
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={handleArchiveToggle}
              disabled={isArchivePending}
            >
              {task.archived_at
                ? isArchivePending
                  ? "Restaurando..."
                  : "Restaurar"
                : isArchivePending
                  ? "Arquivando..."
                  : "Arquivar"}
            </Button>
            <Button type="button" variant="danger" onClick={() => setConfirmDeleteTask(true)}>
              Excluir
            </Button>
          </div>

          {task.description && (
            <p className="text-sm text-foreground-secondary">{task.description}</p>
          )}

          {task.script && (
            <div>
              <p className="text-xs font-medium text-foreground-muted">Roteiro</p>
              <p className="whitespace-pre-wrap text-sm text-foreground-secondary">{task.script}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-xs text-foreground-muted">
            {task.content_type && <p>Tipo: {task.content_type}</p>}
            {formatDate(task.capture_date) && <p>Captação: {formatDate(task.capture_date)}</p>}
            {formatDate(task.production_deadline) && <p>Prazo: {formatDate(task.production_deadline)}</p>}
            {formatDate(task.publish_date) && <p>Publicação: {formatDate(task.publish_date)}</p>}
          </div>

          {task.drive_links.length > 0 && (
            <div>
              <p className="text-xs font-medium text-foreground-muted">Links do Drive</p>
              <ul className="space-y-1">
                {task.drive_links.map((link) => (
                  <li key={link}>
                    <a href={link} target="_blank" rel="noreferrer" className="text-sm text-accent">
                      {link}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="border-t border-border pt-4">
            <p className="mb-2 text-xs font-medium text-foreground-muted">Comentários</p>
            {comments.length === 0 ? (
              <p className="text-xs text-foreground-muted">Nenhum comentário ainda.</p>
            ) : (
              <ul className="space-y-3">
                {comments.map((comment) => (
                  <li key={comment.id} className="text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-foreground-secondary">{comment.body}</p>
                      <button
                        type="button"
                        className="shrink-0 text-[11px] text-danger hover:underline"
                        onClick={() => setDeletingCommentId(comment.id)}
                      >
                        Excluir
                      </button>
                    </div>
                    <p className="text-[11px] text-foreground-muted">
                      {comment.authorName ?? "—"} · {formatDateTime(comment.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <form ref={commentFormRef} action={commentFormAction} className="mt-3 space-y-2">
              {commentState.status === "error" && commentState.message && (
                <p role="alert" className="text-xs text-danger">
                  {commentState.message}
                </p>
              )}
              <Textarea name="body" rows={2} placeholder="Adicionar comentário..." required />
              <Button type="submit" variant="secondary" disabled={isCommentPending}>
                {isCommentPending ? "Enviando..." : "Comentar"}
              </Button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteTask}
        title="Excluir tarefa"
        description="Tem certeza que deseja excluir esta tarefa? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        pending={isDeletingTask}
        onConfirm={handleDeleteTask}
        onClose={() => setConfirmDeleteTask(false)}
      />

      <ConfirmDialog
        open={deletingCommentId !== null}
        title="Excluir comentário"
        description="Tem certeza que deseja excluir este comentário?"
        confirmLabel="Excluir"
        pending={isDeletingComment}
        onConfirm={() => deletingCommentId && handleDeleteComment(deletingCommentId)}
        onClose={() => setDeletingCommentId(null)}
      />
    </Sheet>
  );
}
