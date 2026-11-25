# Autenticação e autorização · Design

> 25/11/2026 · status: **aprovado em 25/11/2026** · fase: documentação (implementação vem depois).
> Decidido com Claudio Soares em sessão de brainstorming. Regras de produto de origem: [`docs/produto.md`](../../produto.md).
> Marcações **[decisão do Claude]** são escolhas que não foram discutidas: revise ao ler.
> **Revisão 25/11/2026 (tarde):** fecha as lacunas levantadas no Paper (seção 7.7) e acrescenta **login com
> código por e-mail** (7.4) e **verificação em duas etapas** (7.6), pedidos pelo Claudio. O plano de implementação
> de 25/11 ainda não cobre estas adições.

## 1. Intenção

O Capricorn tem várias pessoas por empresa (Dono, Admin, Membro), dois clientes (computador e celular) e
agentes de IA que agem em projetos com permissões por rank. Hoje o `apps/api` não tem usuário, banco nem
login. Este documento define:

- **Autenticação**: como uma pessoa entra (e-mail e senha ou código por e-mail no computador; celular pareado por
  QR code), a verificação em duas etapas opcional (app autenticador) e como as sessões vivem (access token +
  refresh token rotativo).
- **Autorização**: um único pacote de regras, com CASL, que responde "pode / não pode" para **pessoas** e
  **agentes**, igual na API, no computador e no celular.
- **Persistência**: Postgres + Prisma num pacote próprio.

Tudo em pacotes importáveis do monorepo (`@capricorn/*`), seguindo a arquitetura hexagonal que o `apps/api` já
usa.

## 2. Objetivos, não objetivos e antiobjetivos

**Objetivos**

- Cadastro, confirmação de e-mail, login, saída, esqueci a senha, troca de senha.
- **Entrar com código por e-mail**, como alternativa à senha no computador.
- **Verificação em duas etapas** com app autenticador (TOTP) e códigos de recuperação, opcional por pessoa.
- Convite de pessoas para a empresa com papel e projetos.
- Pareamento do celular por QR code, sem senha no celular.
- Sessão por aparelho, listável e revogável.
- Regras de pessoas (papel + projetos) e de agentes (rank + restrição do projeto + exceções) no mesmo pacote.
- Registro no Histórico de todo evento de segurança e de toda decisão de permissão que muda algo.

**Não objetivos (fora da v1)**

- Login com Google/GitHub, passkey, SSO. As tabelas devem deixar espaço, mas nada é construído.
- 2FA por SMS ou por e-mail; empresa exigir 2FA de todo mundo; recuperar conta sem nenhum fator (suporte
  manual).
- Cliente web.
- Cálculo da nota e do rank dos agentes (este design só **lê** o rank).
- **Ligar as regras dos agentes ao fluxo real de tarefas.** Entrega só o pacote `@capricorn/authz` com
  `decideAgentAction` testado. O `/tasks` continua decidindo aprovação por `risk-policy.ts`; mapear ferramenta do
  Claude → `AgentAction`, ligar tarefa a empresa/projeto/agente e gravar pedidos em Sua vez fica para outro design.
- Telas e armazenamento de token nos clientes (Electron e React Native). Este design define o contrato da API e o
  pacote de regras que eles importam; a implementação nos apps vem com cada app.
- Cobrança (só a regra "só Dono mexe em cobrança").

**Antiobjetivos (falha mesmo se funcionar)**

- Papel dentro do JWT: uma mudança de papel ou de projeto que demore até 15 min para valer.
- Revelar se um e-mail tem conta (login, esqueci a senha, cadastro).
- Agente conseguir mais do que o rank permite por causa de configuração de projeto.
- Celular digitando senha.
- Token guardado em `localStorage` ou em arquivo de texto.
- Regras de permissão duplicadas entre API e clientes.

## 3. Restrições

- **Onde roda:** a API de autenticação e o Postgres ficam num **servidor central na nuvem**; computador e celular
  são clientes dele (necessário para várias pessoas e para aprovar com o computador desligado). O `api=` do QR é a
  URL pública desse servidor. **[decisão do Claude]** v1 com **uma instância**: limites de tentativa em memória
  (`@fastify/rate-limit`); ao escalar, trocar o store por Redis sem mudar as regras. `trustProxy` configurado
  para o IP real atrás do proxy. Onde o executor de agentes passa a rodar fica fora deste design.

- Node ≥ 24, ESM (`"type": "module"`), TypeScript 6, npm workspaces, Turborepo (ler `docs/` do turbo instalado
  antes de mexer em `turbo.json`, conforme `AGENTS.md`).
- Arquitetura hexagonal: `adapters → application → domain`, barrada por ESLint (`no-restricted-imports`).
- Cobertura de 100% nos pacotes, com specs ao lado do código (`*.spec.ts`), como no `apps/api`.
- Banco: **PostgreSQL** com **Prisma** (usar a versão atual; seguir a skill `prisma-orm-setup` na implementação).
- Regras: **CASL** (`@casl/ability`).
- Senha: **bcryptjs**. JWT: **jsonwebtoken**. (Escolha do Claudio.)
- TOTP: **`otpauth`** (RFC 6238, SHA-1, 6 dígitos, passo de 30 s) **[decisão do Claude]**. O segredo fica no banco
  cifrado com AES-256-GCM (`node:crypto`), chave `TOTP_ENCRYPTION_KEY` de 32 bytes.
- Clientes: **Electron** (computador) e **React Native** (celular). `@capricorn/authz` roda nos dois e na API:
  ESM, sem APIs do Node, banco ou HTTP, compatível com Hermes.
- E-mail: pacote **`@capricorn/mailer`**. Produção com **Resend**; desenvolvimento com **Nodemailer + Ethereal**.
- Textos e documentos em pt-BR; nomes no código em inglês.

## 4. Abordagens consideradas

| Abordagem                                                                | Troca                                                                                                                                                                                                                                                    | Resultado     |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **A. Biblioteca pronta (Better Auth)** dentro de `@capricorn/auth`       | Menos código de segurança nosso. Mas o modelo é sessão por cookie, e QR, rotação com janela de graça, detecção de reuso e regras por requisição viram remendos; as tabelas seguem o formato da biblioteca; difícil manter hexagonal + 100% de cobertura. | Descartada    |
| **B. Feito por nós, em pacotes**, com bibliotecas só nas peças sensíveis | Mais código e testes; a correção do fluxo é nossa (compensar com revisão OWASP). Em troca, cada cenário vira caso de uso testado, as tabelas são nossas e encaixa no padrão do repo.                                                                     | **Escolhida** |
| **C. Serviço hospedado** (Clerk, Supabase Auth, Auth0)                   | Tira usuários do Postgres/Prisma próprio, QR vira gambiarra, dependência externa no login.                                                                                                                                                               | Descartada    |

**Por que B:** os cenários aprovados (QR, rotação com graça, regras montadas do banco a cada requisição, agentes
no mesmo motor) são específicos demais para uma biblioteca, e o repositório já trabalha em portas e casos de uso.

## 5. Pacotes

