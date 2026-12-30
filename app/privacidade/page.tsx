import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";

// Página pública (sem sessão): liberada em lib/public-forms/host-routing.ts.
// O texto descreve as práticas reais do sistema — ao mudar uma integração ou o
// tratamento de dados, revise aqui e atualize a data.
const URL = "https://os.qarvon.com/privacidade";
const EMAIL = "jhanry@qarvon.com";
const UPDATED = "30 de dezembro de 2026";
const DESCRIPTION =
  "Como a Qarvon trata dados pessoais no Qarvon OS: LGPD, integrações com Meta e WhatsApp, retenção, exclusão e direitos dos titulares.";

export const metadata: Metadata = {
  title: "Política de Privacidade — Qarvon",
  description: DESCRIPTION,
  alternates: { canonical: URL },
  robots: { index: true, follow: true },
  openGraph: { title: "Política de Privacidade — Qarvon", description: DESCRIPTION, url: URL, siteName: "Qarvon", locale: "pt_BR", type: "article" },
};

// O Cloudflare troca e-mails por "[email protected]" para quem não executa
// JavaScript (inclusive o rastreador da Meta); os comentários email_off desativam
// isso. Só constantes entram neste HTML.
const Mail = () => (
  <span
    dangerouslySetInnerHTML={{
      __html: `<!--email_off--><a class="font-medium text-accent-strong underline underline-offset-2" href="mailto:${EMAIL}">${EMAIL}</a><!--/email_off-->`,
    }}
  />
);

const List = ({ items }: { items: ReactNode[] }) => (
  <ul className="list-disc space-y-1.5 pl-5 marker:text-accent-hover">
    {items.map((item, i) => (
      <li key={i}>{item}</li>
    ))}
  </ul>
);

const SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "identificacao",
    title: "Identificação da Qarvon e papéis no tratamento",
    body: (
      <>
        <p>
          A Qarvon Media (“Qarvon”) presta serviços de tráfego pago, social media, produção audiovisual e gestão comercial. O Qarvon OS é o
          sistema que usamos para operar esses serviços. Ele é acessado pela nossa equipe autorizada; formulários, calculadora e páginas de
          agendamento ligados a ele são acessados pelo público. Contato: <Mail />.
        </p>
        <p><strong>Qarvon como controladora:</strong> decidimos sobre o tratamento dos dados da nossa equipe, dos nossos potenciais clientes e clientes, e de quem preenche formulários, simulações ou agendamentos da própria Qarvon.</p>
        <p><strong>Qarvon como operadora:</strong> quando tratamos, em nome e por instrução de um cliente, dados das contas dele ou de pessoas que se relacionam com ele (contatos captados em campanhas, eventos de conversão, mensagens), o cliente é o controlador. Pedidos sobre esses dados podem ser feitos ao cliente; se chegarem a nós, encaminhamos e apoiamos o atendimento.</p>
      </>
    ),
  },
  {
    id: "dados",
    title: "Dados pessoais coletados",
    body: (
      <>
        <List items={[
          "Equipe: nome, e-mail, perfil de acesso, registros de ações no sistema e, se ativadas, as inscrições do navegador para notificações.",
          "Contatos comerciais e clientes: nome, empresa, telefone ou WhatsApp, e-mail, Instagram, histórico de atendimento, propostas, contratos (inclusive CPF ou CNPJ e endereço, quando informados) e registros financeiros da prestação de serviço.",
          "Formulários, calculadora e agendamento: respostas e dados de contato informados, data e horário escolhidos e preferência sobre comunicações promocionais. O preenchimento parcial de um formulário também pode ser registrado.",
          "Origem do acesso: parâmetros de campanha (UTM), identificadores de clique como fbclid, cookies do Meta Pixel (_fbp e _fbc) e informações do navegador.",
          "Registros técnicos: o endereço IP é usado para limitar abusos nas páginas públicas e pode constar em registros do servidor.",
        ]} />
        <p><strong>Cookies e armazenamento no navegador:</strong> usamos cookies de sessão para o login da equipe; armazenamento local para retomar um formulário e lembrar sua preferência de comunicação; e, quando o formulário tem um Meta Pixel configurado, os cookies e o script da Meta. Você pode apagá-los ou bloqueá-los no navegador, o que pode afetar o funcionamento.</p>
        <p>O Qarvon OS não é destinado a crianças e não solicita dados pessoais sensíveis. Pedimos que não sejam informados em campos de texto livre.</p>
      </>
    ),
  },
  {
    id: "finalidades",
    title: "Finalidades e bases legais",
    body: (
      <List items={[
        "Responder a pedidos, avaliar necessidades, enviar propostas e agendar reuniões: procedimentos preliminares a contrato, a pedido do titular (art. 7º, V, da LGPD).",
        "Prestar os serviços contratados, gerir produção, agenda, contratos e cobranças: execução de contrato (art. 7º, V).",
        "Cumprir obrigações fiscais, contábeis e legais: obrigação legal ou regulatória (art. 7º, II).",
        "Proteger o sistema, prevenir abusos, auditar ações e acompanhar o desempenho da operação: legítimo interesse (art. 7º, IX).",
        "Enviar comunicações promocionais: consentimento (art. 7º, I). Para cookies e medição de publicidade, consentimento ou legítimo interesse, conforme o caso.",
        "Exercer direitos em processos judiciais, administrativos ou arbitrais (art. 7º, VI).",
      ]} />
    ),
  },
  {
    id: "meta",
    title: "Integração com Facebook e Meta Marketing API",
    body: (
      <>
        <p>Com autorização do titular da conta, o Qarvon OS usa a Meta Marketing API para consultar contas de anúncios, campanhas e métricas de desempenho (como investimento, alcance, cliques e conversões) e apresentá-las nos relatórios e painéis da operação. Os tokens de acesso ficam no servidor, armazenados de forma cifrada.</p>
        <p>Quando configurados, o Meta Pixel e a Conversions API informam à Meta eventos como envio de formulário, qualificação, agendamento ou compra. Pelo servidor, telefone e e-mail são enviados com hash SHA-256, junto dos identificadores de clique (fbp e fbc) e, nas compras, do valor. As respostas do formulário não são enviadas pela Conversions API.</p>
        <p>Usamos os dados obtidos da Meta apenas para as finalidades autorizadas, em conformidade com os Termos da Plataforma da Meta. Não os vendemos nem os usamos para criar perfis para terceiros. A Meta trata dados também segundo as próprias políticas.</p>
      </>
    ),
  },
  {
    id: "whatsapp",
    title: "Integração com a API oficial do WhatsApp Business",
    body: (
      <>
        <p><strong>Situação atual: em homologação.</strong> A integração com a WhatsApp Cloud API, oficial da Meta, ainda não está disponível em produção para clientes. Os testes são feitos com número e conta de teste da Meta e destinatários autorizados.</p>
        <p>As funções em homologação são: consultar a conta e o número do WhatsApp Business, listar e criar modelos de mensagem (templates), enviar mensagens a partir de templates aprovados e registrar o resultado do envio. O recebimento de mensagens e o cadastro automatizado de contas de clientes (Embedded Signup) não estão implementados.</p>
      </>
    ),
  },
  {
    id: "mensagens",
    title: "Contatos, mensagens, templates e informações comerciais",
    body: (
      <>
        <p>No envio pela API do WhatsApp, são tratados o número do destinatário, o template e seus parâmetros, o identificador da mensagem, o resultado informado pela Meta, a data e o usuário responsável. Esses dados são transmitidos à Meta para que a mensagem seja entregue.</p>
        <p>Contatos e informações comerciais ficam no CRM e são vistos apenas por pessoas autorizadas. Quando pertencem à base de um cliente, são usados somente para o serviço contratado, sob as instruções dele, e não são compartilhados com outros clientes.</p>
      </>
    ),
  },
  {
    id: "autorizacoes",
    title: "Autorizações de acesso a contas empresariais dos clientes",
    body: (
      <p>O acesso a contas de anúncios, ativos de negócios, contas do WhatsApp Business ou agendas depende de autorização de quem tem poderes sobre elas, concedida por convite, permissão no gerenciador da plataforma ou login autorizado (como o do Google Agenda, para consultar disponibilidade e criar, alterar ou cancelar eventos). O acesso se limita ao necessário para o serviço e pode ser revogado a qualquer momento.</p>
    ),
  },
  {
    id: "consentimento",
    title: "Consentimento e descadastramento de comunicações",
    body: (
      <>
        <p>Onde oferecemos comunicações promocionais, a opção é separada e facultativa; recusá-la não impede o atendimento. Mensagens sobre um serviço ou agendamento solicitado não são promocionais.</p>
        <p>Para deixar de receber comunicações, responda pelo mesmo canal ou escreva para <Mail />. O descadastramento é tratado por nossa equipe; ainda não há processamento automático de respostas recebidas pelo WhatsApp.</p>
        <p>Quando o cliente é o controlador, cabe a ele obter o consentimento (opt-in) exigido pela lei e pela Política de Mensagens do WhatsApp Business.</p>
      </>
    ),
  },
  {
    id: "compartilhamento",
    title: "Compartilhamento com fornecedores tecnológicos",
    body: (
      <>
        <p>Compartilhamos dados apenas na medida necessária com:</p>
        <List items={[
          "Meta (Facebook, Instagram e WhatsApp): métricas, eventos de conversão e envio de mensagens.",
          "Google: integração com o Google Agenda e Google Meet.",
          "Provedores de hospedagem, banco de dados e infraestrutura que mantêm o sistema.",
          "Serviços de notificação dos navegadores e, quando ativado, um provedor de envio de e-mails transacionais.",
          "Autoridades públicas, quando houver obrigação legal ou ordem válida.",
        ]} />
        <p>Alguns fornecedores podem tratar dados fora do Brasil; nesses casos, a transferência internacional deve observar a LGPD. Não vendemos dados pessoais.</p>
      </>
    ),
  },
  {
    id: "seguranca",
    title: "Segurança e armazenamento",
    body: (
      <>
        <p>Entre as medidas adotadas estão: conexão HTTPS, acesso com autenticação e perfis de permissão, isolamento de dados por organização no banco de dados, cifragem dos tokens da Meta Marketing API e do Google Agenda, chaves mantidas no servidor e registro de ações sensíveis.</p>
        <p>Nenhum sistema é totalmente imune a incidentes. Em caso de incidente que possa causar risco ou dano relevante, faremos as comunicações exigidas pela LGPD.</p>
      </>
    ),
  },
  {
    id: "retencao",
    title: "Retenção e exclusão",
    body: (
      <>
        <p>Mantemos os dados pelo tempo necessário às finalidades desta política, à relação com o titular ou cliente e às obrigações legais. Não há hoje um prazo único de exclusão automática para todos os registros. O progresso de um formulário salvo no seu navegador expira em 24 horas.</p>
        <p>Atendido um pedido de exclusão, os dados são apagados ou anonimizados, salvo o que precise ser conservado por obrigação legal, para exercício de direitos ou em registros de auditoria.</p>
      </>
    ),
  },
  {
    id: "direitos",
    title: "Direitos dos titulares (LGPD)",
    body: (
      <>
        <p>Nos termos do art. 18 da Lei nº 13.709/2018, você pode solicitar:</p>
        <List items={[
          "confirmação do tratamento e acesso aos dados;",
          "correção de dados incompletos, inexatos ou desatualizados;",
          "anonimização, bloqueio ou eliminação de dados desnecessários, excessivos ou tratados em desconformidade;",
          "portabilidade, conforme a regulamentação;",
          "eliminação dos dados tratados com consentimento;",
          "informação sobre com quem compartilhamos os dados;",
          "informação sobre a possibilidade de não consentir e suas consequências;",
          "revogação do consentimento e oposição a tratamento irregular.",
        ]} />
        <p>Você também pode apresentar reclamação à Autoridade Nacional de Proteção de Dados (ANPD).</p>
      </>
    ),
  },
  {
    id: "exclusao",
    title: "Exclusão de dados e revogação de acessos",
    body: (
      <>
        <p>Para excluir seus dados, envie um e-mail para <Mail /> com o assunto “Exclusão de dados”, informando seu nome e o telefone ou e-mail usado no contato. Podemos pedir uma confirmação de identidade antes de atender. Informaremos o resultado ou o motivo de eventual conservação.</p>
        <p>Para revogar acessos a contas empresariais:</p>
        <List items={[
          "Meta: remova o aplicativo, o parceiro ou o usuário nas configurações do seu Gerenciador de Negócios, ou em “Integrações comerciais” no Facebook.",
          "Google: remova o acesso em myaccount.google.com/permissions.",
          "Você também pode pedir a revogação pelo e-mail acima, inclusive a exclusão dos tokens armazenados.",
        ]} />
        <p>A revogação interrompe novas coletas; para apagar o que já foi registrado, solicite também a exclusão.</p>
      </>
    ),
  },
  {
    id: "atualizacoes",
    title: "Atualizações desta política",
    body: <p>Podemos atualizar esta política quando o sistema, as integrações ou a legislação mudarem. A versão vigente fica sempre nesta página, com a data da última atualização. Mudanças relevantes serão comunicadas pelos canais disponíveis.</p>,
  },
  {
    id: "contato",
    title: "Canal de contato",
    body: <p>Dúvidas, solicitações de titulares e assuntos de privacidade: <Mail />.</p>,
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-full bg-background text-foreground">
      <header className="bg-graphite">
        <div className="mx-auto flex max-w-3xl items-center px-5 py-5">
          <Image src="/brand/qarvon-logo.png" alt="Qarvon" width={96} height={48} className="h-12 w-auto" priority unoptimized />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Política de Privacidade</h1>
        <p className="mt-2 text-sm text-foreground-secondary">Qarvon OS · Última atualização: {UPDATED}</p>
        <p className="mt-6 leading-7 text-foreground-secondary">
          Esta política explica como a Qarvon trata dados pessoais no Qarvon OS e nas páginas públicas ligadas a ele, de acordo com a Lei
          Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
        </p>

        <nav aria-label="Sumário" className="mt-8 rounded-lg border border-border bg-surface p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground-secondary">Sumário</p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm sm:columns-2 sm:gap-10">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a className="hover:text-accent-strong hover:underline" href={`#${s.id}`}>{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>

        {SECTIONS.map((s, i) => (
          <section key={s.id} id={s.id} className="mt-10 scroll-mt-6">
            <h2 className="text-xl font-semibold tracking-tight">{i + 1}. {s.title}</h2>
            <div className="mt-3 space-y-3 leading-7 text-foreground-secondary [&_strong]:text-foreground">{s.body}</div>
          </section>
        ))}
      </main>

      <footer className="border-t border-border">
        <p className="mx-auto max-w-3xl px-5 py-6 text-sm text-foreground-secondary">Qarvon Media · <Mail /></p>
      </footer>
    </div>
  );
}
