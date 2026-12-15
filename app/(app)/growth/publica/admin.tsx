"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePublicConfigAction, setBenchmarkPublicAction, type PublicConfigInput } from "@/lib/growth/actions";
import type { PublicConfigRow } from "@/lib/growth/queries";

const input = "rounded-md border border-border bg-surface px-2 py-1 text-sm";
const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

export function PublicAdmin({ config, benchmarks }: { config: PublicConfigRow | null; benchmarks: Array<{ id: string; label: string; origin: string; approved: boolean; blocked: boolean }> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [c, setC] = useState<PublicConfigInput>({
    enabled: config?.enabled ?? false, niches: config?.niches ?? [], texts: config?.texts ?? {}, forward_mode: config?.forward_mode ?? "ON_CONTACT",
    forward_min_investment: config?.forward_min_investment ? Number(config.forward_min_investment) : null, capture_enabled: config?.capture_enabled ?? true,
    scheduling_enabled: config?.scheduling_enabled ?? true, notice_version: config?.notice_version ?? "1", notice_text: config?.notice_text ?? "", promotional_option: config?.promotional_option ?? false,
    variation_pct: config ? Number(config.variation_pct) : 0.2,
  });
  const [niche, setNiche] = useState("");
  const set = <K extends keyof PublicConfigInput>(k: K, v: PublicConfigInput[K]) => setC((x) => ({ ...x, [k]: v }));
  const text = (k: "title" | "subtitle" | "nextSteps" | "closing", label: string) => <label className="text-xs">{label}<input className={`${input} mt-1 w-full`} maxLength={500} value={c.texts[k] ?? ""} onChange={(e) => set("texts", { ...c.texts, [k]: e.target.value })} /></label>;
  const save = () => start(async () => { const r = await savePublicConfigAction(c); setMsg(r.status === "success" ? "Configuração salva." : (r.message ?? "Erro")); router.refresh(); });

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-md border border-border p-3">
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={c.enabled} onChange={(e) => set("enabled", e.target.checked)} />Calculadora pública ativa (sem novo deploy; desativada = indisponível no endereço público)</label>
        <div className="grid gap-2 md:grid-cols-2">{text("title", "Título")}{text("subtitle", "Subtítulo")}{text("nextSteps", "Próximos passos (resultado e relatório)")}{text("closing", "Texto final")}</div>
        <div className="space-y-1"><p className="text-xs font-medium">Nichos disponíveis</p>
          <div className="flex flex-wrap gap-2">{c.niches.map((n) => <span key={n.key} className="rounded border border-border px-2 py-0.5 text-xs">{n.label} <button className="ml-1 underline" onClick={() => set("niches", c.niches.filter((x) => x.key !== n.key))}>remover</button></span>)}</div>
          <div className="flex gap-2"><input className={input} placeholder="Novo nicho" value={niche} onChange={(e) => setNiche(e.target.value)} /><button className="rounded-md border border-border px-3 py-1 text-sm" onClick={() => { const key = slug(niche); if (key && !c.niches.some((x) => x.key === key)) { set("niches", [...c.niches, { key, label: niche.trim() }]); setNiche(""); } }}>Adicionar</button></div></div>
        <div className="grid gap-2 md:grid-cols-3">
          <label className="text-xs">Encaminhamento ao pipeline<select className={`${input} mt-1 w-full`} value={c.forward_mode} onChange={(e) => set("forward_mode", e.target.value as PublicConfigInput["forward_mode"])}>
            <option value="NEVER">Nunca (somente registra)</option><option value="ON_CONTACT">Ao capturar contato com WhatsApp válido</option><option value="ON_THRESHOLD">Somente acima de um investimento mínimo</option></select></label>
          {c.forward_mode === "ON_THRESHOLD" && <label className="text-xs">Investimento mínimo (R$)<input className={`${input} mt-1 w-full`} inputMode="decimal" value={c.forward_min_investment ?? ""} onChange={(e) => set("forward_min_investment", e.target.value === "" ? null : Number(e.target.value.replace(",", ".")))} /></label>}
          <label className="text-xs">Variação dos cenários (±%)<input className={`${input} mt-1 w-full`} inputMode="decimal" value={Math.round(c.variation_pct * 100)} onChange={(e) => set("variation_pct", Math.min(50, Math.max(0, Number(e.target.value) || 0)) / 100)} /></label>
        </div>
        <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={c.capture_enabled} onChange={(e) => set("capture_enabled", e.target.checked)} />Captura de contato</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={c.scheduling_enabled} onChange={(e) => set("scheduling_enabled", e.target.checked)} />Agendamento nativo</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={c.promotional_option} onChange={(e) => set("promotional_option", e.target.checked)} />Opção promocional (desmarcada por padrão)</label></div>
        <div className="grid gap-2 md:grid-cols-[1fr_4fr]"><label className="text-xs">Versão do aviso<input className={`${input} mt-1 w-full`} value={c.notice_version} onChange={(e) => set("notice_version", e.target.value)} /></label>
          <label className="text-xs">Aviso de privacidade exibido antes do contato (finalidade; texto do responsável)<textarea className={`${input} mt-1 w-full`} rows={2} maxLength={1500} value={c.notice_text} onChange={(e) => set("notice_text", e.target.value)} /></label></div>
        <div className="flex items-center gap-3"><button disabled={pending} onClick={save} className="rounded-md border border-border px-3 py-1 text-sm">Salvar configuração</button>{msg && <span className="text-xs text-foreground-secondary">{msg}</span>}</div>
        <p className="text-xs text-foreground-secondary">Nenhum evento Meta/Pixel é enviado pela calculadora. Alterar o texto do aviso exige alterar a versão.</p>
      </section>
      <section>
        <h2 className="mb-1 text-sm font-semibold">Referências liberadas para o público</h2>
        <p className="mb-2 text-xs text-foreground-secondary">Somente referências aprovadas aparecem na calculadora (valor, confiança, amostra e definição agregados). Fictícias, de aquisição B2B da Qarvon e em outra moeda não podem ser aprovadas. Sem referência aprovada, o visitante informa as próprias premissas.</p>
        <ul className="space-y-1 text-sm">{benchmarks.map((b) => <li key={b.id} className="flex items-center gap-2"><input type="checkbox" disabled={pending || b.blocked} checked={b.approved} onChange={(e) => start(async () => { const r = await setBenchmarkPublicAction(b.id, e.target.checked); setMsg(r.status === "success" ? null : (r.message ?? "Erro")); router.refresh(); })} /><span>{b.label}</span><span className="text-xs text-foreground-secondary">{b.origin}{b.blocked ? " · não pode ser pública" : ""}</span></li>)}</ul>
      </section>
    </div>
  );
}