```
packages/
  authz/      @capricorn/authz     Regras CASL de pessoas e agentes. Puro.
                                   Depende só de @casl/ability.
  auth/       @capricorn/auth      Domínio + casos de uso + portas de autenticação.
                                   Entrada extra @capricorn/auth/node com os adapters
                                   bcryptjs, jsonwebtoken e crypto do Node.
  database/   @capricorn/database  prisma/schema.prisma, migrations, client e
                                   repositórios Prisma que implementam as portas
                                   de @capricorn/auth.
  mailer/     @capricorn/mailer    Envio de e-mail genérico: interface Mailer,
                                   transportes Resend (produção), Nodemailer +
                                   Ethereal (desenvolvimento) e em memória (testes),
                                   e os modelos de e-mail.
apps/api                           Rotas Fastify /auth/* e /companies/*, plugin que
                                   autentica e monta a "ability" por requisição,
                                   adapter AuthEmailSender → Mailer,
                                   composition root (container).
```

**Dependências permitidas**

```
apps/api ──► @capricorn/auth, @capricorn/auth/node, @capricorn/authz, @capricorn/database, @capricorn/mailer
@capricorn/database ──► @capricorn/auth (só tipos das portas), @prisma/client
@capricorn/auth ──► @capricorn/authz (tipos de papel), nada de Prisma/Fastify/e-mail
@capricorn/authz ──► @casl/ability
@capricorn/mailer ──► resend, nodemailer (não conhece auth)
apps Electron / React Native ──► @capricorn/authz (esconder/mostrar ações na tela)
```

`@capricorn/mailer` é genérico e não depende de `@capricorn/auth`. A porta `AuthEmailSender` (métodos
`sendEmailVerification`, `sendPasswordReset`, `sendPasswordChanged`, `sendAccountAlreadyExists`, `sendInvite`,
`sendDevicePaired`, `sendLoginCode`, `sendTwoFactorEnabled`, `sendTwoFactorDisabled`, `sendRecoveryCodeUsed`) é de
`@capricorn/auth`; o adapter que a implementa usando o `Mailer` fica no `apps/api`.

### 5.1 `@capricorn/mailer`

```ts
interface Mailer {
  send(message: {
    to: string
    template: TemplateName
    data: TemplateData
  }): Promise<{ id: string; previewUrl?: string }>
}
```

| Ambiente      | Transporte                    | Comportamento                                                                                                                             |
| ------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `production`  | `ResendTransport`             | `RESEND_API_KEY` e `EMAIL_FROM` obrigatórios; falha na subida se faltarem.                                                                |
| `development` | `NodemailerEtherealTransport` | Usa `ETHEREAL_USER`/`ETHEREAL_PASS` se houver; senão cria conta com `nodemailer.createTestAccount()`. Loga a `previewUrl` de cada e-mail. |
| `test`        | `InMemoryTransport`           | Guarda as mensagens para os specs lerem.                                                                                                  |

Escolha por `MAIL_TRANSPORT` (`resend` \| `ethereal` \| `memory`), com padrão pelo `NODE_ENV`. Modelos
(assunto + HTML + texto puro) ficam no pacote, em pt-BR: confirmar e-mail, redefinir senha, senha alterada,
você já tem conta, convite, celular pareado, código para entrar, duas etapas ativada, duas etapas desativada,
código de recuperação usado. Cada modelo tem versão que funciona em 375 px de largura. **[decisão do Claude ·
lacuna]** Modelos escritos com **React Email** (`@react-email/components`), renderizados para HTML e texto no
próprio pacote.

Cada pacote segue o molde de `packages/design-tokens`: `package.json` com `exports`, `tsconfig` estendendo
`@capricorn/typescript-config`, ESLint e Vitest compartilhados, tarefas `lint`, `check-types`, `test`, `test:cov`,
`build`.

## 6. Autorização (`@capricorn/authz`)

### 6.1 Sujeitos que pedem permissão

```ts
type PersonContext = {
  kind: 'person'
  userId: string
  companyId: string
  role: 'owner' | 'admin' | 'member'
  projectIds: readonly string[] // projetos de que é membro (irrelevante p/ owner/admin)
}

type AgentContext = {
  kind: 'agent'
  agentId: string
  companyId: string
  rank: 'recruit' | 'operator' | 'specialist' | 'elite' | 'legend'
  projectRestrictions: Record<projectId, AgentAction[]> // ações negadas por projeto p/ este rank
  exceptions: { projectId: string; action: AgentAction; grantedAtRank: Rank }[]
}
```

Funções exportadas:

- `defineAbilityForPerson(ctx): AppAbility`
- `defineAbilityForAgent(ctx): AppAbility`
- `decideAgentAction(ctx, action, projectId): 'allow' | 'ask'`: o agente **nunca** recebe "negado"; o que ele
  não pode vira pedido em **Sua vez**.
- Constantes: `ROLES`, `RANKS`, `RANK_ORDER`, `RANK_DEFAULT_ACTIONS`, `AGENT_ACTIONS`.

### 6.2 Regras das pessoas

| Ação · Sujeito                                      | Dono | Admin                          | Membro                         |
| --------------------------------------------------- | ---- | ------------------------------ | ------------------------------ |
| `manage Billing`                                    | ✔    | —                              | —                              |
| `read/update Company`                               | ✔    | read ✔, update ✔               | read ✔                         |
| `create/delete Project` **[decisão do Claude]**     | ✔    | ✔                              | —                              |
| `read Project`                                      | ✔    | ✔                              | só se `projectId ∈ projectIds` |
| `manage ProjectMember`                              | ✔    | ✔                              | —                              |
| `approve/reject Approval`                           | ✔    | ✔                              | só nos seus projetos           |
| `create/revoke Invite`                              | ✔    | ✔ (não convida Dono)           | —                              |
| `update/remove Membership`                          | ✔    | ✔ (não altera nem remove Dono) | —                              |
| `hire Agent`, `lock Rank`, `choose Legend`          | ✔    | ✔                              | —                              |
| `create/revoke PermissionException`                 | ✔    | ✔                              | —                              |
| `update ProjectRankRestriction`                     | ✔    | ✔                              | —                              |
| `update Budget` (empresa e squad)                   | ✔    | ✔                              | —                              |
| `read AuditLog` (Histórico)                         | ✔    | ✔                              | —                              |
| `read Membership` (lista de Pessoas)                | ✔    | ✔                              | ✔ só leitura **[lacuna]**      |
| `read ProjectRankRestriction / PermissionException` | ✔    | ✔                              | ✔ só leitura **[lacuna]**      |
| `update ModelRankTable`                             | ✔    | ✔                              | —                              |

Invariantes (checadas no caso de uso, não no CASL):

- A empresa tem **sempre pelo menos um Dono**. **[decisão do Claude]** Só um Dono promove alguém a Dono.
- Membro que sai de um projeto perde o acesso na próxima requisição.

### 6.3 Regras dos agentes

Ações (`AgentAction`): `read`, `edit`, `run_command`, `push`, `merge`, `plan`, `hire`.

Padrão cumulativo por rank:

| Rank         | Ganha                     |
| ------------ | ------------------------- |
| Recruta      | `read`                    |
| Operador     | + `edit`                  |
| Especialista | + `run_command`           |
| Elite        | + `push`                  |
| Lenda        | + `merge`, `plan`, `hire` |

Avaliação de `decideAgentAction(ctx, action, projectId)`:

1. `permitidas = RANK_DEFAULT_ACTIONS[rank] − projectRestrictions[projectId]` (a restrição só remove).
2. Se `action ∈ permitidas` → `allow`.
3. Se existe exceção ativa para `(projectId, action)` **e** `RANK_ORDER[rank] ≥ RANK_ORDER[grantedAtRank]` →
   `allow`.
4. Senão → `ask` (gera pedido em Sua vez).

