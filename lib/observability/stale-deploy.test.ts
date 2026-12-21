import { describe, expect, it } from "vitest";
import { communicationFailureMessage, isStaleDeployError, STALE_DEPLOY_MESSAGE } from "./stale-deploy";

describe("stale-deploy", () => {
  it("reconhece Server Action inexistente (deploy novo)", () => {
    expect(isStaleDeployError(new Error('Failed to find Server Action "abc". This request might be from an older or newer deployment.'))).toBe(true);
    expect(isStaleDeployError(new Error('Server Action "abc" was not found on the server.'))).toBe(true);
  });
  it("não confunde com outras falhas", () => {
    expect(isStaleDeployError(new Error("fetch failed"))).toBe(false);
    expect(isStaleDeployError("x")).toBe(false);
  });
  it("mensagem orienta atualizar a página; falha comum usa a mensagem genérica", () => {
    expect(communicationFailureMessage(new Error("Failed to find Server Action"), "genérica")).toBe(STALE_DEPLOY_MESSAGE);
    expect(STALE_DEPLOY_MESSAGE).toMatch(/Atualize a página/);
    expect(communicationFailureMessage(new Error("fetch failed"), "genérica")).toBe("genérica");
  });
});
