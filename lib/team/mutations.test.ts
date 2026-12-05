// @vitest-environment node
//
// node (não jsdom): mutations.ts importa "server-only" via
// lib/supabase/{server,admin}.ts — mesmo motivo de
// lib/meta-marketing/integration.test.ts.
import { describe, expect, it, vi, beforeEach } from "vitest";

const { getTenantContext } = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext }));

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const { inviteTeamMember, updateTeamMember } = await import("@/lib/team/mutations");

beforeEach(() => {
  getTenantContext.mockReset();
  createClient.mockReset();
  createAdminClient.mockReset();
});

describe("inviteTeamMember", () => {
  it("recusa convidar quando quem chama não é ADMIN, sem criar usuário no Auth", async () => {
    getTenantContext.mockResolvedValue({ profile: { role: "SALES" } });
    const generateLink = vi.fn();
    createAdminClient.mockReturnValue({ auth: { admin: { generateLink } } });

    await expect(
      inviteTeamMember({ name: "Fulano", email: "fulano@qarvon.com", role: "SALES" }),
    ).rejects.toMatchObject({ code: "NO_ACCESS" });
    expect(generateLink).not.toHaveBeenCalled();
  });

  it("cria o usuário no Auth e vincula o profile via RPC quando ADMIN convida", async () => {
    getTenantContext.mockResolvedValue({ profile: { role: "ADMIN" } });
    const generateLink = vi.fn().mockResolvedValue({
      data: {
        user: { id: "new-user-1" },
        properties: { action_link: "https://example.com/invite/abc" },
      },
      error: null,
    });
    createAdminClient.mockReturnValue({ auth: { admin: { generateLink } } });

    const rpc = vi.fn().mockResolvedValue({
      data: { id: "new-user-1", name: "Fulano", email: "fulano@qarvon.com", role: "SALES", active: true },
      error: null,
    });
    createClient.mockResolvedValue({ rpc });

    const result = await inviteTeamMember({ name: "Fulano", email: "fulano@qarvon.com", role: "SALES" });

    expect(generateLink).toHaveBeenCalledWith(
      expect.objectContaining({ type: "invite", email: "fulano@qarvon.com" }),
    );
    expect(rpc).toHaveBeenCalledWith("admin_create_team_member_profile", {
      p_user_id: "new-user-1",
      p_name: "Fulano",
      p_email: "fulano@qarvon.com",
      p_role: "SALES",
    });
    expect(result.inviteLink).toBe("https://example.com/invite/abc");
  });

  it("propaga erro do Auth (ex.: e-mail já cadastrado) sem chamar a RPC", async () => {
    getTenantContext.mockResolvedValue({ profile: { role: "ADMIN" } });
    const generateLink = vi.fn().mockResolvedValue({ data: null, error: { message: "already registered" } });
    createAdminClient.mockReturnValue({ auth: { admin: { generateLink } } });
    const rpc = vi.fn();
    createClient.mockResolvedValue({ rpc });

    await expect(
      inviteTeamMember({ name: "Fulano", email: "fulano@qarvon.com", role: "SALES" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("updateTeamMember", () => {
  it("propaga QARVON_LAST_ADMIN_PROTECTED como AppError LAST_ADMIN_PROTECTED", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: null, message: "QARVON_LAST_ADMIN_PROTECTED" } });
    createClient.mockResolvedValue({ rpc });

    await expect(
      updateTeamMember({ profileId: "11111111-1111-4111-8111-111111111111", name: "X", role: "SALES", active: false }),
    ).rejects.toMatchObject({ code: "LAST_ADMIN_PROTECTED" });
  });

  it("propaga QARVON_TEAM_MEMBER_NOT_FOUND como AppError NOT_FOUND", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: null, message: "QARVON_TEAM_MEMBER_NOT_FOUND" } });
    createClient.mockResolvedValue({ rpc });

    await expect(
      updateTeamMember({ profileId: "11111111-1111-4111-8111-111111111111", name: "X", role: "SALES", active: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