Antes do passo 1: `hire` é **sempre** `ask` para qualquer agente, inclusive a Lenda (toda contratação da Capri
passa por aprovação). **[decisão do Claude]** `hire` não aceita exceção; `merge` e `plan` aceitam, como qualquer
outra ação acima do rank.

A exceção "cai sozinha se o agente perder rank" de duas formas: a regra 3 a ignora imediatamente, e o caso de uso
de rebaixamento (fora deste design) marca as exceções como revogadas com motivo `rank_dropped` e grava no
Histórico.

### 6.4 Uso nos clientes

Computador e celular recebem do `/me` o mesmo `PersonContext` e montam a ability localmente só para mostrar,
esconder ou travar ações na tela. **A API sempre decide de novo**; o cliente nunca é fonte de verdade.

### 6.5 Como ficou na implementação

- `@capricorn/authz` é um pacote puro (sem `node:*`, `Buffer`, `process`), com CASL 6. Não tem camadas, então
  fica sem a regra de camadas do ESLint; arquivos só de tipos saem da cobertura.
- Dono altera **e remove** outro Dono (o CASL não restringe); quem impede a empresa de ficar sem Dono é o caso
  de uso (`last_owner`, 409). A checagem é atômica no banco (`updateRoleUnlessLastOwner` /
  `removeUnlessLastOwner`: uma transação que trava com `SELECT … FOR UPDATE` os Donos da empresa); dois Donos
  se rebaixando ao mesmo tempo → só um consegue.
- Admin não convida Dono (a tabela 6.2 vence o esboço do plano): `cannot('create', 'Invite', { role: 'owner' })`.
- Membro sem projetos (`projectIds: []`) não lê projeto nem aprova nada; só lê Empresa, Pessoas e as
  permissões dos agentes.
- O `PersonContext` de cada requisição sai do vínculo lido no banco (7.5); os `projectIds` do convite só são
  aceitos se forem projetos da própria empresa (achado da revisão OWASP, ver 7.8).

## 7. Autenticação (`@capricorn/auth`)

### 7.1 Portas

| Porta                                                                                                                                                                                                                                                                                      | Adapter v1                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `PasswordHasher`                                                                                                                                                                                                                                                                           | `BcryptPasswordHasher` (bcryptjs, custo 12)                                                      |
| `AccessTokenSigner`                                                                                                                                                                                                                                                                        | `JwtAccessTokenSigner` (jsonwebtoken, HS256)                                                     |
| `SecureTokenGenerator`                                                                                                                                                                                                                                                                     | `crypto.randomBytes(32)` em base64url                                                            |
| `TokenDigest`                                                                                                                                                                                                                                                                              | SHA-256 (para tokens aleatórios de alta entropia)                                                |
| `UserRepository`, `SessionRepository`, `RefreshTokenRepository`, `VerificationTokenRepository`, `PairingCodeRepository`, `InviteRepository`, `MembershipRepository`, `CompanyRepository`, `LoginCodeRepository`, `TwoFactorRepository`, `RecoveryCodeRepository`, `MfaChallengeRepository` | Prisma (`@capricorn/database`)                                                                   |
| `OneTimeCodeGenerator`                                                                                                                                                                                                                                                                     | 6 dígitos com `crypto.randomInt` (código por e-mail)                                             |
| `CodeDigest`                                                                                                                                                                                                                                                                               | HMAC-SHA-256 com `CODE_PEPPER` (códigos curtos não podem ser só SHA-256)                         |
| `TotpVerifier`                                                                                                                                                                                                                                                                             | `otpauth`, janela ±1 passo                                                                       |
| `SecretCipher`                                                                                                                                                                                                                                                                             | AES-256-GCM com `TOTP_ENCRYPTION_KEY`                                                            |
| `AuthEmailSender`                                                                                                                                                                                                                                                                          | adapter no `apps/api` sobre `@capricorn/mailer`                                                  |
| `AuditLog`                                                                                                                                                                                                                                                                                 | Prisma                                                                                           |
| `Clock`, `IdGenerator`                                                                                                                                                                                                                                                                     | os já existentes no `apps/api` (mover para pacote compartilhado ou duplicar: decisão do builder) |

### 7.2 Senha

- Mínimo **12 caracteres**, máximo **72 bytes UTF-8** (o bcrypt ignora o que passa disso). Mensagem clara quando
  passar.
- bcryptjs com custo **12**.
- Login com e-mail inexistente compara contra um hash fictício para o tempo de resposta não revelar a conta.
- Cadastro com e-mail que já tem conta gasta um hash da senha, como o cadastro novo. Os e-mails de cadastro,
  esqueci a senha e código por e-mail saem em segundo plano (`BackgroundAuthEmailSender` no `apps/api`): a
  resposta não espera o provedor, e uma falha dele vira log (`[mail] falha em …`) em vez de 500 só para quem tem
  conta.
- E-mail normalizado: `trim` + minúsculas; único no banco.

### 7.3 Tokens

**Access token (JWT)**

- `jsonwebtoken`, **HS256**, segredo `JWT_ACCESS_SECRET` com ≥ 32 bytes (validado em `env.ts`).
- Claims: `sub` (userId), `sid` (sessionId), `iat`, `exp` (**15 min**), `iss: "capricorn-api"`,
  `aud: "capricorn-clients"`. **Sem papel, sem empresa.**
- Verificação com `algorithms: ['HS256']`, `issuer` e `audience` fixos.
- Toda requisição autenticada confere se a sessão `sid` existe e não foi revogada (consulta por chave primária).

**Refresh token**

- 32 bytes aleatórios, base64url, opaco. No banco só o SHA-256.
- Um por sessão; **rotação a cada uso**: o usado fica marcado (`usedAt`, `replacedById`).
- **Reuso** de um token já usado, fora da janela de graça → revoga a sessão inteira (`reason: refresh_reuse`) e
  grava no Histórico.
- **Janela de graça de 30 s**: token usado há menos de 30 s é aceito e emite **outro par novo** (não dá para
  devolver o mesmo par, porque só guardamos hashes), sem disparar o alarme.
  **[decisão de implementação]** O par da graça é **paralelo**: o refresh token novo não substitui o que o
  vencedor da corrida recebeu, então as duas cadeias valem até a próxima rotação de cada uma, a revogação da
  sessão ou o teto de 90 dias. Só um dos pedidos rotaciona o token (`markUsed` condicional no banco, atômico);
  o outro cai na graça. Custo aceito: quem repetir um refresh token roubado dentro de 30 s ganha uma cadeia
  paralela na mesma sessão (some com o logout, a revogação do aparelho ou a troca de senha).
- Expira por inatividade em **30 dias** (cada rotação empurra) e tem teto absoluto de **90 dias** desde a criação
  da sessão. Depois disso: computador pede login; celular pede novo QR.
- Armazenamento no cliente: Electron com `safeStorage` (Keychain / DPAPI); React Native com armazenamento seguro
  (Keychain / Keystore, ex.: `expo-secure-store` ou `react-native-keychain`). Nunca `localStorage` nem
  `AsyncStorage`. **Web (revisto):** o access fica só em memória; o refresh vai no cookie httpOnly `cap_refresh`
  que a API grava quando o pedido traz `Origin` liberada (`SameSite=Lax`, `Secure` em produção, `Path=/auth`)
  e não volta no corpo. `POST /auth/refresh` sem corpo lê esse cookie, só da origem do web (CSRF); o logout
  o apaga.

### 7.3.1 Links dos e-mails

