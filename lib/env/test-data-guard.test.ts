import { describe, expect, it } from "vitest";
import { assertNotTestData, isProductionLike } from "./test-data-guard";

const prod = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
describe("assertNotTestData", () => {
  it("bloqueia nome de QA em produção", () => {
    expect(() => assertNotTestData("Cliente", ["QA Test Empresa"], prod)).toThrow(/dado de teste/);
    expect(() => assertNotTestData("Lead", ["x", "QA Teste Lead Um"], prod)).toThrow();
  });
  it("não bloqueia nomes reais nem fora de produção", () => {
    expect(() => assertNotTestData("Cliente", ["Aquática Ltda", "Qatar Tours"], prod)).not.toThrow();
    expect(() => assertNotTestData("Cliente", ["QA Test Empresa"], { NODE_ENV: "test" } as NodeJS.ProcessEnv)).not.toThrow();
  });
  it("ALLOW_TEST_DATA libera banco de testes isolado", () => {
    expect(isProductionLike({ NODE_ENV: "production", ALLOW_TEST_DATA: "true" } as NodeJS.ProcessEnv)).toBe(false);
  });
});
