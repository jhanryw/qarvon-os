-- Market Intelligence: taxonomia de nichos, benchmarks detalhados, histórico de revisões e importação em lote.
-- Aditiva sobre C1/C2/C3. Nenhum valor de mercado é semeado.

create table public.growth_niches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,80}$'),
  name text not null check (length(trim(name)) between 1 and 120),
  category text not null check (length(trim(category)) between 1 and 80),
  synonyms text[] not null default '{}',
  funnel_model text not null default 'GENERIC' check (funnel_model in ('GENERIC','CLINIC','LEGAL','RETAIL','QUOTE','ECOMMERCE','MEETING','REALESTATE')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, slug),
  unique (organization_id, name)
);
alter table public.growth_niches enable row level security;
revoke all on public.growth_niches from anon, authenticated;
grant select on public.growth_niches to authenticated;
create policy growth_niches_read on public.growth_niches for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));

alter table public.growth_benchmarks
  add column value_low numeric(14,4) check (value_low is null or value_low >= 0),
  add column value_high numeric(14,4) check (value_high is null or value_high >= 0),
  add column is_midpoint boolean not null default false,       -- valor central = ponto médio da faixa (hipótese)
  add column is_approximation boolean not null default false,  -- referência de segmento relacionado
  add column is_preferred boolean not null default false,      -- referência vigente escolhida pelo ADMIN
  add column business_model text check (business_model is null or length(business_model) <= 80),
  add column conversion_type text check (conversion_type is null or conversion_type in ('LEAD','CONVERSATION','VISIT','QUALIFIED_LEAD','APPOINTMENT','PURCHASE')),
  add column source_url text check (source_url is null or (length(source_url) <= 500 and source_url ~* '^https?://')),
  add column methodology text check (methodology is null or length(methodology) <= 1000),
  add column reviewed_at date,
  add column version integer not null default 1,
  add constraint growth_benchmarks_range check (value_low is null or value_high is null or value_high >= value_low);

alter table public.growth_benchmarks drop constraint growth_benchmarks_metric_check, drop constraint growth_benchmarks_rate_range, drop constraint growth_benchmarks_cpl_positive;
alter table public.growth_benchmarks
  add constraint growth_benchmarks_metric_check check (metric in ('CPL','COST_PER_CONVERSATION','COST_PER_QUALIFIED_LEAD','COST_PER_APPOINTMENT','CPA_PURCHASE','CAC','CPC','CPM','CTR',
    'QUALIFICATION_RATE','SCHEDULING_RATE','SHOW_RATE','CLOSE_RATE','LEAD_TO_SALE','ECOMMERCE_CONVERSION','ROAS','AVG_TICKET','CONTRIBUTION_MARGIN','CONVERSION_DAYS')),
  add constraint growth_benchmarks_rate_range check (metric not in ('CTR','QUALIFICATION_RATE','SCHEDULING_RATE','SHOW_RATE','CLOSE_RATE','LEAD_TO_SALE','ECOMMERCE_CONVERSION','CONTRIBUTION_MARGIN')
    or (value <= 1 and coalesce(value_high, 0) <= 1)),
  add constraint growth_benchmarks_cost_positive check (metric not in ('CPL','COST_PER_CONVERSATION','COST_PER_QUALIFIED_LEAD','COST_PER_APPOINTMENT','CPA_PURCHASE','CAC','CPC','CPM') or (value > 0 and coalesce(value_low, 1) > 0));

-- Histórico: toda alteração (por qualquer caminho) preserva a versão anterior.
create table public.growth_benchmark_revisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  benchmark_id uuid not null,
  version integer not null,
  data jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now(),
  foreign key (benchmark_id, organization_id) references public.growth_benchmarks (id, organization_id) on delete cascade
);
create index growth_benchmark_revisions_lookup on public.growth_benchmark_revisions (benchmark_id, version desc);
alter table public.growth_benchmark_revisions enable row level security;
revoke all on public.growth_benchmark_revisions from anon, authenticated;
grant select on public.growth_benchmark_revisions to authenticated;
create policy growth_benchmark_revisions_read on public.growth_benchmark_revisions for select to authenticated
  using (organization_id = public.current_profile_organization_id() and public.current_profile_role() in ('ADMIN','SALES'));

-- Campos novos chegam à mesma escrita do upsert (validado pela C2) via configuração local da transação:
-- uma gravação = no máximo uma revisão.
create or replace function public._growth_benchmark_version() returns trigger language plpgsql security definer set search_path = ''
as $$
declare p jsonb := nullif(current_setting('qarvon.benchmark_extra', true), '')::jsonb;
begin
  if p is not null then
    new.value_low := nullif(p->>'value_low','')::numeric; new.value_high := nullif(p->>'value_high','')::numeric;
    new.is_midpoint := coalesce((p->>'is_midpoint')::boolean, false); new.is_approximation := coalesce((p->>'is_approximation')::boolean, false);
    new.is_preferred := coalesce((p->>'is_preferred')::boolean, false); new.business_model := nullif(p->>'business_model','');
    new.conversion_type := nullif(p->>'conversion_type',''); new.source_url := nullif(p->>'source_url','');
    new.methodology := nullif(p->>'methodology',''); new.reviewed_at := nullif(p->>'reviewed_at','')::date;
  end if;
  if tg_op = 'INSERT' then return new; end if;
  if to_jsonb(new) - 'updated_at' - 'version' = to_jsonb(old) - 'updated_at' - 'version' then return new; end if;
  insert into public.growth_benchmark_revisions (organization_id, benchmark_id, version, data, changed_by)
    values (old.organization_id, old.id, old.version, to_jsonb(old) - 'organization_id', auth.uid());
  new.version := old.version + 1;
  -- número ou definição alterados exigem nova aprovação para uso público
  if (new.value, new.value_low, new.value_high, new.metric, new.niche, new.platform, new.conversion_type)
     is distinct from (old.value, old.value_low, old.value_high, old.metric, old.niche, old.platform, old.conversion_type) then
    new.public_approved := false; new.public_approved_at := null; new.public_approved_by := null;
  end if;
  return new;
