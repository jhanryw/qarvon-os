-- Modelos iniciais de contrato (Fase 6), a partir da estrutura e redação
-- já em uso pela Qarvon em contratos reais de prestação de serviços de
-- marketing e publicidade digital. Nenhum dado de cliente (razão social,
-- CNPJ, valor, data, prazo) é gravado aqui — todo dado variável é
-- placeholder {{...}}, preenchido por contrato na hora de gerar a minuta
-- (lib/contracts). "JOBS EMPREENDIMENTOS" e o foro de Natal/RN são dados
-- da própria Qarvon (CONTRATADA), não de cliente, e por isso ficam fixos
-- no texto da cláusula — mesmo raciocínio de não duplicar como campo
-- variável algo que nunca muda entre contratos.
insert into public.contract_templates (organization_id, name, description, active)
select id, template_name, template_description, true
from public.organizations
cross join (
  values
    (
      'Social media',
      'Gestão de redes sociais: planejamento, produção e publicação de conteúdo.'
    ),
    (
      'Tráfego pago',
      'Gestão de campanhas de tráfego pago (Meta Ads, Google Ads).'
    ),
    (
      'Social media + Tráfego pago',
      'Modelo combinado: gestão de redes sociais e de campanhas de tráfego pago.'
    )
) as seed (template_name, template_description)
on conflict (organization_id, name) do nothing;

-- Cláusulas comuns aos três modelos (obrigações, pagamento, rescisão,
-- prazo, confidencialidade, foro, disposições gerais, assinatura) — texto
-- idêntico, só "DO OBJETO" varia por modelo (inserido depois, por modelo).
with common_sections (position, heading, body) as (
  values
    (10, 'DAS PARTES', e'CONTRATANTE: {{contratante_razao_social}}, inscrita no CNPJ sob o nº {{contratante_cnpj}}, doravante denominada CONTRATANTE.\n\nCONTRATADA: JOBS EMPREENDIMENTOS, doravante denominada CONTRATADA.'),
    (30, 'DAS OBRIGAÇÕES DAS PARTES', e'A CONTRATADA se obriga a prestar os serviços descritos na cláusula do objeto com zelo e boas práticas de mercado, mantendo a CONTRATANTE informada sobre o andamento dos trabalhos.\n\nA CONTRATANTE se obriga a fornecer, em tempo razoável, as informações, materiais e aprovações necessárias à execução dos serviços, bem como efetuar os pagamentos nas condições e prazos acordados.\n\nO canal oficial de comunicação entre as partes é o WhatsApp informado por cada parte. Materiais e pautas enviados pela CONTRATADA e não aprovados ou contestados pela CONTRATANTE no prazo de 24 (vinte e quatro) horas serão considerados tacitamente aprovados.\n\nA CONTRATADA não garante resultados específicos (número de vendas, seguidores, leads ou posição em buscadores), por dependerem de fatores fora de seu controle, incluindo decisões de plataformas de terceiros (Meta, Google e afins).'),
    (40, 'DO PAGAMENTO', e'Pelos serviços prestados, a CONTRATANTE pagará à CONTRATADA o valor de {{valor_mensal_extenso}} ({{valor_mensal}}), com vencimento todo dia {{dia_vencimento}} de cada mês, {{forma_pagamento}}.\n\nOs custos de mídia (verba de anúncios) e demais despesas de terceiros necessárias à execução dos serviços não estão incluídos no valor acima e são de responsabilidade da CONTRATANTE, salvo disposição em contrário.\n\nO atraso no pagamento não será interpretado como renúncia da CONTRATADA a exigir o cumprimento da obrigação, nem gera novação.\n\nTributos incidentes sobre os serviços prestados são de responsabilidade de cada parte, conforme a legislação aplicável.'),
    (50, 'DA RESCISÃO CONTRATUAL', e'O presente contrato poderá ser rescindido por qualquer das partes, mediante aviso prévio por escrito de {{aviso_rescisao_dias}} dias.\n\n{{clausula_multa_rescisoria}}\n\nEm caso de rescisão, serão devidos os valores proporcionais aos serviços já prestados até a data de encerramento.'),
    (60, 'DO PRAZO', e'O presente contrato tem início em {{data_inicio}} e vigência de {{prazo_meses}} meses, com término previsto em {{data_fim}}.\n\n{{clausula_renovacao}}'),
    (70, 'DA CONFIDENCIALIDADE', e'As partes se obrigam a manter sigilo sobre informações estratégicas, financeiras e operacionais da outra parte às quais tenham acesso em razão deste contrato, não as divulgando a terceiros sem autorização prévia e por escrito.'),
    (80, 'DO FORO', e'As partes eleger o foro da Comarca de Natal/RN para dirimir quaisquer controvérsias decorrentes deste contrato, com renúncia a qualquer outro, por mais privilegiado que seja.'),
    (90, 'DAS DISPOSIÇÕES GERAIS', e'A tolerância de uma parte quanto ao descumprimento de qualquer cláusula por parte da outra não implica renúncia ou alteração do que foi pactuado, podendo a parte tolerante exigir o cumprimento a qualquer tempo.\n\nSe qualquer cláusula deste contrato for considerada nula ou inexequível, as demais permanecerão em pleno vigor.'),
    (100, 'DA ASSINATURA', e'E por estarem de acordo, as partes firmam o presente instrumento.\n\n{{cidade_assinatura}}, {{data_assinatura}}.\n\n\nCONTRATADA\nJOBS EMPREENDIMENTOS\n\n\nCONTRATANTE\n{{contratante_razao_social}}')
)
insert into public.contract_template_sections (organization_id, template_id, position, heading, body)
select t.organization_id, t.id, c.position, c.heading, c.body
from public.contract_templates t
cross join common_sections c
on conflict (template_id, position) do nothing;