**[decisão do Claude, revista]** Os links apontam para `APP_URL` (domínio próprio, HTTPS), direto nas
páginas do web: `/confirm-email`, `/reset-password` e `/invites` (com `?token=`) e, sem token, `/sign-in`
(e-mail "você já tem conta") e `/forgot-password` (mesmo e-mail, para quem esqueceu a senha). As páginas
escolhem o idioma (next-intl) e trocam o token chamando a API (só por `POST`). O mesmo domínio pode servir:

- `apple-app-site-association` e `assetlinks.json`, para o celular abrir o app direto (universal link / app link);
- uma página estática mínima que tenta `capricorn://<ação>?token=…` (abre o Electron ou o app) e, se nada abrir,
  mostra "Abra este link no computador ou no celular com o Capricorn instalado".

Nenhuma página web pede senha. O token só é trocado pela API, chamada a partir do app.

### 7.4 Fluxos e cenários

**Cadastro e primeira empresa**

1. `POST /auth/signup {name, email, password}` → cria `User` (não confirmado) e envia link de confirmação
   (24 h). Responde **sempre 202** sem tokens. Se o e-mail já existir: mesma resposta e um e-mail "você já tem
   conta" para o dono do endereço (não revela a conta). Em seguida o app chama `POST /auth/login` com os mesmos
   dados para abrir a sessão; para um e-mail já existente com outra senha, o login falha com o erro genérico.
   **[decisão do Claude, no plano]**: devolver tokens no cadastro revelaria quais e-mails já têm conta.
2. `POST /companies {name}` → numa transação, cria `Company`, `Membership(owner)` e o agente **Capri** com rank
   Lenda (`produto.md`: "A Capri já vem contratada como Diretoria"). Índice único parcial no banco garante no
   máximo um `LEGEND` por empresa.
3. `POST /auth/verify-email {token}` confirma. `POST /auth/verify-email/resend` reenvia (3/h).

**[decisão do Claude]** Sem e-mail confirmado a pessoa usa o app e cria a empresa, mas **não convida ninguém**
até confirmar.

**Login**

