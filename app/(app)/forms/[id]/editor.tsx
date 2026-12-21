"use client";

import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ChoiceOption, FormConfig, Question } from "@/lib/public-forms/forms";
import { qualificationCriteria } from "@/lib/public-forms/publish-validation";
import { formPublicUrl, slugifyForm, validateFormSlug } from "@/lib/public-forms/slug";
import { publishFormAction, restoreVersionAction, saveDraftAction, setFormDimensionsAction } from "@/lib/public-forms/manager";

export interface VersionRow { id: string; version_number: number; label: string; status: string; published_at: string | null; created_at: string }
interface Props {
  formId: string; status: string; versions: VersionRow[]; sources: Array<{ id: string; name: string }>; bookingTypes: Array<{ slug: string; name: string; active: boolean }>; publicHost: string;
  initial: { name: string; slug: string; defaultSource: string | null; config: FormConfig; macro: string; sub: string; specialty: string };
}

const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "opcao";
const rid = () => `q_${Math.random().toString(36).slice(2, 8)}`;
function newQuestion(type: Question["type"], existing: Question[]): Question {
  const has = (id: string) => existing.some((q) => q.id === id);
  if (type === "phone") return { id: "whatsapp", type, question: "Qual é o seu WhatsApp?", defaultCountry: "BR" };
  if (type === "instagram") return { id: "instagram", type, question: "Qual é o Instagram?" };
  if (type === "text") return { id: has("name") ? rid() : "name", type, question: "Pergunta", minLength: 2, maxLength: has("name") ? 200 : 80 };
  return { id: rid(), type: "choice", question: "Pergunta", options: [{ label: "Opção 1", value: "opcao_1" }, { label: "Opção 2", value: "opcao_2" }] };
}
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (<label className="block text-xs text-foreground-secondary">{label}<div className="mt-1 text-sm text-foreground">{children}</div></label>);

