import { NextResponse } from "next/server";
import { z } from "zod";
import { getClientById } from "@/lib/clients/queries";
import { listScriptItemsByIds } from "@/lib/production/scripts-queries";
import { renderScriptsPdf } from "@/lib/production/scripts-pdf";
import { buildScriptsFileName, exportSizeChars, isIsoDate, MAX_EXPORT_CHARS, MAX_EXPORT_ITEMS } from "@/lib/production/scripts";
import { AppError } from "@/lib/errors";

// Exporta os roteiros selecionados em PDF (sob demanda). Somente leitura:
// nunca altera status nem qualquer campo da tarefa.
const bodySchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(MAX_EXPORT_ITEMS),
  from: z.string().refine(isIsoDate),
  to: z.string().refine(isIsoDate),
});

export async function POST(request: Request, { params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  // Corpo de até ~100 UUIDs cabe em poucos KB; recusa acima disso antes de ler.
  if (Number(request.headers.get("content-length") ?? 0) > 20_000) {
    return NextResponse.json({ message: "Requisição grande demais." }, { status: 413 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.string().uuid().safeParse(clientId).success) {
    return NextResponse.json({ message: "Parâmetros inválidos." }, { status: 400 });
  }
  const { ids, from, to } = parsed.data;

  try {
    const client = await getClientById(clientId);
    const items = await listScriptItemsByIds(clientId, ids);
    if (items.length === 0) {
      return NextResponse.json({ message: "Nenhum conteúdo encontrado." }, { status: 404 });
    }
    if (exportSizeChars(items) > MAX_EXPORT_CHARS) {
      return NextResponse.json(
        { message: "Volume de texto grande demais para um único PDF. Exporte em lotes menores." },
        { status: 413 },
      );
    }
    const pdf = await renderScriptsPdf({ clientName: client.trade_name, from, to, items });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${buildScriptsFileName(client.trade_name, from, to)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      const status = error.code === "NOT_FOUND" ? 404 : error.code === "UNAUTHENTICATED" ? 401 : error.code === "NO_ACCESS" ? 403 : 400;
      return NextResponse.json({ message: error.message }, { status });
    }
    console.error("POST /api/producao/[clientId]/roteiros/pdf: erro inesperado", error);
    return NextResponse.json({ message: "Falha ao gerar o PDF." }, { status: 500 });
  }
}
