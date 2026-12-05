import { describe, expect, it } from "vitest";
import { applyOptimisticMove, findCardInBoard } from "@/lib/production/board-helpers";
import type { ProductionBoard, ProductionBoardCard } from "@/lib/production/queries";

function makeCard(overrides: Partial<ProductionBoardCard> = {}): ProductionBoardCard {
  return {
    id: "task-1",
    title: "Reels de lançamento",
    contentType: "Reels",
    priority: "MEDIUM",
    productionDeadline: null,
    captureDate: null,
    publishDate: null,
    responsibleName: null,
    recurrenceType: "NONE",
    stageId: "stage-planning",
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeBoard(): ProductionBoard {
  return {
    clientId: "client-1",
    columns: [
      {
        stage: {
          id: "stage-planning",
          organization_id: "org-1",
          name: "Planejamento",
          position: 1,
          active: true,
          created_at: "",
          updated_at: "",
        },
        taskCount: 1,
        cards: [makeCard()],
      },
      {
        stage: {
          id: "stage-scripting",
          organization_id: "org-1",
          name: "Roteirização",
          position: 2,
          active: true,
          created_at: "",
          updated_at: "",
        },
        taskCount: 0,
        cards: [],
      },
    ],
  };
}

describe("findCardInBoard", () => {
  it("finds the card and its column", () => {
    const board = makeBoard();
    const found = findCardInBoard(board, "task-1");
    expect(found?.card.id).toBe("task-1");
    expect(found?.column.stage.id).toBe("stage-planning");
  });

  it("returns null for an unknown task id", () => {
    const board = makeBoard();
    expect(findCardInBoard(board, "unknown")).toBeNull();
  });
});

describe("applyOptimisticMove", () => {
  it("moves the card to the target column and updates counts", () => {
    const board = makeBoard();
    const moved = applyOptimisticMove(board, "task-1", "stage-scripting");

    const source = moved.columns.find((c) => c.stage.id === "stage-planning")!;
    const target = moved.columns.find((c) => c.stage.id === "stage-scripting")!;

    expect(source.cards).toHaveLength(0);
    expect(source.taskCount).toBe(0);
    expect(target.cards).toHaveLength(1);
    expect(target.taskCount).toBe(1);
    expect(target.cards[0].stageId).toBe("stage-scripting");
  });

  it("is a no-op when the task is already in the target stage", () => {
    const board = makeBoard();
    const result = applyOptimisticMove(board, "task-1", "stage-planning");
    expect(result).toBe(board);
  });

  it("is a no-op when the task id does not exist", () => {
    const board = makeBoard();
    const result = applyOptimisticMove(board, "unknown", "stage-scripting");
    expect(result).toBe(board);
  });

  it("never mutates the original board", () => {
    const board = makeBoard();
    applyOptimisticMove(board, "task-1", "stage-scripting");
    expect(board.columns[0].cards).toHaveLength(1);
  });
});