-- "DO OBJETO" varia por modelo — inserido em position 20, antes das
-- obrigações, com o escopo típico de cada linha de serviço.
insert into public.contract_template_sections (organization_id, template_id, position, heading, body)
select t.organization_id, t.id, 20, 'DO OBJETO',
  case t.name
    when 'Social media' then
      e'O presente contrato tem por objeto a prestação, pela CONTRATADA, de serviços de gestão de redes sociais para a CONTRATANTE, compreendendo:\n\n- Planejamento de conteúdo (calendário editorial);\n- Produção e edição de peças gráficas e/ou audiovisuais para publicação;\n- Publicação e gestão das redes sociais definidas entre as partes;\n- Acompanhamento de métricas de desempenho das publicações.\n\nNão estão incluídos neste objeto serviços de gestão de tráfego pago (anúncios patrocinados), salvo se contratados em instrumento apartado.'
    when 'Tráfego pago' then
      e'O presente contrato tem por objeto a prestação, pela CONTRATADA, de serviços de gestão de campanhas de tráfego pago para a CONTRATANTE, compreendendo:\n\n- Planejamento e configuração de campanhas em plataformas de anúncios (ex.: Meta Ads, Google Ads);\n- Criação de criativos e textos para os anúncios;\n- Otimização e acompanhamento de desempenho das campanhas em veiculação;\n- Relatórios periódicos de resultado.\n\nNão estão incluídos neste objeto serviços de produção de conteúdo orgânico ou gestão de redes sociais, salvo se contratados em instrumento apartado.'
    else
      e'O presente contrato tem por objeto a prestação, pela CONTRATADA, de serviços combinados de gestão de redes sociais e de campanhas de tráfego pago para a CONTRATANTE, compreendendo:\n\n- Planejamento de conteúdo (calendário editorial), produção e publicação em redes sociais;\n- Planejamento, configuração e otimização de campanhas de tráfego pago (ex.: Meta Ads, Google Ads);\n- Relatórios periódicos de desempenho de ambas as frentes.'
  end
from public.contract_templates t
on conflict (template_id, position) do nothing;
