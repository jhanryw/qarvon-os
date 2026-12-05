// @vitest-environment node
//
// node (não jsdom): mutations.ts importa (via lib/supabase/server.ts)
// "server-only" — mesmo motivo de lib/meta-marketing/integration.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { updateOrganizationSettings } = await import("@/lib/organizations/mutations");

function fakeSupabase(rpcResponse: { data: unknown; error: unknown }) {
  return { rpc: vi.fn().mockResolvedValue(rpcResponse) };
}

beforeEach(() => {
  createClient.mockReset();
});

describe("updateOrganizationSettings", () => {
  it("envia os campos do form como argumentos p_* da RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { id: "org-1", name: "Qarvon", legal_name: "Qarvon LTDA", tax_id: "11.111.111/0001-11" },
      error: null,
    });
    createClient.mockResolvedValue({ rpc });

    await updateOrganizationSettings({
      legalName: "Qarvon LTDA",
      taxId: "11.111.111/0001-11",
      address: "Rua X",
      phone: "+5584999999999",
      email: "contato@qarvon.com",
      logoUrl: "https://example.com/logo.png",
      timezone: "America/Sao_Paulo",
    });

    expect(rpc).toHaveBeenCalledWith("update_organization_settings", {
      p_legal_name: "Qarvon LTDA",
      p_tax_id: "11.111.111/0001-11",
      p_address: "Rua X",
      p_phone: "+5584999999999",
      p_email: "contato@qarvon.com",
      p_logo_url: "https://example.com/logo.png",
      p_timezone: "America/Sao_Paulo",
    });
  });

  it("rejeita e-mail em formato inválido antes de chamar a RPC", async () => {
    createClient.mockResolvedValue(fakeSupabase({ data: null, error: null }));

    await expect(
      updateOrganizationSettings({ email: "não-é-email", timezone: "America/Sao_Paulo" }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("propaga QARVON_NO_ACCESS (não-ADMIN) como AppError NO_ACCESS", async () => {
    createClient.mockResolvedValue(
      fakeSupabase({ data: null, error: { code: null, message: "QARVON_NO_ACCESS" } }),
    );

    await expect(
      updateOrganizationSettings({ timezone: "America/Sao_Paulo" }),
    ).rejects.toMatchObject({ code: "NO_ACCESS" });
  });
});