end $$;
revoke execute on function public._growth_benchmark_version() from public, anon, authenticated;
create trigger growth_benchmarks_version before insert or update on public.growth_benchmarks for each row execute function public._growth_benchmark_version();

create or replace function public.save_growth_benchmark_full(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  begin
    perform set_config('qarvon.benchmark_extra', p::text, true);
    v_id := public.upsert_growth_benchmark(p_id, p); -- exige ADMIN e organização
    perform set_config('qarvon.benchmark_extra', '', true);
  exception when check_violation or invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range then
    raise exception 'QARVON_INVALID_INPUT';
  end;
  return v_id;
end $$;

-- Importação atômica e idempotente. Mesma chave com conteúdo diferente = nova versão; igual = ignorada.
create or replace function public.import_growth_benchmarks_batch(p jsonb) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid; r jsonb; v_id uuid; v_key text; v_new int := 0; v_upd int := 0; v_same int := 0; v_before int; v_after int;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 1000 then raise exception 'QARVON_INVALID_INPUT'; end if;
  for r in select * from jsonb_array_elements(p) loop
    if nullif(r->>'category','') is not null then
      begin
        insert into public.growth_niches (organization_id, slug, name, category) values (v_org, r->>'niche_slug', r->>'niche', r->>'category') on conflict do nothing;
      exception when check_violation then raise exception 'QARVON_INVALID_INPUT';
      end;
    end if;
    v_key := 'batch|' || md5(concat_ws('|', r->>'niche', r->>'sub_niche', r->>'metric', r->>'platform', r->>'region', r->>'objective', r->>'conversion_type', r->>'business_model', r->>'source', r->>'period_start', r->>'period_end'));
    select id, version into v_id, v_before from public.growth_benchmarks where organization_id = v_org and import_key = v_key;
    if v_id is null then
      v_id := public.save_growth_benchmark_full(null, r);
      update public.growth_benchmarks set import_key = v_key where id = v_id;
      v_new := v_new + 1;
    else
      perform public.save_growth_benchmark_full(v_id, r);
      select version into v_after from public.growth_benchmarks where id = v_id;
      if v_after > v_before then v_upd := v_upd + 1; else v_same := v_same + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('created', v_new, 'updated', v_upd, 'unchanged', v_same);
end $$;

create or replace function public.save_growth_niche(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_org uuid := (public._growth_actor(true)->>'org')::uuid; v_id uuid; v_syn text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'synonyms','[]')) x), '{}');
begin
  begin
    if p_id is null then
      insert into public.growth_niches (organization_id, slug, name, category, synonyms, funnel_model)
        values (v_org, p->>'slug', trim(p->>'name'), trim(p->>'category'), v_syn, coalesce(p->>'funnel_model','GENERIC')) returning id into v_id;
    else -- o nome não muda: as referências são vinculadas por ele
      update public.growth_niches set category = trim(p->>'category'), synonyms = v_syn, funnel_model = coalesce(p->>'funnel_model','GENERIC'),
        active = coalesce((p->>'active')::boolean, true) where id = p_id and organization_id = v_org returning id into v_id;
    end if;
  exception when check_violation or unique_violation or not_null_violation then raise exception 'QARVON_INVALID_INPUT';
  end;
  if v_id is null then raise exception 'QARVON_NOT_FOUND'; end if;
  return v_id;
end $$;

revoke execute on function public.save_growth_benchmark_full(uuid, jsonb), public.import_growth_benchmarks_batch(jsonb), public.save_growth_niche(uuid, jsonb) from public, anon;
grant execute on function public.save_growth_benchmark_full(uuid, jsonb), public.import_growth_benchmarks_batch(jsonb), public.save_growth_niche(uuid, jsonb) to authenticated;

-- calculadora pública passa a receber faixa, tipo de conversão e vigência
create or replace function public.calc_get_public_config() returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_org uuid := public._calc_org(); c public.growth_public_config;
begin
  select * into c from public.growth_public_config where organization_id = v_org;
  return jsonb_build_object('niches', c.niches, 'texts', c.texts, 'capture_enabled', c.capture_enabled, 'scheduling_enabled', c.scheduling_enabled,
    'notice_version', c.notice_version, 'notice_text', c.notice_text, 'promotional_option', c.promotional_option, 'variation_pct', c.variation_pct,
    'benchmarks', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'niche', b.niche, 'sub_niche', b.sub_niche, 'metric', b.metric, 'value', b.value,
        'confidence', b.confidence, 'sample_size', b.sample_size, 'origin_class', b.origin_class, 'metric_definition', b.metric_definition,
        'period_start', b.period_start, 'period_end', b.period_end, 'reference_date', b.reference_date, 'currency', b.currency, 'source_kind', b.source_kind,
        'source', case when b.origin_class in ('OS_CLIENT_DEMAND') then 'Dados operacionais agregados da Qarvon' else b.source end,
        'platform', b.platform, 'region', b.region, 'objective', b.objective, 'lead_definition', b.lead_definition, 'is_demo', false,
        'archived_at', null, 'import_ref', null) || jsonb_build_object(
        'value_low', b.value_low, 'value_high', b.value_high, 'conversion_type', b.conversion_type, 'is_preferred', b.is_preferred,
        'is_midpoint', b.is_midpoint, 'is_approximation', b.is_approximation) order by b.niche, b.metric)
      from public.growth_benchmarks b where b.organization_id = v_org and b.public_approved and b.archived_at is null and not b.is_demo
        and b.origin_class <> 'OS_B2B_ACQUISITION' and b.currency = 'BRL'), '[]'::jsonb));