export function FormEditor({ formId, status, versions, sources, bookingTypes, publicHost, initial }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cfg, setCfg] = useState<FormConfig>(initial.config);
  const [name, setName] = useState(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const [source, setSource] = useState(initial.defaultSource ?? "");
  const [msg, setMsg] = useState<{ text: string; errors?: string[] } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [dims, setDims] = useState({ macro: initial.macro, sub: initial.sub, specialty: initial.specialty });
  const [width, setWidth] = useState<375 | 1024>(375);
  const [previewKey, setPreviewKey] = useState(0);
  const [showCriteria, setShowCriteria] = useState(false);
  const [publishedNow, setPublishedNow] = useState(false);
  const locked = status === "ARCHIVED";
  const edit = (fn: (c: FormConfig) => FormConfig) => { setCfg((c) => fn(structuredClone(c))); setDirty(true); };
  const setQ = (i: number, fn: (q: Question) => void) => edit((c) => { fn(c.questions[i]); return c; });

  // Falha de comunicação/servidor nunca derruba a página: mantém o que foi preenchido e permite nova tentativa.
  const failure = (what: string, error: unknown) => {
    console.error(`FormEditor: falha ao ${what}`, error);
    setMsg({ text: communicationFailureMessage(error, `Não foi possível ${what} agora (falha de comunicação com o servidor). Seus dados continuam nesta tela — tente novamente.`) });
  };
  const save = (after?: () => void) => start(async () => {
    const slugErr = validateFormSlug(slug);
    if (slugErr) { setMsg({ text: slugErr }); return; }
    try {
      await setFormDimensionsAction(formId, { macro: dims.macro, sub: dims.sub, specialtyQuestionId: dims.specialty });
      const r = await saveDraftAction(formId, { config: cfg, name, slug, defaultSource: source || null });
      setMsg({ text: r.status === "success" ? "Rascunho salvo." : (r.message ?? "Erro"), errors: r.errors });
      if (r.status === "success") { setDirty(false); setPreviewKey((k) => k + 1); after?.(); }
    } catch (error) { failure("salvar o rascunho", error); }
  });
  const publish = () => save(() => start(async () => {
    try {
      const r = await publishFormAction(formId);
      setMsg({ text: r.status === "success" ? `Publicado. Link: ${formPublicUrl(publicHost, slug)}` : (r.message ?? "Erro"), errors: r.errors });
      if (r.status === "success") { setPublishedNow(true); router.refresh(); }
    } catch (error) { failure("publicar", error); }
  }));
  const copyPublicLink = () => {
    const url = formPublicUrl(publicHost, slug);
    navigator.clipboard.writeText(url).then(() => setMsg({ text: `Link copiado: ${url}` }), () => setMsg({ text: `Não foi possível copiar automaticamente. Copie manualmente: ${url}` }));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-semibold">{name} <span className="text-sm font-normal text-foreground-secondary">({status})</span></h1>
          <Button variant="secondary" disabled={pending || locked || !dirty} onClick={() => save()}>Salvar rascunho</Button>
          <Button variant="secondary" disabled={pending || locked} onClick={() => setShowCriteria((v) => !v)}>Revisar critérios</Button>
          <Button disabled={pending || locked} onClick={publish}>Publicar</Button>
          {(status === "PUBLISHED" || publishedNow) && <Button variant="secondary" onClick={copyPublicLink}>Copiar link público</Button>}
        </div>
        {msg && <div role="status" className="rounded-md border border-border p-3 text-sm">{msg.text}{msg.errors && <ul className="mt-1 list-disc pl-5 text-danger">{msg.errors.map((e) => <li key={e}>{e}</li>)}</ul>}</div>}
        {showCriteria && <div className="rounded-md border border-border p-3 text-sm"><p className="mb-1 font-medium">Critérios de qualificação (rascunho atual)</p><ul className="list-disc pl-5">{qualificationCriteria(cfg).map((c) => <li key={c}>{c}</li>)}</ul></div>}
        <p className="text-xs text-foreground-secondary">Editar não altera o que o público vê: só &quot;Publicar&quot; cria uma nova versão imutável. Todas as perguntas são obrigatórias (regra do motor atual).</p>

        <Section title="Geral">
          <Field label="Nome interno"><Input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} /></Field>
          <Field label="Slug (travado após a 1ª publicação)"><Input value={slug} onChange={(e) => { setSlug(e.target.value); setDirty(true); }} onBlur={() => setSlug(slugifyForm(slug))} />{validateFormSlug(slug) ? <p className="mt-1 text-xs text-danger">{validateFormSlug(slug)}</p> : <p className="mt-1 break-all text-xs text-foreground-secondary">{formPublicUrl(publicHost, slug)}</p>}</Field>
          <Field label="Nicho"><Input value={cfg.niche} onChange={(e) => edit((c) => ({ ...c, niche: e.target.value }))} /></Field>
          <Field label="Origem padrão do lead (fonte)"><Select value={source} onChange={(e) => { setSource(e.target.value); setDirty(true); }}><option value="">Formulário Qarvon (padrão)</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Macronicho anunciado"><Input value={dims.macro} onChange={(ev) => { setDims({ ...dims, macro: ev.target.value }); setDirty(true); }} /></Field>
            <Field label="Subnicho anunciado"><Input value={dims.sub} onChange={(ev) => { setDims({ ...dims, sub: ev.target.value }); setDirty(true); }} /></Field>
            <Field label="Pergunta da especialidade informada"><Select value={dims.specialty} onChange={(ev) => { setDims({ ...dims, specialty: ev.target.value }); setDirty(true); }}><option value="">Nenhuma</option>{cfg.questions.filter((q) => q.type === "choice" || q.type === "text").map((q) => <option key={q.id} value={q.id}>{q.question}</option>)}</Select></Field>
          </div>
          <p className="text-xs text-foreground-secondary">Destino comercial: pipeline padrão da organização, primeira etapa aberta.</p>
        </Section>

        <Section title="Capa e tema">
          <Field label="Título"><Input value={cfg.cover.headline} onChange={(e) => edit((c) => { c.cover.headline = e.target.value; return c; })} /></Field>
          <Field label="Subtítulo / descrição"><Textarea value={cfg.cover.subtitle} onChange={(e) => edit((c) => { c.cover.subtitle = e.target.value; return c; })} /></Field>
          <Field label="Bullets (um por linha)"><Textarea value={cfg.cover.bullets.join("\n")} onChange={(e) => edit((c) => { c.cover.bullets = e.target.value.split("\n").filter((l) => l.trim()); return c; })} /></Field>
          <Field label="Rodapé de qualificação"><Input value={cfg.cover.qualificationFooter} onChange={(e) => edit((c) => { c.cover.qualificationFooter = e.target.value; return c; })} /></Field>
          <Field label="Texto do botão"><Input value={cfg.cover.buttonText} onChange={(e) => edit((c) => { c.cover.buttonText = e.target.value; return c; })} /></Field>
          <div className="grid grid-cols-3 gap-2">
            {(["primaryColor", "primaryColorHover", "onPrimaryColor"] as const).map((k) => (
              <Field key={k} label={k === "primaryColor" ? "Cor principal" : k === "primaryColorHover" ? "Cor (hover)" : "Texto do botão"}><Input type="color" value={cfg.theme[k]} onChange={(e) => edit((c) => { c.theme[k] = e.target.value; return c; })} /></Field>
            ))}
          </div>
          <p className="text-xs text-foreground-secondary">Imagens de capa: não suportadas pelo motor atual.</p>
        </Section>

        <Section title="Perguntas e qualificação">
          {cfg.questions.map((q, i) => (
            <div key={q.id} className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center gap-2 text-xs text-foreground-secondary">
                <span className="mr-auto">{i + 1}. {q.type} · id {q.id}</span>
                <button disabled={i === 0} onClick={() => edit((c) => { [c.questions[i - 1], c.questions[i]] = [c.questions[i], c.questions[i - 1]]; return c; })}>↑</button>
                <button disabled={i === cfg.questions.length - 1} onClick={() => edit((c) => { [c.questions[i + 1], c.questions[i]] = [c.questions[i], c.questions[i + 1]]; return c; })}>↓</button>
                <button className="text-danger" onClick={() => edit((c) => { c.questions.splice(i, 1); return c; })}>Remover</button>
              </div>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" disabled={q.id === "name" || q.id === "whatsapp"} checked={!!q.optional} onChange={(ev) => setQ(i, (x) => { x.optional = ev.target.checked || undefined; })} />Opcional (visitante pode pular; nome e WhatsApp são sempre obrigatórios)</label>
              <Input aria-label="Pergunta" value={q.question} onChange={(e) => setQ(i, (x) => { x.question = e.target.value; })} />
              <Input aria-label="Texto de apoio" placeholder="Texto de apoio (opcional)" value={q.helperText ?? ""} onChange={(e) => setQ(i, (x) => { x.helperText = e.target.value || undefined; })} />
              {q.type === "text" && <div className="grid grid-cols-2 gap-2"><Field label="Mínimo"><Input type="number" value={q.minLength} onChange={(e) => setQ(i, (x) => { if (x.type === "text") x.minLength = Number(e.target.value); })} /></Field><Field label="Máximo"><Input type="number" value={q.maxLength} onChange={(e) => setQ(i, (x) => { if (x.type === "text") x.maxLength = Number(e.target.value); })} /></Field></div>}
              {q.type === "phone" && <Field label="País padrão (ISO)"><Input value={q.defaultCountry} maxLength={2} onChange={(e) => setQ(i, (x) => { if (x.type === "phone") x.defaultCountry = e.target.value.toUpperCase(); })} /></Field>}
              {q.type === "choice" && (
                <div className="space-y-1">
                  {q.options.map((o, j) => (
                    <div key={j} className="flex flex-wrap items-center gap-2">
                      <Input className="min-w-40 flex-1" aria-label="Alternativa" value={o.label} onChange={(e) => setQ(i, (x) => { if (x.type === "choice") { const opt = x.options[j]; const wasAuto = opt.value === slugify(opt.label) || /^opcao_\d+$/.test(opt.value); opt.label = e.target.value; if (wasAuto) opt.value = slugify(e.target.value) + (x.options.filter((y, k) => k !== j && y.value.startsWith(slugify(e.target.value))).length ? `_${j + 1}` : ""); } })} />
                      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!o.disqualifies} onChange={(e) => setQ(i, (x) => { if (x.type === "choice") { const opt: ChoiceOption = x.options[j]; opt.disqualifies = e.target.checked || undefined; if (!e.target.checked) delete opt.disqualificationReason; else opt.disqualificationReason ||= "motivo"; } })} />desqualifica</label>
                      {o.disqualifies && <Input className="w-44" aria-label="Motivo" placeholder="motivo" value={o.disqualificationReason ?? ""} onChange={(e) => setQ(i, (x) => { if (x.type === "choice") x.options[j].disqualificationReason = slugify(e.target.value); })} />}
                      <button className="text-xs text-danger" onClick={() => setQ(i, (x) => { if (x.type === "choice") x.options.splice(j, 1); })}>×</button>
                    </div>
                  ))}
                  <button className="text-xs underline" onClick={() => setQ(i, (x) => { if (x.type === "choice") x.options.push({ label: `Opção ${x.options.length + 1}`, value: `opcao_${Date.now() % 100000}` }); })}>+ alternativa</button>
                </div>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {(["text", "phone", "instagram", "choice"] as const).map((t) => (
              <Button key={t} variant="secondary" disabled={(t === "phone" && cfg.questions.some((q) => q.type === "phone")) || (t === "instagram" && cfg.questions.some((q) => q.type === "instagram"))}
                onClick={() => edit((c) => { c.questions.push(newQuestion(t, c.questions)); return c; })}>+ {t === "text" ? "Texto" : t === "phone" ? "WhatsApp" : t === "instagram" ? "Instagram" : "Escolha"}</Button>
            ))}
          </div>
        </Section>

        <Section title="Privacidade e preferências de contato">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!cfg.privacy} onChange={(ev) => edit((c) => { c.privacy = ev.target.checked ? { noticeVersion: "1", noticeText: "", promotionalOption: false } : undefined; return c; })} />Exibir aviso de privacidade na capa</label>
          {cfg.privacy && (<>
            <Field label="Versão do aviso (registrada com cada sessão)"><Input value={cfg.privacy.noticeVersion} maxLength={40} onChange={(ev) => edit((c) => { if (c.privacy) c.privacy.noticeVersion = ev.target.value; return c; })} /></Field>
            <Field label="Texto do aviso (finalidade da coleta — redigido pelo responsável)"><Textarea value={cfg.privacy.noticeText} onChange={(ev) => edit((c) => { if (c.privacy) c.privacy.noticeText = ev.target.value; return c; })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.privacy.promotionalOption} onChange={(ev) => edit((c) => { if (c.privacy) c.privacy.promotionalOption = ev.target.checked; return c; })} />Oferecer opção de comunicações promocionais adicionais (desmarcada por padrão)</label>
          </>)}
          <p className="text-xs text-foreground-secondary">Ao mudar o texto, altere a versão do aviso. Nenhuma mensagem é disparada automaticamente.</p>
        </Section>

        <Section title="Rastreamento (Meta Pixel)">
          <Field label="Pixel ID do dono deste formulário (só dígitos; vazio = nenhum pixel)"><Input inputMode="numeric" value={cfg.tracking?.metaPixelId ?? ""} onChange={(e) => edit((c) => { c.tracking = e.target.value.trim() ? { ...c.tracking, metaPixelId: e.target.value.trim() } : undefined; return c; })} /></Field>
          {cfg.tracking?.metaPixelId && (
            <div className="space-y-1">
              <p className="text-xs font-medium">Enviar também pelo servidor (Conversions API) — cada evento é opcional</p>
              {([["lead", "Lead — contato identificado (WhatsApp válido)"], ["qualified", "QualifiedLead — sessão qualificada"], ["schedule", "Schedule — agendamento confirmado"]] as const).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg.tracking?.capiEvents?.[key] === true} onChange={(ev) => edit((c) => { if (c.tracking) c.tracking = { ...c.tracking, capiEvents: { ...c.tracking.capiEvents, [key]: ev.target.checked } }; return c; })} />{label}</label>
              ))}
              <p className="text-xs text-foreground-secondary">Só envia se o Pixel acima for o mesmo da integração Meta da organização e o servidor tiver FORMS_META_EVENTS_ENABLED=true. Mesmo ID de evento no navegador e no servidor (sem duplicar).</p>
            </div>
          )}
          <p className="text-xs text-foreground-secondary">Use o pixel da Qarvon só em formulários da Qarvon; formulários de cliente usam o pixel do cliente. Republique para valer.</p>
        </Section>

        <Section title="Telas finais e agendamento">
          <Field label="Desqualificado — título"><Input value={cfg.disqualifiedScreen.title} onChange={(e) => edit((c) => { c.disqualifiedScreen.title = e.target.value; return c; })} /></Field>
          <Field label="Desqualificado — texto"><Textarea value={cfg.disqualifiedScreen.body} onChange={(e) => edit((c) => { c.disqualifiedScreen.body = e.target.value; return c; })} /></Field>
          <Field label="Qualificado — título"><Input value={cfg.qualifiedScreen.title} onChange={(e) => edit((c) => { c.qualifiedScreen.title = e.target.value; return c; })} /></Field>
          <Field label="Qualificado — texto"><Textarea value={cfg.qualifiedScreen.body} onChange={(e) => edit((c) => { c.qualifiedScreen.body = e.target.value; return c; })} /></Field>
          <Field label="Qualificado — botão"><Input value={cfg.qualifiedScreen.buttonText} onChange={(e) => edit((c) => { c.qualifiedScreen.buttonText = e.target.value; return c; })} /></Field>
          <Field label="Alimenta o CRM">
            <Select value={cfg.crm?.enabled === false ? "no" : "yes"} onChange={(e) => edit((c) => { c.crm = { enabled: e.target.value !== "no" }; return c; })}>
              <option value="yes">Sim — toda submissão concluída com WhatsApp válido vira lead (qualificado ou não)</option><option value="no">Não — só grava as respostas</option>
            </Select>
          </Field>
          <Field label="Agendamento">
            <Select value={cfg.scheduling?.mode ?? "none"} onChange={(e) => edit((c) => { c.scheduling = { ...c.scheduling, mode: e.target.value as "external" | "native" | "none" }; return c; })}>
              <option value="none">Nenhum</option><option value="external">Redirecionamento externo autorizado</option><option value="native">Agendamento nativo (tipo de agendamento da Agenda do OS)</option>
            </Select>
          </Field>
          {cfg.scheduling?.mode === "native" && (
            <Field label="Tipo de agendamento (destino pós-submissão)">
              {bookingTypes.length === 0 && <p className="mb-1 text-xs text-danger">Nenhum tipo de agendamento cadastrado. Crie um em Agenda → Tipos (e aplique a migration 20270110100000) antes de publicar.</p>}
              {cfg.scheduling.bookingType && bookingTypes.find((t) => t.slug === cfg.scheduling?.bookingType)?.active === false && <p className="mb-1 text-xs text-danger">Este tipo está inativo: ative-o em Agenda → Tipos.</p>}
              <Select value={cfg.scheduling.bookingType ?? ""} onChange={(e) => edit((c) => { c.scheduling = { mode: "native", bookingType: e.target.value || undefined }; return c; })}>
                <option value="">Selecione…</option>
                {bookingTypes.map((t) => <option key={t.slug} value={t.slug}>{t.name}{t.active ? "" : " (inativo)"} — /agendar/{t.slug}</option>)}
              </Select>
            </Field>
          )}
          {cfg.scheduling?.mode === "external" && <Field label="URL externa (https, host autorizado)"><Input value={cfg.scheduling.url ?? ""} onChange={(e) => edit((c) => { c.scheduling = { mode: "external", url: e.target.value || undefined }; return c; })} /></Field>}
          <p className="text-xs text-foreground-secondary">No agendamento nativo o visitante vai direto aos horários assim que as respostas são gravadas. Só vira reunião quando o horário é confirmado.</p>
        </Section>

        <Section title="Versões">
          <ul className="space-y-1 text-sm">
            {versions.map((v) => (
              <li key={v.id} className="flex items-center gap-2">
                <span className="mr-auto">v{v.version_number} · {v.status}{v.published_at ? ` · ${new Date(v.published_at).toLocaleString("pt-BR")}` : ""}</span>
                {v.status !== "DRAFT" && <button className="text-xs underline" disabled={pending || locked} onClick={() => { if (confirm(`Copiar a versão v${v.version_number} para o rascunho? Ela só vai ao ar quando você publicar.`)) start(async () => { const r = await restoreVersionAction(formId, v.id); setMsg({ text: r.status === "success" ? "Versão copiada para o rascunho. Revise e publique." : (r.message ?? "Erro") }); if (r.status === "success") router.refresh(); }); }}>Restaurar no rascunho</button>}
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="mb-2 flex items-center gap-2 text-xs">
          <span className="mr-auto font-medium">Preview isolado (rascunho salvo)</span>
          <button className={width === 375 ? "font-bold" : ""} onClick={() => setWidth(375)}>Mobile</button>
          <button className={width === 1024 ? "font-bold" : ""} onClick={() => setWidth(1024)}>Desktop</button>
        </div>
        {dirty && <p className="mb-1 text-xs text-amber-700">Alterações não salvas: salve para atualizar o preview.</p>}
        <div className="overflow-auto rounded-md border border-border">
          <iframe key={previewKey} title="Preview" src={`/forms-preview/${formId}`} style={{ width, maxWidth: "none", height: 640 }} className="block bg-white" />
        </div>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-3 rounded-lg border border-border p-4"><h2 className="text-sm font-semibold">{title}</h2>{children}</section>;
}