- `POST /auth/login {email, password, deviceName, deviceKind: "desktop"}` → nova `Session` + tokens.
- Erro sempre genérico: "E-mail ou senha incorretos".
- Limite: 5 tentativas / 15 min por par e-mail+IP; 20 / 15 min por IP. Excedeu → 429 com `Retry-After`.
- Celular não usa este endpoint (`deviceKind: "mobile"` é recusado).
- Se a pessoa tem duas etapas ligadas, a resposta não traz tokens: vem `200 {mfaRequired: true, challengeToken,
expiresIn: 300}` e o app pede o código do autenticador (ver 7.6).
- **[decisão do Claude · lacuna]** `deviceName` vem do sistema (nome do computador; no celular, "{modelo} de
  {primeiro nome}") e pode ser renomeado depois em Aparelhos.

**Entrar com código por e-mail**

Alternativa à senha, só no computador. A conta continua tendo senha.

| Cenário                                                  | Comportamento                                                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /auth/login/code/request {email}`                  | Sempre 202 com a mesma mensagem. Se a conta existe, envia código de **6 dígitos**, válido por **10 min**; pedido novo invalida o anterior. |
| Guardar o código                                         | Só o HMAC-SHA-256 com `CODE_PEPPER` (6 dígitos são fáceis de quebrar se vazar só o SHA-256).                                               |
| `POST /auth/login/code/verify {email, code, deviceName}` | Código certo → sessão desktop + tokens, ou `mfaRequired` se a pessoa tem duas etapas.                                                      |
| Código errado                                            | Erro genérico "Código inválido ou expirado." (`invalid_code`, 401). **5 erros** no mesmo código o invalidam.                               |
| Abuso                                                    | 3 pedidos / 15 min por e-mail e 20 / h por IP → 429 com `Retry-After`.                                                                     |
| E-mail não confirmado                                    | Usar o código também confirma o e-mail.                                                                                                    |
| E-mail sem conta                                         | Nenhum e-mail sai; a tela segue igual e o verify sempre falha genérico. Código não cria conta.                                             |
| Celular                                                  | Não usa este fluxo; continua só pelo QR.                                                                                                   |

**Refresh / saída / aparelhos**

| Cenário                                 | Comportamento                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Access expirou                          | `POST /auth/refresh {refreshToken}` (web: cookie `cap_refresh`) → par novo, antigo marcado como usado. |
| Refresh reutilizado fora da graça       | Sessão revogada, 401, evento no Histórico.                                                             |
| Duas renovações simultâneas             | Janela de 30 s (ver 7.3).                                                                              |
| Inativo 30 d / teto 90 d                | 401 `session_expired`; computador → login, celular → QR.                                               |
| `POST /auth/logout`                     | Revoga a sessão atual.                                                                                 |
| `GET /auth/sessions`                    | Lista aparelhos (nome, tipo, último uso, atual?).                                                      |
| `DELETE /auth/sessions/:id`             | Revoga um aparelho da própria pessoa.                                                                  |
| `PATCH /auth/sessions/:id {deviceName}` | Renomeia um aparelho da própria pessoa (1–40 caracteres). **[lacuna]**                                 |
| `DELETE /auth/sessions?scope=others`    | "Desconectar os outros": revoga todas menos a atual (`others_removed`), com confirmação. **[lacuna]**  |
| Pessoa removida da empresa              | Sessão continua; a ability deixa de dar acesso àquela empresa.                                         |

**Esqueci a senha**

| Cenário                      | Comportamento                                                                                                                                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /auth/password/forgot` | Sempre 202 com a mesma mensagem, exista ou não a conta.                                                                                                                                                              |
| Link                         | Token 32 bytes, hash no banco, uso único, **1 h**; pedido novo invalida os anteriores.                                                                                                                               |
| Abuso                        | 3 pedidos/h por e-mail + limite por IP.                                                                                                                                                                              |
| `POST /auth/password/reset`  | Troca a senha, revoga **todas** as sessões (inclusive celular), envia "sua senha foi alterada".                                                                                                                      |
| E-mail não confirmado        | Redefinir também confirma o e-mail.                                                                                                                                                                                  |
| Convite pendente sem conta   | Resposta genérica; o caminho é o link do convite.                                                                                                                                                                    |
| `POST /auth/password/change` | Exige senha atual; revoga as outras sessões e mantém a atual, manda o e-mail "senha alterada" e responde 200 `{ revoked }` (outros aparelhos ativos que saíram). Mostra toast "Senha trocada. {n} aparelhos saíram." |
| Senha atual errada           | **[decisão do Claude · lacuna]** 5 tentativas / 15 min por pessoa → 429.                                                                                                                                             |
| Duas etapas                  | Redefinir ou trocar a senha **não** desliga as duas etapas.                                                                                                                                                          |

**Convite**

1. `POST /companies/:companyId/invites {email, role: admin|member, projectIds?}` (Dono/Admin, e-mail
   confirmado). Token 32 bytes, hash, válido por **7 dias** **[decisão do Claude]**. Reenviar gera token novo e
   invalida o anterior.
2. Link abre o app. Sem conta: `POST /invites/accept {token, name, password}` cria `User` já confirmado (o link
   prova o e-mail) + `Membership` + sessão. Com conta: logado, `POST /invites/accept {token}`; o e-mail da conta
   precisa ser igual ao do convite.
3. Dono/Admin listam e revogam convites pendentes.
4. **[decisão do Claude · lacuna]** Convidar um e-mail que já é membro falha **na criação** com 409
   `already_member` ("{email} já está na {empresa}."). Se mesmo assim chegar ao aceite, o aceite também devolve
   409 e mostra "Você já está na {empresa}".
5. **[decisão do Claude · lacuna]** Recusar ("Agora não") não chama a API nem avisa quem convidou; o convite
   expira sozinho em 7 dias.

**Pareamento do celular por QR**

1. Computador logado: `POST /auth/pairing` → `{pairingId, code, expiresAt}`. `code` = 32 bytes aleatórios,
   hash no banco, **uso único, 2 min**. O QR contém `capricorn://pair?code=<code>&api=<url da API>`.
2. Celular: `POST /auth/pairing/redeem {code, deviceName}` → cria `Session(mobile)` da mesma pessoa e devolve
   tokens.
3. Computador acompanha por `GET /auth/pairing/:pairingId` (consulta a cada 2 s enquanto o QR está na tela) e
   mostra "iPhone pareado".
4. Limite de 10 tentativas de `redeem` por minuto por IP.
5. **[decisão do Claude · lacuna revisada]** Sem confirmação extra no computador na v1; em troca, cada pareamento
   novo aparece em Aparelhos, vai para o Histórico e manda o e-mail "Novo celular conectado". O celular não pede
   duas etapas: o computador que mostra o QR já passou por elas. Por isso o código só vale enquanto a sessão do
   computador que o gerou está ativa: remover esse aparelho ou trocar a senha antes do `redeem` → `invalid_token`.
6. Câmera negada no celular: tela "Sem acesso à câmera" com "Abrir Ajustes". Android e iOS seguem a mesma tela,
   com a barra de sistema de cada um.

### 7.5 Contexto da empresa nas rotas

O token não carrega empresa. Rotas da empresa ficam em `/companies/:companyId/...`. O plugin de autorização:

1. valida o JWT e a sessão;
2. carrega `Membership` + `ProjectMember` de `(userId, companyId)` **direto do banco a cada requisição, sem
   cache** **[decisão do Claude]**: é uma consulta indexada barata e evita papel desatualizado quando houver mais
   de uma instância da API;
3. monta `defineAbilityForPerson` e anexa em `request.ability`;
4. sem `Membership` → 404 (não revela que a empresa existe).

`GET /me` devolve a pessoa, as empresas com papel e os `projectIds`, para os clientes montarem a ability local, e
`twoFactor: { enabled, recoveryCodesLeft }` para a tela de Configurações › Conta (`enabled` = duas etapas
confirmadas; `recoveryCodesLeft` = códigos de recuperação ainda não usados, `0` com as duas etapas desligadas).

### 7.6 Verificação em duas etapas

Opcional por pessoa, ligada em Configurações › Conta › Duas etapas. Método único na v1: **app autenticador
(TOTP)**, com **10 códigos de recuperação**. **[decisão do Claude]** sobre método, quantidade e tempos abaixo.

**Ligar**

1. `POST /auth/2fa/setup {currentPassword}` → `{otpauthUri, secret}` (base32, para digitar à mão). O segredo
   fica guardado cifrado e ainda **pendente**.
2. A pessoa lê o QR no autenticador e digita um código: `POST /auth/2fa/enable {code}` → liga, devolve os 10
   códigos de recuperação (formato `xxxx-xxxx`, mostrados **uma vez**, guardados como SHA-256) e manda o e-mail
   "Verificação em duas etapas ativada".
3. Código errado no passo 2 → `invalid_code`, nada liga.

**Entrar com duas etapas**

| Cenário                                                            | Comportamento                                                                                                     |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Senha ou código por e-mail certos                                  | `200 {mfaRequired: true, challengeToken, expiresIn: 300}`. Sem sessão ainda.                                      |
| `POST /auth/2fa/verify {challengeToken, code, deviceName}`         | TOTP certo (janela ±30 s) → sessão + tokens.                                                                      |
| Mesmo código usado duas vezes                                      | Recusado: guardamos o último passo usado (`lastUsedStep`).                                                        |
| `POST /auth/2fa/verify {challengeToken, recoveryCode, deviceName}` | Código de recuperação certo → sessão; o código é gastado; e-mail "Código de recuperação usado. Restam {n}."       |
| Erros                                                              | "Código inválido." (`invalid_code`, 401). **5 erros** ou **5 min** derrubam o desafio → volta ao começo do login. |
| Celular                                                            | Não pede: entra pelo QR de um computador que já passou pelas duas etapas.                                         |

**Gerenciar**

| Ação                                             | Comportamento                                                                                       |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `POST /auth/2fa/recovery-codes {code}`           | Gera 10 novos e invalida os antigos.                                                                |
| `POST /auth/2fa/disable {currentPassword, code}` | Desliga, apaga segredo e códigos, manda "Verificação em duas etapas desativada". Sessões continuam. |
| Perdeu o autenticador e os códigos               | Sem saída automática na v1 (fora do escopo): a tela diz "Fale com o Dono da empresa".               |
| Redefinir ou trocar senha                        | Não desliga as duas etapas.                                                                         |

Todos os passos vão para o Histórico (`auth.2fa_enabled`, `auth.2fa_disabled`, `auth.2fa_failed`,
`auth.recovery_code_used`).

### 7.7 Decisões das lacunas do Paper

As faixas "F · Lacunas" das páginas "Autenticação - …" no Paper geraram estas decisões. Todas são **[decisão do
Claude]** até o Claudio revisar.

| Lacuna                                     | Decisão                                                                                                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nome do aparelho                           | Vem do sistema; dá para renomear em Aparelhos.                                                                                                              |
| Desconectar todos os outros                | Sim, botão "Desconectar os outros" com confirmação.                                                                                                         |
| Membro vê Pessoas e Permissões dos agentes | Sim, só leitura, com aviso de que só Dono e Admin mudam.                                                                                                    |
| Convidar quem já é membro                  | Falha na criação do convite (409).                                                                                                                          |
| Recusar convite avisa quem convidou        | Não. O convite expira sozinho.                                                                                                                              |
| Criar exceção pela matriz de permissões    | Não na v1. A exceção nasce no cartão de aprovação ("Sempre para {agente} neste projeto"); a matriz só lista e revoga.                                       |
| Limite da senha atual em Trocar senha      | 5 tentativas / 15 min por pessoa.                                                                                                                           |
| Confirmação extra no pareamento            | Continua sem; e-mail "Novo celular conectado".                                                                                                              |
| Biblioteca dos modelos de e-mail           | React Email.                                                                                                                                                |
| Arquivos de universal link em `APP_URL`    | Continuam com o builder (infra).                                                                                                                            |
| Telas desenhadas a partir das lacunas      | Tema escuro, Windows, Android, sessão expirou, e-mail 375, senha alterada, câmera negada, Aparelhos 375, toast, já é membro, Projetos de {pessoa}, Remover. |

### 7.8 Decisões de implementação

Itens que o design deixava em aberto e como ficaram no código (Tasks 1–15).

| Tema                             | Decisão                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Janela de graça do refresh       | Par paralelo (ver 7.3). Rotação atômica: `RefreshTokenRepository.markUsed` só marca se `usedAt` ainda é nulo e devolve `false` para o perdedor.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Expiração                        | Token, código ou sessão vale enquanto `now < expiresAt`; no instante `expiresAt` já expirou.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Senha                            | Mínimo conta code points (12 emoji passam), máximo conta bytes UTF-8 (`"ç".repeat(40)` = 80 bytes → `password_too_long`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Cadastro concorrente             | Se `users.create` falha, o caso de uso relê o e-mail; se a conta existe, segue o caminho "você já tem conta" (mesma resposta 202), senão relança.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Códigos de uso único             | `markUsed`, `incrementAttempts`, `setLastUsedStep` (TOTP) e o aceite do convite são condicionais no banco: duas abas com o mesmo código TOTP → só a primeira passa. Ligar as duas etapas não volta um registro já ligado a pendente (`setup` recusa com `forbidden`). `enable` também é condicional (`enabledAt` nulo, devolve `boolean`): envio duplo liga uma vez só e gera um único jogo de códigos de recuperação; o perdedor recebe `forbidden`.                                                                                                                                                                                 |
| Cifra do segredo TOTP            | AES-256-GCM com IV de 12 bytes e tag de **16 bytes** obrigatória (`authTagLength: 16`); tamanhos diferentes são recusados.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Falhas auditadas nas duas etapas | `auth.2fa_failed` com `metadata.step` (`enable`, `verify`, `regenerate_recovery_codes`, `setup`, `disable`) e `reason` (`invalid_code` ou `invalid_credentials` quando a senha atual está errada em `setup`/`disable`).                                                                                                                                                                                                                                                                                                                                                                                                               |
| Convite                          | `projectIds` precisam ser projetos da empresa do convite (`CompanyRepository.findProjectIds`), senão 404 `not_found`; ids repetidos são gravados uma vez. Aceite de convite por quem já é membro → 409 `already_member`. Aceite "sem conta" para um e-mail que já tem conta → `forbidden` (o app manda para o login). O aceite marca o convite (`markAccepted` condicional, devolve `boolean`) **antes** de criar conta ou vínculo: o segundo envio do mesmo convite → `invalid_token`; vínculo criado ao mesmo tempo por outro pedido (chave única) → 409 `already_member`, não 500. Conta criada pelo convite audita `auth.signup`. |
| Capri                            | Criada com a empresa, rank `LEGEND` e `rankLocked: true` (Diretoria fixa).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `Clock` e `IdGenerator`          | `@capricorn/auth` declara as próprias portas; o `apps/api` reaproveita `SystemClock` e `UuidIdGenerator` (mesma forma, tipagem estrutural). Nada de pacote compartilhado.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Prisma                           | **Prisma 7.10.1** com o driver adapter `@prisma/adapter-pg` e cliente gerado em `packages/database/src/generated` (o design dizia "versão atual"; a 8 não foi adotada nesta entrega).                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Testes de integração             | `docker compose` (Postgres 17 na porta 5433), sem Testcontainers. O `globalSetup` aplica `prisma migrate deploy` e cada teste limpa as tabelas com `TRUNCATE` (o Prisma 7 bloqueia `migrate reset` vindo de agente).                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Limites de tentativa             | Em memória (`@fastify/rate-limit`), válidos para **uma instância** da API. Com mais de uma, trocar o store por Redis. Atrás de proxy, só contam o IP real com `TRUST_PROXY` apontando para o proxy.                                                                                                                                                                                                                                                                                                                                                                                                                                   |

`TRUST_PROXY=false` é o padrão: sem proxy na frente, `X-Forwarded-For` não é confiável. Aceita também `true` ou
uma lista de IPs/CIDRs (repassada ao `trustProxy` do Fastify); em produção vai o endereço do servidor Next, para
que clientes diretos (Electron, React Native) não falsifiquem o IP. Número de saltos é recusado: o Fastify 5.12
o trata como "não confia em ninguém".

### 7.9 Revisão de segurança (OWASP, Task 15)

Revisão com a skill `owasp-security` sobre `packages/auth`, `packages/database` e as rotas de auth, empresa e
convite. Corrigido, com teste: `projectIds` do convite presos à empresa (A01), 5xx sem detalhe interno (A10),
limite de tentativas em `2fa/setup` e `2fa/disable` (A07) e auditoria da senha errada nesses dois passos (A09).

Revisão final da branch (também com teste): código de pareamento morre se a sessão de origem foi revogada ou
venceu; checagem do último Dono atômica no banco; tempo de resposta de cadastro, esqueci a senha e código por
e-mail igual com ou sem conta (e-mails em segundo plano, hash no cadastro repetido); `TRUST_PROXY` por lista de
IPs/CIDRs; limite em `2fa/enable` e `2fa/recovery-codes`; troca de senha com e-mail e `{ revoked }`; aceite de
convite e `2fa/enable` condicionais (envio duplo não vira 500 nem gera dois jogos de códigos). Ficam para depois,
sem ação: confirmação de e-mail não atômica, redefinir senha sem invalidar códigos por e-mail e desafios de duas
etapas, corpo dos 4xx do próprio Fastify fora do padrão, N+1 em `GetMe`/`ListMembers`, download preguiçoso do
engine no CI e FKs `Restrict`.

Prévia do convite (`POST /invites/preview`, token no corpo): revela nome da empresa, nome de quem convidou, papel e o e-mail do
convidado só para quem tem o token do link (que chegou à caixa de entrada do convidado). Convite desconhecido,
expirado, revogado ou já aceito recebe a mesma resposta 401, a rota não consome o convite e tem limite de 20/15
min por IP. O log de requisições (pino) redige `token` e `code` de qualquer query string, para qualquer rota.

Agentes (`/tasks*` e `/messages*`, que rodam o Claude Code no host, inclusive aprovar `Bash`/`Edit` em
`/tasks/:id/approval`): só o token não basta, porque o cadastro é aberto e conta sem e-mail confirmado entra.
O plugin `agent-access` exige também e-mail confirmado e presente em `AGENT_ALLOWED_EMAILS` (lista normalizada;
vazia por padrão em todo ambiente, então ninguém usa até alguém ser liberado). Fora disso → 403 `forbidden`
"Você não tem acesso aos agentes.", a mesma resposta para não confirmado e fora da lista (não revela a lista).
O usuário é lido do banco a cada requisição, sem cache.

Ficam como risco aceito, com o motivo:

| Item                                                | Por que fica                                                                                                                                                                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cadeia paralela na janela de graça do refresh (7.3) | Decisão do design: evita deslogar quem renova em duas abas. Some com logout, revogação do aparelho, troca de senha ou o teto de 90 dias.                                                                                  |
| Limites de tentativa em memória                     | Uma instância na v1. Com mais de uma, trocar o store do `@fastify/rate-limit` por Redis antes de escalar.                                                                                                                 |
| Token na query dos links de e-mail (`?token=`)      | É o formato de link de e-mail; o token é de uso único e curto (1 h a 7 d). As páginas com token não podem registrar nem repassar a URL: `Referrer-Policy: no-referrer`, sem analytics, e o token vai à API só por `POST`. |
| `/docs` (Swagger) em produção                       | Desligado por padrão em produção (`API_DOCS`); quem precisar liga com `API_DOCS=true`. Só descreve as rotas, que já exigem token.                                                                                         |
| Códigos de recuperação em SHA-256 sem sal           | Cerca de 40 bits cada, de uso único, e só servem depois da senha ou do código por e-mail, com 5 erros por desafio. Um vazamento do banco ainda exige o primeiro fator.                                                    |
| `password/forgot` sem limite próprio por IP         | Fica no limite global (100/min por IP) mais 3/h por e-mail; a resposta é sempre 202 igual e nada revela a conta.                                                                                                          |
| Lista dos agentes por variável de ambiente          | Uma instância e poucas pessoas na v1. Mudar a lista pede restart; a liberação é global (não por empresa) e as tarefas não têm dono. Trocar por papel/permissão no banco quando os agentes forem por empresa.              |

## 8. Dados (`@capricorn/database`)

Esboço do schema. Nomes, tipos de id e índices finais são do builder.

```prisma
enum Role        { OWNER ADMIN MEMBER }
enum Rank        { RECRUIT OPERATOR SPECIALIST ELITE LEGEND }
enum AgentAction { READ EDIT RUN_COMMAND PUSH MERGE PLAN HIRE }
enum DeviceKind  { DESKTOP MOBILE }
enum TokenPurpose { EMAIL_VERIFICATION PASSWORD_RESET }
enum LoginMethod  { PASSWORD EMAIL_CODE }

model User {
  id                String    @id @default(uuid())
  email             String    @unique            // normalizado
  name              String
  passwordHash      String
  emailVerifiedAt   DateTime?
  passwordChangedAt DateTime?
  createdAt         DateTime  @default(now())
  memberships       Membership[]
  sessions          Session[]
}

model Company {
  id        String   @id @default(uuid())
  name      String
  createdAt DateTime @default(now())
}

model Membership {
  id        String   @id @default(uuid())
  userId    String
  companyId String
  role      Role
  createdAt DateTime @default(now())
  projects  ProjectMember[]
  @@unique([userId, companyId])
}

model Project {           // mínimo para autorização; o resto do projeto vem depois
  id        String @id @default(uuid())
  companyId String
  name      String
}

model ProjectMember {
  projectId    String
  membershipId String
  @@id([projectId, membershipId])
}

model Invite {
  id          String    @id @default(uuid())
  companyId   String
  email       String
  role        Role                // ADMIN ou MEMBER
  projectIds  String[]
  tokenHash   String    @unique
  invitedById String
  expiresAt   DateTime
  acceptedAt  DateTime?
  revokedAt   DateTime?
}

model Session {
  id            String     @id @default(uuid())
  userId        String
  deviceName    String
  deviceKind    DeviceKind
  createdAt     DateTime   @default(now())
  lastUsedAt    DateTime
  absoluteExpiresAt DateTime        // createdAt + 90 d
  revokedAt     DateTime?
  revokedReason String?             // logout | device_removed | others_removed | password_reset | password_change | refresh_reuse
}

model LoginCode {
  id        String    @id @default(uuid())
  userId    String
  codeHash  String              // HMAC-SHA-256(código, CODE_PEPPER)
  expiresAt DateTime            // +10 min
  attempts  Int       @default(0)
  usedAt    DateTime?
}

model TwoFactor {
  userId          String    @id
  secretEncrypted String              // AES-256-GCM
  enabledAt       DateTime?           // null = pendente (setup sem confirmar)
  lastUsedStep    Int?
  createdAt       DateTime  @default(now())
}

model RecoveryCode {
  id       String    @id @default(uuid())
  userId   String
  codeHash String    @unique
  usedAt   DateTime?
}

model MfaChallenge {
  id         String      @id @default(uuid())
  userId     String
  tokenHash  String      @unique
  method     LoginMethod            // como passou o 1º fator
  expiresAt  DateTime                // +5 min
  attempts   Int         @default(0)
  usedAt     DateTime?
}

model RefreshToken {
  id           String    @id @default(uuid())
  sessionId    String
  tokenHash    String    @unique
  createdAt    DateTime  @default(now())
  expiresAt    DateTime            // inatividade: +30 d
  usedAt       DateTime?
  replacedById String?
}

model VerificationToken {
  id        String       @id @default(uuid())
  userId    String
  purpose   TokenPurpose
  tokenHash String       @unique
  expiresAt DateTime
  usedAt    DateTime?
}

model PairingCode {
  id               String    @id @default(uuid())
  userId           String
  originSessionId  String
  codeHash         String    @unique
  expiresAt        DateTime
  usedAt           DateTime?
  createdSessionId String?
}

model Agent {             // mínimo para autorização; o resto do agente vem depois
  id         String  @id @default(uuid())
  companyId  String
  name       String
  rank       Rank    @default(RECRUIT)
  rankLocked Boolean @default(false)
}

model ProjectRankRestriction {
  projectId     String
  rank          Rank
  deniedActions AgentAction[]
  @@id([projectId, rank])
}

model AgentPermissionException {
  id            String      @id @default(uuid())
  agentId       String
  projectId     String
  action        AgentAction
  grantedById   String      // userId
  grantedAtRank Rank
  createdAt     DateTime    @default(now())
  revokedAt     DateTime?
  revokedById   String?
  revokedReason String?     // manual | rank_dropped
}

model AuditEvent {
  id          String   @id @default(uuid())
  companyId   String?            // null para eventos só da conta (login, reset)
  actorType   String             // person | agent | system
  actorId     String?
  action      String             // ex.: auth.login, auth.refresh_reuse, invite.created, exception.revoked
  subjectType String?
  subjectId   String?
  outcome     String             // success | denied | asked
  metadata    Json?
  ip          String?
  createdAt   DateTime @default(now())
  @@index([companyId, createdAt])
}
```

Contas externas (Google/GitHub) e passkeys entram depois como tabelas novas (`Account`, `Passkey`) ligadas ao
`User`, sem mexer nas atuais.

Ambiente local: Postgres em `docker compose` na raiz; `DATABASE_URL` no `.env`.

## 9. API (`apps/api`)

- `adapters/inbound/http/plugins/authenticate.ts`: lê `Authorization: Bearer`, valida JWT e sessão, põe
  `request.auth` (`{ userId, sessionId }`). Toda rota do escopo da API exige token, salvo as marcadas com
  `config: { public: true }` (`/health`, cadastro, confirmar e-mail, login com senha ou código, refresh,
  esqueci/redefinir, redeem, `2fa/verify`, `POST /invites/preview` e `/invites/accept`, que lê o token por conta própria quando vem). `/docs` fica fora do escopo.
- `adapters/inbound/http/plugins/authorize.ts`: para rotas `/companies/:companyId/*`, põe `request.person` e
  `request.ability`. O plugin recusa registrar rota abaixo de `/companies/` com outro nome de parâmetro (ela
  escaparia da checagem de vínculo).
- `adapters/inbound/http/routes/auth.routes.ts`, `company.routes.ts`, `invite.routes.ts`.
- Erros: 401 (sem token, token inválido, sessão revogada/expirada), 403 (ability negou), 404 (empresa sem
  vínculo), 409 (invariante de Dono), 422 (validação de domínio), 429 (limite).
  **[decisão de implementação]** Corpo sempre `{ code, message }` com mensagem em pt-BR:
  - validação do schema → **422 `invalid_request`** com `issues: [{ path, message }]`; as mensagens padrão do
    Zod saem em pt-BR (`z.config(z.locales.ptBR())`) e os campos comuns têm texto próprio;
  - pedido que passa no schema mas não fecha (ex.: aceite sem conta e sem nome/senha) → 422 `invalid_request`;
  - limite → 429 `rate_limited` com `Retry-After`;
  - 5xx → `internal_error` genérico; o detalhe (Prisma, driver) fica só no log (achado da revisão OWASP);
  - 4xx do próprio Fastify (ex.: JSON malformado → 400) seguem o padrão dele.
- Limites por rota (além do global de 100/min por IP), em memória e para uma instância (ver 7.8):

  | Rota                                                | Limite                                          |
  | --------------------------------------------------- | ----------------------------------------------- |
  | `POST /auth/signup`                                 | 10/h por IP                                     |
  | `POST /auth/verify-email/resend`                    | 3/h por pessoa                                  |
  | `POST /auth/login`                                  | 5/15 min por e-mail+IP e 20/15 min por IP       |
  | `POST /auth/login/code/request`                     | 3/15 min por e-mail e 20/h por IP               |
  | `POST /auth/login/code/verify`                      | 20/15 min por IP (mais 5 erros por código)      |
  | `POST /auth/password/forgot`                        | 3/h por e-mail (o IP fica no global)            |
  | `POST /auth/password/change` (→ 200 `{ revoked }`)  | 5/15 min por pessoa                             |
  | `POST /auth/2fa/setup`, `/auth/2fa/disable`         | 5/15 min por pessoa cada (pedem a senha atual)  |
  | `POST /auth/2fa/enable`, `/auth/2fa/recovery-codes` | 5/15 min por pessoa cada (pedem um código TOTP) |
  | `POST /auth/pairing/redeem`                         | 10/min por IP                                   |
  | `POST /auth/2fa/verify`                             | 20/15 min por IP (mais 5 erros por desafio)     |
  | `POST /invites/preview`                             | 20/15 min por IP                                |

- O transporte de e-mail vem resolvido no `AppConfig` como união discriminada (`mail: TransportConfig`):
  `MAIL_TRANSPORT` explícito ou o padrão do `NODE_ENV` (`production` → resend, `development` → ethereal,
  `test` → memory). Com resend, `RESEND_API_KEY` e `EMAIL_FROM` são obrigatórios; em produção, `APP_URL` também
  (só `http`/`https`).
- O `onClose` do app fecha o container, que desconecta o Prisma; `main.ts` fecha o app em `SIGINT`/`SIGTERM`.
- O app web chama a API direto do navegador (axios, CORS com `credentials` só para `CORS_ORIGIN`); o Next não
  tem route handlers nem proxy para a API.
- Variáveis novas em `env.ts`: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `APP_URL` (links de e-mail),
  `EMAIL_FROM`, `MAIL_TRANSPORT`, `RESEND_API_KEY` (produção), `ETHEREAL_USER` / `ETHEREAL_PASS` (opcionais em
  desenvolvimento), `CODE_PEPPER` (≥ 32 bytes) e `TOTP_ENCRYPTION_KEY` (32 bytes).
- Rotas novas: `POST /auth/login/code/request`, `POST /auth/login/code/verify`, `POST /auth/2fa/setup`,
  `POST /auth/2fa/enable`, `POST /auth/2fa/verify`, `POST /auth/2fa/recovery-codes`, `POST /auth/2fa/disable`,
  `PATCH /auth/sessions/:id`, `DELETE /auth/sessions?scope=others`.
- `POST /invites/preview` com `{ token }` (público, use case `PreviewInvite`; POST para o token não ir à URL dos logs) → `{ companyName, inviterName, role, email }` de um convite pendente, não expirado, não revogado e não aceito; qualquer outro caso → 401 `invalid_token`, igual para todos. Não devolve o `tokenHash`.
- `GET /me` também devolve `twoFactor: { enabled, recoveryCodesLeft }` (ver 7.5).
- `/messages` e `/tasks` passam a exigir login; a regra de aprovação delas não muda (ver não objetivos).
- `adapters/inbound/http/plugins/agent-access.ts`: em `/tasks*` e `/messages*`, além do token, exige e-mail
  confirmado e na lista `AGENT_ALLOWED_EMAILS` (e-mails separados por vírgula, normalizados com trim e
  minúsculas e validados em `env.ts`; vazia por padrão em todo ambiente = ninguém). Senão 403 `forbidden`
  "Você não tem acesso aos agentes.", igual para os dois casos. Lê o usuário pelo `users` do container
  (`UserRepository.findById`) a cada requisição, sem cache. Recusa registrar rota pública nesses prefixos.

## 10. Histórico

Gravam `AuditEvent`: cadastro, login com sucesso e falha (senha e código por e-mail), código por e-mail
pedido, duas etapas ligada/desligada/falha, código de recuperação usado, aparelho renomeado, refresh com reuso, saída, aparelho removido,
pareamento, esqueci/redefiniu/trocou senha, convite criado/aceito/revogado, papel alterado, membro removido,
membro adicionado/removido de projeto, exceção criada/revogada, restrição de rank alterada, toda decisão
`ask` de agente. Dono e Admin leem os eventos da empresa; eventos só da conta ficam visíveis para a própria
pessoa em Aparelhos.

**Como ficou nesta entrega.** O `AuditLog` grava (Prisma, tabela `AuditEvent`) as ações:

| Área     | `action`                                                                                                                                                                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Conta    | `auth.signup`, `auth.email_verified`, `auth.login` (`outcome` `success`, `denied` ou `asked` quando pede as duas etapas; falha com `metadata.reason`), `auth.login_code_requested`, `auth.logout`, `auth.password_reset_requested`, `auth.password_reset`, `auth.password_changed` |
| Sessões  | `auth.session_revoked`, `auth.session_renamed`, `auth.other_sessions_revoked`, `auth.refresh_reuse` (ator `system`), `auth.device_paired`                                                                                                                                          |
| 2 etapas | `auth.2fa_enabled`, `auth.2fa_disabled`, `auth.2fa_failed` (com `step` e `reason`), `auth.recovery_code_used`, `auth.recovery_codes_regenerated`                                                                                                                                   |
| Empresa  | `company.created`, `invite.created`, `invite.accepted`, `invite.revoked`, `membership.role_changed`, `membership.removed`                                                                                                                                                          |

Ficam para quando existirem as rotas de projetos e agentes (fora deste plano): membro adicionado/removido de
projeto, exceção criada/revogada, restrição de rank alterada e decisões `ask` de agente. A leitura do Histórico
(`read AuditLog`) também não tem rota ainda. O evento guarda `ip` só onde a rota o repassa (login com senha, pedido e uso do código por e-mail,
`2fa/verify`); nenhum
evento guarda senha, token, código ou hash.

## 11. Testes

- `@capricorn/authz`: testes em tabela, papel × ação × sujeito e rank × ação × (restrição, exceção, perda de
  rank).
- `@capricorn/auth`: cada linha das tabelas da seção 7.4 vira pelo menos um spec, com fakes das portas.
- `@capricorn/database`: testes de integração contra Postgres real.
- `@capricorn/mailer`: specs dos modelos e dos transportes (Resend e Nodemailer com cliente falso; nada de envio
  real nos testes).
- `apps/api`: testes das rotas com `app.inject`, incluindo 401/403/404/429.
- Antes de ir ao ar: revisão com a skill `owasp-security`.

## 12. Fica com o builder

- Formato exato de ids (uuid v7, cuid etc.) e índices.
- Testcontainers ou `docker compose` para os testes de integração.
- Se `Clock`/`IdGenerator` viram um pacote compartilhado ou são duplicados.
- Como o computador recebe o "celular pareado" (consulta periódica, SSE ou WebSocket); a consulta a cada 2 s é
  o mínimo aceito.
- Ordem de implementação; sugestão: `authz` → `mailer` → `database` → `auth` → rotas.
- Hospedagem do domínio de `APP_URL` (página estática + arquivos de universal link).
- Textos de e-mail (seguir `design:ux-copy` e o tom do `produto.md`).