end $$;


-- taxonomia inicial: somente nomes e sinônimos; nenhum número de mercado é semeado.
insert into public.growth_niches (organization_id, slug, name, category, synonyms, funnel_model)
select o.id, v.slug, v.name, v.category, v.synonyms, v.funnel from public.organizations o cross join (values
  ('moda-feminina', 'Moda feminina', 'Moda e varejo especializado', '{"roupa feminina","boutique"}'::text[], 'RETAIL'),
  ('moda-masculina', 'Moda masculina', 'Moda e varejo especializado', '{"roupa masculina"}'::text[], 'RETAIL'),
  ('moda-infantil', 'Moda infantil', 'Moda e varejo especializado', '{"roupa infantil","kids"}'::text[], 'RETAIL'),
  ('moda-intima', 'Moda íntima', 'Moda e varejo especializado', '{"lingerie","calcinha","sutiã"}'::text[], 'RETAIL'),
  ('moda-praia', 'Moda praia', 'Moda e varejo especializado', '{"biquíni","maiô"}'::text[], 'RETAIL'),
  ('moda-fitness', 'Moda fitness', 'Moda e varejo especializado', '{"roupa de academia"}'::text[], 'RETAIL'),
  ('moda-plus-size', 'Moda plus size', 'Moda e varejo especializado', '{"plus size"}'::text[], 'RETAIL'),
  ('calcados-masculinos', 'Calçados masculinos', 'Moda e varejo especializado', '{"sapato masculino"}'::text[], 'RETAIL'),
  ('calcados-femininos', 'Calçados femininos', 'Moda e varejo especializado', '{"sapato feminino","sandália"}'::text[], 'RETAIL'),
  ('calcados-infantis', 'Calçados infantis', 'Moda e varejo especializado', '{"sapato infantil"}'::text[], 'RETAIL'),
  ('bolsas', 'Bolsas', 'Moda e varejo especializado', '{"bolsa feminina"}'::text[], 'RETAIL'),
  ('acessorios-de-moda', 'Acessórios de moda', 'Moda e varejo especializado', '{"cintos","óculos de sol"}'::text[], 'RETAIL'),
  ('semijoias', 'Semijoias', 'Moda e varejo especializado', '{"bijuteria","folheados"}'::text[], 'RETAIL'),
  ('joalherias', 'Joalherias', 'Moda e varejo especializado', '{"joias","alianças"}'::text[], 'RETAIL'),
  ('relojoarias', 'Relojoarias', 'Moda e varejo especializado', '{"relógios"}'::text[], 'RETAIL'),
  ('oticas', 'Óticas', 'Moda e varejo especializado', '{"óculos de grau","lentes"}'::text[], 'RETAIL'),
  ('cosmeticos', 'Cosméticos', 'Moda e varejo especializado', '{"maquiagem","skincare"}'::text[], 'RETAIL'),
  ('perfumaria', 'Perfumaria', 'Moda e varejo especializado', '{"perfumes"}'::text[], 'RETAIL'),
  ('moveis', 'Móveis', 'Moda e varejo especializado', '{"loja de móveis"}'::text[], 'RETAIL'),
  ('colchoes', 'Colchões', 'Moda e varejo especializado', '{"colchão"}'::text[], 'RETAIL'),
  ('decoracao', 'Decoração', 'Moda e varejo especializado', '{"artigos de decoração"}'::text[], 'RETAIL'),
  ('eletronicos', 'Eletrônicos', 'Moda e varejo especializado', '{"celulares","informática"}'::text[], 'RETAIL'),
  ('eletrodomesticos', 'Eletrodomésticos', 'Moda e varejo especializado', '{"linha branca"}'::text[], 'RETAIL'),
  ('atacado-de-roupas', 'Atacado de roupas', 'Moda e varejo especializado', '{"revenda","atacadista de roupas"}'::text[], 'RETAIL'),
  ('atacado-de-lingerie', 'Atacado de lingerie', 'Moda e varejo especializado', '{"revendedora de lingerie","sacoleira"}'::text[], 'RETAIL'),
  ('cama-mesa-e-banho', 'Cama mesa e banho', 'Moda e varejo especializado', '{"enxoval"}'::text[], 'RETAIL'),
  ('pet-shop', 'Pet shop', 'Moda e varejo especializado', '{"animais","ração"}'::text[], 'RETAIL'),
  ('suplementos', 'Suplementos', 'Moda e varejo especializado', '{"whey","nutrição esportiva"}'::text[], 'RETAIL'),
  ('floriculturas', 'Floriculturas', 'Moda e varejo especializado', '{"flores"}'::text[], 'RETAIL'),
  ('papelaria-e-presentes', 'Papelaria e presentes', 'Moda e varejo especializado', '{"presentes"}'::text[], 'RETAIL'),
  ('brinquedos', 'Brinquedos', 'Moda e varejo especializado', '{"loja de brinquedos"}'::text[], 'RETAIL'),
  ('artigos-esportivos', 'Artigos esportivos', 'Moda e varejo especializado', '{"esportes"}'::text[], 'RETAIL'),
  ('bebidas-e-adegas', 'Bebidas e adegas', 'Moda e varejo especializado', '{"adega","vinhos"}'::text[], 'RETAIL'),
  ('alimentos-artesanais-e-gourmet', 'Alimentos artesanais e gourmet', 'Moda e varejo especializado', '{"doces","cestas"}'::text[], 'RETAIL'),
  ('e-commerce-de-moda', 'E-commerce de moda', 'E-commerce', '{"loja virtual de roupas"}'::text[], 'ECOMMERCE'),
  ('e-commerce-de-cosmeticos', 'E-commerce de cosméticos', 'E-commerce', '{"loja virtual de beleza"}'::text[], 'ECOMMERCE'),
  ('e-commerce-de-eletronicos', 'E-commerce de eletrônicos', 'E-commerce', '{"loja virtual de eletrônicos"}'::text[], 'ECOMMERCE'),
  ('e-commerce-de-casa-e-decoracao', 'E-commerce de casa e decoração', 'E-commerce', '{"loja virtual de decoração"}'::text[], 'ECOMMERCE'),
  ('e-commerce-de-suplementos', 'E-commerce de suplementos', 'E-commerce', '{"loja virtual de suplementos"}'::text[], 'ECOMMERCE'),
  ('infoprodutos', 'Infoprodutos', 'E-commerce', '{"curso online","produto digital"}'::text[], 'ECOMMERCE'),
  ('cirurgia-plastica', 'Cirurgia plástica', 'Medicina', '{"cirurgião plástico","plástica"}'::text[], 'CLINIC'),
  ('mamoplastia', 'Mamoplastia', 'Medicina', '{"silicone","prótese de mama","mamoplastia redutora"}'::text[], 'CLINIC'),
  ('mastopexia', 'Mastopexia', 'Medicina', '{"levantamento de mama"}'::text[], 'CLINIC'),
  ('lipoaspiracao', 'Lipoaspiração', 'Medicina', '{"lipo"}'::text[], 'CLINIC'),
  ('lipo-hd', 'Lipo HD', 'Medicina', '{"lipo de alta definição"}'::text[], 'CLINIC'),
  ('abdominoplastia', 'Abdominoplastia', 'Medicina', '{"cirurgia de abdômen"}'::text[], 'CLINIC'),
  ('blefaroplastia', 'Blefaroplastia', 'Medicina', '{"cirurgia de pálpebras"}'::text[], 'CLINIC'),
  ('rinoplastia', 'Rinoplastia', 'Medicina', '{"cirurgia de nariz"}'::text[], 'CLINIC'),
  ('ginecomastia', 'Ginecomastia', 'Medicina', '{"mama masculina"}'::text[], 'CLINIC'),
  ('tratamento-de-lipedema', 'Tratamento de lipedema', 'Medicina', '{"lipedema"}'::text[], 'CLINIC'),
  ('cirurgia-refrativa', 'Cirurgia refrativa', 'Medicina', '{"miopia","laser nos olhos"}'::text[], 'CLINIC'),
  ('cirurgia-de-catarata', 'Cirurgia de catarata', 'Medicina', '{"catarata"}'::text[], 'CLINIC'),
  ('oftalmologia', 'Oftalmologia', 'Medicina', '{"oftalmologista"}'::text[], 'CLINIC'),
  ('dermatologia', 'Dermatologia', 'Medicina', '{"dermatologista"}'::text[], 'CLINIC'),
  ('transplante-capilar', 'Transplante capilar', 'Medicina', '{"calvície","implante capilar"}'::text[], 'CLINIC'),
  ('cardiologia', 'Cardiologia', 'Medicina', '{"cardiologista"}'::text[], 'CLINIC'),
  ('ortopedia', 'Ortopedia', 'Medicina', '{"ortopedista"}'::text[], 'CLINIC'),
  ('cirurgia-de-joelho', 'Cirurgia de joelho', 'Medicina', '{"joelho"}'::text[], 'CLINIC'),
  ('cirurgia-de-coluna', 'Cirurgia de coluna', 'Medicina', '{"coluna","hérnia de disco"}'::text[], 'CLINIC'),
  ('endocrinologia', 'Endocrinologia', 'Medicina', '{"endocrinologista"}'::text[], 'CLINIC'),
  ('emagrecimento-medico', 'Emagrecimento médico', 'Medicina', '{"obesidade","emagrecer"}'::text[], 'CLINIC'),
  ('cirurgia-bariatrica', 'Cirurgia bariátrica', 'Medicina', '{"bariátrica"}'::text[], 'CLINIC'),
  ('urologia', 'Urologia', 'Medicina', '{"urologista"}'::text[], 'CLINIC'),
  ('fertilidade', 'Fertilidade', 'Medicina', '{"reprodução assistida","FIV"}'::text[], 'CLINIC'),
  ('ginecologia', 'Ginecologia', 'Medicina', '{"ginecologista","obstetrícia"}'::text[], 'CLINIC'),
  ('pediatria', 'Pediatria', 'Medicina', '{"pediatra"}'::text[], 'CLINIC'),
  ('psicologia', 'Psicologia', 'Medicina', '{"psicólogo","terapia"}'::text[], 'CLINIC'),
  ('psiquiatria', 'Psiquiatria', 'Medicina', '{"psiquiatra"}'::text[], 'CLINIC'),
  ('neurologia', 'Neurologia', 'Medicina', '{"neurologista"}'::text[], 'CLINIC'),
  ('gastroenterologia', 'Gastroenterologia', 'Medicina', '{"gastro"}'::text[], 'CLINIC'),
  ('proctologia', 'Proctologia', 'Medicina', '{"proctologista"}'::text[], 'CLINIC'),
  ('angiologia-e-varizes', 'Angiologia e varizes', 'Medicina', '{"varizes","vascular"}'::text[], 'CLINIC'),
  ('otorrinolaringologia', 'Otorrinolaringologia', 'Medicina', '{"otorrino"}'::text[], 'CLINIC'),
  ('pneumologia', 'Pneumologia', 'Medicina', '{"pneumologista"}'::text[], 'CLINIC'),
  ('reumatologia', 'Reumatologia', 'Medicina', '{"reumatologista"}'::text[], 'CLINIC'),
  ('geriatria', 'Geriatria', 'Medicina', '{"geriatra"}'::text[], 'CLINIC'),
  ('nutrologia', 'Nutrologia', 'Medicina', '{"nutrólogo"}'::text[], 'CLINIC'),
  ('nutricao', 'Nutrição', 'Medicina', '{"nutricionista"}'::text[], 'CLINIC'),
  ('fisioterapia', 'Fisioterapia', 'Medicina', '{"fisioterapeuta","pilates clínico"}'::text[], 'CLINIC'),
  ('fonoaudiologia', 'Fonoaudiologia', 'Medicina', '{"fonoaudiólogo"}'::text[], 'CLINIC'),
  ('medicina-do-sono', 'Medicina do sono', 'Medicina', '{"apneia","ronco"}'::text[], 'CLINIC'),
  ('saude-masculina', 'Saúde masculina', 'Medicina', '{"disfunção erétil"}'::text[], 'CLINIC'),
  ('menopausa-e-reposicao-hormonal', 'Menopausa e reposição hormonal', 'Medicina', '{"hormônios"}'::text[], 'CLINIC'),
  ('clinica-geral-e-check-up', 'Clínica geral e check-up', 'Medicina', '{"check-up"}'::text[], 'CLINIC'),
  ('diagnostico-por-imagem', 'Diagnóstico por imagem', 'Medicina', '{"ultrassom","ressonância"}'::text[], 'CLINIC'),
  ('laboratorios-de-analises', 'Laboratórios de análises', 'Medicina', '{"exames"}'::text[], 'CLINIC'),
  ('medicina-veterinaria', 'Medicina veterinária', 'Medicina', '{"veterinário","clínica veterinária"}'::text[], 'CLINIC'),
  ('direito-trabalhista', 'Direito trabalhista', 'Advocacia', '{"advogado trabalhista"}'::text[], 'LEGAL'),
  ('direito-tributario', 'Direito tributário', 'Advocacia', '{"advogado tributarista","impostos"}'::text[], 'LEGAL'),
  ('direito-previdenciario', 'Direito previdenciário', 'Advocacia', '{"INSS","aposentadoria"}'::text[], 'LEGAL'),
  ('direito-bancario', 'Direito bancário', 'Advocacia', '{"juros abusivos","revisional"}'::text[], 'LEGAL'),
  ('direito-empresarial', 'Direito empresarial', 'Advocacia', '{"societário"}'::text[], 'LEGAL'),
  ('direito-imobiliario', 'Direito imobiliário', 'Advocacia', '{"usucapião","distrato"}'::text[], 'LEGAL'),
  ('direito-criminal', 'Direito criminal', 'Advocacia', '{"advogado criminalista","penal"}'::text[], 'LEGAL'),
  ('direito-do-consumidor', 'Direito do consumidor', 'Advocacia', '{"consumidor"}'::text[], 'LEGAL'),
  ('direito-de-familia', 'Direito de família', 'Advocacia', '{"divórcio","pensão","guarda"}'::text[], 'LEGAL'),
  ('direito-medico', 'Direito médico', 'Advocacia', '{"erro médico"}'::text[], 'LEGAL'),
  ('direito-sucessorio', 'Direito sucessório', 'Advocacia', '{"inventário","herança"}'::text[], 'LEGAL'),
  ('recuperacao-de-icms-st', 'Recuperação de ICMS-ST', 'Advocacia', '{"ICMS","recuperação tributária"}'::text[], 'LEGAL'),
  ('negativa-de-tratamento', 'Negativa de tratamento', 'Advocacia', '{"plano de saúde negou"}'::text[], 'LEGAL'),
  ('negativa-de-medicamento-de-alto-custo', 'Negativa de medicamento de alto custo', 'Advocacia', '{"remédio alto custo"}'::text[], 'LEGAL'),
  ('bpc-loas', 'BPC/LOAS', 'Advocacia', '{"LOAS","benefício assistencial"}'::text[], 'LEGAL'),
  ('auxilio-acidente', 'Auxílio-acidente', 'Advocacia', '{"acidente de trabalho"}'::text[], 'LEGAL'),
  ('direito-aereo', 'Direito aéreo', 'Advocacia', '{"voo cancelado"}'::text[], 'LEGAL'),
  ('direito-de-transito', 'Direito de trânsito', 'Advocacia', '{"CNH suspensa","multas"}'::text[], 'LEGAL'),
  ('imigracao-e-cidadania', 'Imigração e cidadania', 'Advocacia', '{"cidadania italiana","visto"}'::text[], 'LEGAL'),
  ('implantes-dentarios', 'Implantes dentários', 'Odontologia e estética', '{"implante"}'::text[], 'CLINIC'),
  ('facetas-de-resina', 'Facetas de resina', 'Odontologia e estética', '{"facetas"}'::text[], 'CLINIC'),
  ('lentes-de-porcelana', 'Lentes de porcelana', 'Odontologia e estética', '{"lentes de contato dental"}'::text[], 'CLINIC'),
  ('ortodontia', 'Ortodontia', 'Odontologia e estética', '{"aparelho"}'::text[], 'CLINIC'),
  ('alinhadores-invisiveis', 'Alinhadores invisíveis', 'Odontologia e estética', '{"invisalign"}'::text[], 'CLINIC'),
  ('proteses-dentarias', 'Próteses dentárias', 'Odontologia e estética', '{"dentadura","prótese"}'::text[], 'CLINIC'),
  ('clareamento-dental', 'Clareamento dental', 'Odontologia e estética', '{"clareamento"}'::text[], 'CLINIC'),
  ('odontopediatria', 'Odontopediatria', 'Odontologia e estética', '{"dentista infantil"}'::text[], 'CLINIC'),
  ('clinica-odontologica-geral', 'Clínica odontológica geral', 'Odontologia e estética', '{"dentista"}'::text[], 'CLINIC'),
  ('harmonizacao-facial', 'Harmonização facial', 'Odontologia e estética', '{"botox","preenchimento"}'::text[], 'CLINIC'),
  ('estetica-corporal', 'Estética corporal', 'Odontologia e estética', '{"criolipólise","drenagem"}'::text[], 'CLINIC'),
  ('estetica-facial', 'Estética facial', 'Odontologia e estética', '{"limpeza de pele","peeling"}'::text[], 'CLINIC'),
  ('depilacao-a-laser', 'Depilação a laser', 'Odontologia e estética', '{"depilação"}'::text[], 'CLINIC'),
  ('micropigmentacao-e-sobrancelhas', 'Micropigmentação e sobrancelhas', 'Odontologia e estética', '{"sobrancelha"}'::text[], 'CLINIC'),
  ('saloes-de-beleza', 'Salões de beleza', 'Odontologia e estética', '{"cabeleireiro"}'::text[], 'CLINIC'),
  ('barbearias', 'Barbearias', 'Odontologia e estética', '{"barbeiro"}'::text[], 'CLINIC'),
  ('spas-e-massagem', 'Spas e massagem', 'Odontologia e estética', '{"massagem"}'::text[], 'CLINIC'),
  ('esquadrias-de-aluminio', 'Esquadrias de alumínio', 'Construção e mercado imobiliário', '{"esquadrias","janelas"}'::text[], 'QUOTE'),
  ('moveis-planejados', 'Móveis planejados', 'Construção e mercado imobiliário', '{"marcenaria","cozinha planejada"}'::text[], 'QUOTE'),
  ('arquitetura', 'Arquitetura', 'Construção e mercado imobiliário', '{"arquiteto"}'::text[], 'QUOTE'),
  ('design-de-interiores', 'Design de interiores', 'Construção e mercado imobiliário', '{"interiores"}'::text[], 'QUOTE'),
  ('marmorarias', 'Marmorarias', 'Construção e mercado imobiliário', '{"mármore","granito"}'::text[], 'QUOTE'),
  ('vidracarias', 'Vidraçarias', 'Construção e mercado imobiliário', '{"box","vidros"}'::text[], 'QUOTE'),
  ('porcelanatos', 'Porcelanatos', 'Construção e mercado imobiliário', '{"pisos","revestimentos"}'::text[], 'QUOTE'),
  ('energia-solar-residencial', 'Energia solar residencial', 'Construção e mercado imobiliário', '{"placa solar casa"}'::text[], 'QUOTE'),
  ('energia-solar-empresarial', 'Energia solar empresarial', 'Construção e mercado imobiliário', '{"placa solar empresa"}'::text[], 'QUOTE'),
  ('piscinas', 'Piscinas', 'Construção e mercado imobiliário', '{"piscina"}'::text[], 'QUOTE'),
  ('reformas', 'Reformas', 'Construção e mercado imobiliário', '{"reforma"}'::text[], 'QUOTE'),
  ('materiais-de-construcao', 'Materiais de construção', 'Construção e mercado imobiliário', '{"depósito de construção"}'::text[], 'QUOTE'),
  ('imoveis-de-alto-padrao', 'Imóveis de alto padrão', 'Construção e mercado imobiliário', '{"imóvel de luxo"}'::text[], 'REALESTATE'),
  ('imoveis-populares', 'Imóveis populares', 'Construção e mercado imobiliário', '{"minha casa minha vida"}'::text[], 'REALESTATE'),
  ('loteamentos', 'Loteamentos', 'Construção e mercado imobiliário', '{"lotes","terrenos"}'::text[], 'REALESTATE'),
  ('construtoras', 'Construtoras', 'Construção e mercado imobiliário', '{"construtora"}'::text[], 'REALESTATE'),
  ('imobiliarias', 'Imobiliárias', 'Construção e mercado imobiliário', '{"imobiliária","corretor"}'::text[], 'REALESTATE'),
  ('locacao-por-temporada', 'Locação por temporada', 'Construção e mercado imobiliário', '{"aluguel de temporada"}'::text[], 'REALESTATE'),
  ('gesso-e-drywall', 'Gesso e drywall', 'Construção e mercado imobiliário', '{"gesso"}'::text[], 'QUOTE'),
  ('pintura-predial-e-residencial', 'Pintura predial e residencial', 'Construção e mercado imobiliário', '{"pintor"}'::text[], 'QUOTE'),
  ('impermeabilizacao', 'Impermeabilização', 'Construção e mercado imobiliário', '{"infiltração"}'::text[], 'QUOTE'),
  ('cortinas-e-persianas', 'Cortinas e persianas', 'Construção e mercado imobiliário', '{"persianas"}'::text[], 'QUOTE'),
  ('toldos-e-coberturas', 'Toldos e coberturas', 'Construção e mercado imobiliário', '{"coberturas","pergolado"}'::text[], 'QUOTE'),
  ('climatizacao-e-ar-condicionado', 'Climatização e ar-condicionado', 'Construção e mercado imobiliário', '{"ar condicionado"}'::text[], 'QUOTE'),
  ('seguranca-eletronica', 'Segurança eletrônica', 'Construção e mercado imobiliário', '{"alarme","câmeras"}'::text[], 'QUOTE'),
  ('automacao-residencial', 'Automação residencial', 'Construção e mercado imobiliário', '{"casa inteligente"}'::text[], 'QUOTE'),
  ('paisagismo', 'Paisagismo', 'Construção e mercado imobiliário', '{"jardim"}'::text[], 'QUOTE'),
  ('portoes-e-automatizadores', 'Portões e automatizadores', 'Construção e mercado imobiliário', '{"portão eletrônico"}'::text[], 'QUOTE'),
  ('estruturas-metalicas', 'Estruturas metálicas', 'Construção e mercado imobiliário', '{"galpão","serralheria"}'::text[], 'QUOTE'),
  ('projetos-de-engenharia', 'Projetos de engenharia', 'Construção e mercado imobiliário', '{"engenharia"}'::text[], 'QUOTE'),
  ('consorcio-imobiliario', 'Consórcio imobiliário', 'Serviços financeiros', '{"consórcio de imóvel"}'::text[], 'MEETING'),
  ('consorcio-automotivo', 'Consórcio automotivo', 'Serviços financeiros', '{"consórcio de carro"}'::text[], 'MEETING'),
  ('seguros', 'Seguros', 'Serviços financeiros', '{"corretora de seguros"}'::text[], 'MEETING'),
  ('seguro-de-vida', 'Seguro de vida', 'Serviços financeiros', '{"vida"}'::text[], 'MEETING'),
  ('seguro-auto', 'Seguro auto', 'Serviços financeiros', '{"seguro de carro"}'::text[], 'MEETING'),
  ('planos-de-saude', 'Planos de saúde', 'Serviços financeiros', '{"convênio médico"}'::text[], 'MEETING'),
  ('planos-odontologicos', 'Planos odontológicos', 'Serviços financeiros', '{"convênio odontológico"}'::text[], 'MEETING'),
  ('contabilidade', 'Contabilidade', 'Serviços financeiros', '{"contador"}'::text[], 'MEETING'),
  ('credito-empresarial', 'Crédito empresarial', 'Serviços financeiros', '{"capital de giro"}'::text[], 'MEETING'),
  ('credito-consignado', 'Crédito consignado', 'Serviços financeiros', '{"consignado"}'::text[], 'MEETING'),
  ('financiamento-imobiliario', 'Financiamento imobiliário', 'Serviços financeiros', '{"financiamento"}'::text[], 'MEETING'),
  ('investimentos-e-assessoria', 'Investimentos e assessoria', 'Serviços financeiros', '{"assessor de investimentos"}'::text[], 'MEETING'),
  ('energia-por-assinatura', 'Energia por assinatura', 'Serviços financeiros', '{"desconto na conta de luz"}'::text[], 'MEETING'),
  ('consultoria-empresarial', 'Consultoria empresarial', 'Serviços empresariais', '{"consultoria"}'::text[], 'MEETING'),
  ('consultoria-de-marketing', 'Consultoria de marketing', 'Serviços empresariais', '{"agência de marketing","tráfego pago"}'::text[], 'MEETING'),
  ('franquias', 'Franquias', 'Serviços empresariais', '{"franchising","franqueados"}'::text[], 'MEETING'),
  ('software-b2b', 'Software B2B', 'Serviços empresariais', '{"SaaS","sistema"}'::text[], 'MEETING'),
  ('recursos-humanos-e-recrutamento', 'Recursos humanos e recrutamento', 'Serviços empresariais', '{"RH"}'::text[], 'MEETING'),
  ('seguranca-do-trabalho', 'Segurança do trabalho', 'Serviços empresariais', '{"medicina ocupacional"}'::text[], 'MEETING'),
  ('logistica-e-transportes', 'Logística e transportes', 'Serviços empresariais', '{"transportadora"}'::text[], 'MEETING'),
  ('industria-b2b', 'Indústria B2B', 'Serviços empresariais', '{"fabricante"}'::text[], 'MEETING'),
  ('distribuidoras', 'Distribuidoras', 'Serviços empresariais', '{"distribuidor"}'::text[], 'MEETING'),
  ('limpeza-e-facilities', 'Limpeza e facilities', 'Serviços empresariais', '{"terceirização"}'::text[], 'MEETING'),
  ('eventos-corporativos', 'Eventos corporativos', 'Serviços empresariais', '{"eventos"}'::text[], 'MEETING'),
  ('comunicacao-visual-e-grafica', 'Comunicação visual e gráfica', 'Serviços empresariais', '{"gráfica","fachadas"}'::text[], 'MEETING'),
  ('registro-de-marcas', 'Registro de marcas', 'Serviços empresariais', '{"INPI","patente"}'::text[], 'MEETING'),
  ('concessionarias-de-veiculos', 'Concessionárias de veículos', 'Automotivo', '{"carros novos"}'::text[], 'QUOTE'),
  ('lojas-de-veiculos-seminovos', 'Lojas de veículos seminovos', 'Automotivo', '{"carros usados","revenda"}'::text[], 'QUOTE'),
  ('motos', 'Motos', 'Automotivo', '{"concessionária de motos"}'::text[], 'QUOTE'),
  ('oficinas-mecanicas', 'Oficinas mecânicas', 'Automotivo', '{"mecânico"}'::text[], 'QUOTE'),
  ('funilaria-e-pintura', 'Funilaria e pintura', 'Automotivo', '{"martelinho"}'::text[], 'QUOTE'),
  ('estetica-automotiva', 'Estética automotiva', 'Automotivo', '{"polimento","vitrificação"}'::text[], 'QUOTE'),
  ('pneus-e-rodas', 'Pneus e rodas', 'Automotivo', '{"pneus"}'::text[], 'QUOTE'),
  ('blindagem', 'Blindagem', 'Automotivo', '{"blindados"}'::text[], 'QUOTE'),
  ('locadoras-de-veiculos', 'Locadoras de veículos', 'Automotivo', '{"aluguel de carro"}'::text[], 'QUOTE'),
  ('protecao-veicular', 'Proteção veicular', 'Automotivo', '{"rastreador"}'::text[], 'QUOTE'),
  ('escolas-particulares', 'Escolas particulares', 'Educação', '{"colégio","matrícula"}'::text[], 'MEETING'),
  ('educacao-infantil', 'Educação infantil', 'Educação', '{"creche","berçário"}'::text[], 'MEETING'),
  ('cursos-profissionalizantes', 'Cursos profissionalizantes', 'Educação', '{"curso técnico"}'::text[], 'MEETING'),
  ('cursos-de-idiomas', 'Cursos de idiomas', 'Educação', '{"inglês"}'::text[], 'MEETING'),
  ('faculdades-e-pos-graduacao', 'Faculdades e pós-graduação', 'Educação', '{"graduação","EAD"}'::text[], 'MEETING'),
  ('cursos-preparatorios', 'Cursos preparatórios', 'Educação', '{"concurso","vestibular"}'::text[], 'MEETING'),
  ('autoescolas', 'Autoescolas', 'Educação', '{"CNH"}'::text[], 'MEETING'),
  ('cursos-livres', 'Cursos livres', 'Educação', '{"workshop"}'::text[], 'MEETING'),
  ('hoteis', 'Hotéis', 'Turismo, lazer e alimentação', '{"hotelaria"}'::text[], 'RETAIL'),
  ('pousadas', 'Pousadas', 'Turismo, lazer e alimentação', '{"pousada"}'::text[], 'RETAIL'),
  ('agencias-de-turismo', 'Agências de turismo', 'Turismo, lazer e alimentação', '{"viagens","turismo"}'::text[], 'RETAIL'),
  ('parques-e-atracoes', 'Parques e atrações', 'Turismo, lazer e alimentação', '{"parque"}'::text[], 'RETAIL'),
  ('buffets-e-casas-de-festa', 'Buffets e casas de festa', 'Turismo, lazer e alimentação', '{"casamento","aniversário"}'::text[], 'RETAIL'),
  ('fotografia-e-filmagem', 'Fotografia e filmagem', 'Turismo, lazer e alimentação', '{"fotógrafo"}'::text[], 'RETAIL'),
  ('restaurantes', 'Restaurantes', 'Turismo, lazer e alimentação', '{"restaurante"}'::text[], 'RETAIL'),
  ('delivery-de-alimentacao', 'Delivery de alimentação', 'Turismo, lazer e alimentação', '{"delivery","pizzaria","hamburgueria"}'::text[], 'RETAIL'),
  ('academias', 'Academias', 'Turismo, lazer e alimentação', '{"academia","crossfit"}'::text[], 'RETAIL'),
  ('estudios-de-pilates-e-danca', 'Estúdios de pilates e dança', 'Turismo, lazer e alimentação', '{"pilates"}'::text[], 'RETAIL'),
  ('organizacao-de-casamentos', 'Organização de casamentos', 'Turismo, lazer e alimentação', '{"cerimonial"}'::text[], 'RETAIL')
) as v(slug, name, category, synonyms, funnel)
on conflict do nothing;
