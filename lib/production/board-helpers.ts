import type {
  ProductionBoard,
  ProductionBoardCard,
  ProductionBoardColumn,
} from "@/lib/production/queries";

// Mesmo racional de lib/pipeline/board-helpers.ts: funções puras,
// testáveis sem montar nenhum componente React, usadas para atualização
// otimista + rollback no drag and drop do Kanban de produção.

export function findCardInBoard(
  board: ProductionBoard,
  taskId: string,
): { card: ProductionBoardCard; column: ProductionBoardColumn } | null {
  for (const column of board.columns) {
    const card = column.cards.find((candidate) => candidate.id === taskId);
    if (card) return { card, column };
  }
  return null;
}

export function applyOptimisticMove(
  board: ProductionBoard,
  taskId: string,
  targetStageId: string,
): ProductionBoard {
  const found = findCardInBoard(board, taskId);
  if (!found || found.card.stageId === targetStageId) return board;

  const updatedCard: ProductionBoardCard = { ...found.card, stageId: targetStageId };

  const columns = board.columns.map((column) => {
    if (column.stage.id === found.column.stage.id) {
      const cards = column.cards.filter((card) => card.id !== taskId);
      return { ...column, cards, taskCount: cards.length };
    }
    if (column.stage.id === targetStageId) {
      const cards = [updatedCard, ...column.cards];
      return { ...column, cards, taskCount: cards.length };
    }
    return column;
  });

  return { ...board, columns };
}
