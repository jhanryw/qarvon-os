import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { requirePermission } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { dealSchema } from "@/lib/commercial/schemas";
import { buildProposal } from "@/lib/commercial/proposal";
import { renderProposalPdf } from "@/lib/commercial/proposal-pdf";

// Só usuário autenticado com permissão; sem link público. Gerada a partir da versão salva.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { organization } = await requirePermission("commercial.deals");
    const id = z.string().uuid().parse((await params).id);
    const db = await createClient();
    const { data } = await db.from("commercial_records").select("data,version,created_at").eq("id", id).eq("organization_id", organization.id).eq("kind", "DEAL").maybeSingle();
    if (!data) return NextResponse.json({ message: "Proposta não encontrada." }, { status: 404 });
    const pdf = await renderProposalPdf(buildProposal(dealSchema.parse(data.data), data.created_at, data.version));
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="proposta-qarvon-v${data.version}.pdf"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
    });
  } catch (e) {
    if (e instanceof z.ZodError) return NextResponse.json({ message: "Parâmetros inválidos." }, { status: 400 });
    if (e instanceof AppError && e.code === "FORBIDDEN") return NextResponse.json({ message: "Sem permissão." }, { status: 403 });
    console.error("GET /api/commercial/[id]/pdf: erro inesperado");
    return NextResponse.json({ message: "Falha ao gerar o PDF." }, { status: 500 });
  }
}
