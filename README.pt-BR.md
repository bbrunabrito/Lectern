<div align="center">

# ▶ Lectern

**Transforme canais do Telegram e pastas do Google Drive em um player de cursos limpo e sem distrações.**

Cursos com módulos e progresso, séries e filmes, leitor de livros e feed de notícias, no seu computador, em português, inglês ou espanhol.

[English](README.md) · [Português (Brasil)](README.pt-BR.md)

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Plataformas](https://img.shields.io/badge/plataforma-Windows%20%7C%20macOS%20%7C%20Linux-informational)
![Idiomas](https://img.shields.io/badge/interface-EN%20%7C%20ES%20%7C%20PT--BR-4865ff)
![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green)

</div>

> [!IMPORTANT]
> O Lectern é um **player**. Ele não hospeda, não compartilha e não desbloqueia nenhum conteúdo. Só mostra vídeos que a **sua** conta do Telegram ou do Google Drive já consegue acessar. Use apenas com conteúdo que você tem direito de assistir e respeite os [Termos de Serviço do Telegram](https://telegram.org/tos), os [Termos do Google Drive](https://www.google.com/drive/terms-of-service/) e os direitos autorais dos criadores.

---

## Sumário

- [Por que o Lectern?](#por-que-o-lectern)
- [Recursos](#recursos)
- [Capturas de tela](#capturas-de-tela)
- [Como funciona](#como-funciona)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Primeiros passos com o Telegram](#primeiros-passos-com-o-telegram)
- [A mensagem de índice do curso (Telegram)](#a-mensagem-de-índice-do-curso-telegram)
- [Usando o Google Drive](#usando-o-google-drive)
- [Usando o app](#usando-o-app)
- [Atalhos de teclado](#atalhos-de-teclado)
- [Idiomas](#idiomas)
- [Privacidade e segurança](#privacidade-e-segurança)
- [Desempenho](#desempenho)
- [Solução de problemas](#solução-de-problemas)
- [Desenvolvimento](#desenvolvimento)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Gerar instaladores](#gerar-instaladores)
- [Como contribuir](#como-contribuir)
- [Licença](#licença)
- [Agradecimentos](#agradecimentos)

---

## Por que o Lectern?

Muitos cursos on-line acabam guardados em um **canal do Telegram** com centenas de vídeos ou em uma **pasta do Google Drive** com dezenas de subpastas. Assistir por lá é cansativo:

- não há uma ordem clara, e você não sabe a qual módulo cada vídeo pertence;
- você perde a conta do que já assistiu;
- avançar em vídeos grandes é lento, e fechar o app significa começar de novo;
- PDFs, ZIPs e outros materiais se perdem no meio dos vídeos.

O Lectern lê essas fontes e as apresenta como um curso de verdade: **módulos em acordeão, um player de vídeo de verdade, progresso por aula e por curso, anotações e uma aba de materiais.** Tudo roda localmente no seu computador.

## Recursos

**Fontes**
- 📨 **Canais do Telegram** pela sua própria conta (MTProto). Canais com uma **mensagem fixada de índice do curso** viram cursos sozinhos, e em **Escolher canais** você decide o que cada um dos outros canais é, ou esconde.
- 📁 **Pastas do Google Drive**: navegue por *Meu Drive*, *Compartilhados comigo* e *Drives compartilhados* e escolha exatamente quais pastas viram cursos. O acesso é **somente leitura**.

**Biblioteca**
- 🎛️ **Escolher canais**: uma página para ligar ou desligar cada canal e escolher o tipo dele (curso, vídeos, séries, filmes, livros, quadrinhos, notícias, promoções, receitas, vagas, fotos, áudio). Filtros e busca ajudam com centenas de canais.
- 📺 Abas de **Séries** e 🎬 **Filmes**, cada uma com a própria busca.
- 📚 **Livros**: livros em EPUB abrem numa página só, que você rola do começo ao fim, com sumário, porcentagem lida, tamanho do texto ajustável e posição salva. PDF e quadrinhos (CBZ/CBR) abrem página por página.
- 📰 **Explorar**: as últimas publicações dos seus canais de notícias, promoções, receitas e vagas num feed só, com filtro por tipo e por canal, e busca. Galerias de fotos e um player de áudio (podcasts, audiolivros) também ficam aqui.
- ↩️ Botão **Voltar** (também <kbd>Alt</kbd>+<kbd>←</kbd> ou o botão de voltar do mouse) para retornar à tela anterior.

**Organização**
- 🧩 **Módulos a partir do índice do curso.** Os títulos `=`, `==` e `===` do índice viram módulos e subseções, e as tags das aulas, como `#F013`, são ligadas aos seus vídeos.
- 🗂️ **Módulos a partir das subpastas do Drive**, em ordem natural ("Aula 2" vem antes de "Aula 10"). *Pacotes* grandes de cursos (por exemplo `Cursos/01 - Python/…`) ganham **categorias** com módulos dentro.
- 🧹 **Títulos limpos**: remove assinaturas de canal como "By @canal", emojis no fim e as tags do índice no começo.

**Player**
- ▶️ Avanço instantâneo, por meio de um servidor local de streaming com suporte a HTTP Range.
- ⚡ **Início rápido**: download adiantado em paralelo, cache de pedaços em memória e pré-carregamento ao passar o mouse e para a próxima aula.
- ⏯️ Retoma de onde você parou, toca a próxima aula automaticamente se você quiser e varia a velocidade de 0,75× a 3×.
- 🖼️ Miniatura (picture-in-picture) e transmissão para a TV da sua rede (DLNA).
- ⌨️ Atalhos de teclado para tudo o que você faz com frequência.

**Ferramentas de estudo**
- ✅ Progresso por aula, por módulo e por curso, com a fileira "Continuar assistindo" no início.
- 📊 Página de progresso e uma faixa com a atividade da semana.
- 📝 Anotações por aula, salvas automaticamente.
- 📎 Aba **Materiais** com os arquivos do curso (ZIP, PDF, planilhas…). Arquivos divididos (`.zip.001`, `.002`…) são reconhecidos.
- ⬇️ Baixe qualquer vídeo ou arquivo para o seu computador.

**Todo o resto**
- 🌍 Interface em **português (Brasil), inglês e espanhol**, que você troca quando quiser.
- 🎨 Tema claro, escuro ou do sistema.
- ☁️ Uma **conta Lectern** opcional sincroniza progresso e anotações com outros computadores e com o app de Android.
- 🔒 Sua sessão do Telegram e o token do Google ficam no seu computador, criptografados pelo sistema operacional. Sem telemetria.

## Capturas de tela

As capturas usam canais e conteúdos fictícios.

**Início**: o que você estava assistindo, os cursos em andamento e a sua semana.

![Início](docs/screenshots/pt-BR/home.png)

**Página do curso**: player, módulos com progresso, anotações e materiais.

![Página do curso](docs/screenshots/pt-BR/course.png)

**Séries**: séries e filmes ganham abas próprias.

![Séries](docs/screenshots/pt-BR/series.png)

**Leitor de livros**: o livro inteiro numa rolagem só, com sumário e tamanho do texto.

![Leitor de livros](docs/screenshots/pt-BR/book.png)

**Explorar**: notícias, promoções, receitas e vagas num feed só.

![Explorar](docs/screenshots/pt-BR/explore.png)

**Escolher canais**: ligue ou desligue canais e escolha o que cada um é.

![Escolher canais](docs/screenshots/pt-BR/channels.png)

## Como funciona

```
 ┌──────────────────────┐        ┌──────────────────────────────┐
 │ Telegram (MTProto)   │        │ API do Google Drive (leitura)│
 │ sua própria conta    │        │ OAuth 2.0 + PKCE             │
 └──────────┬───────────┘        └───────────────┬──────────────┘
            │  GramJS                            │  fetch
            ▼                                    ▼
 ┌─────────────────────────────────────────────────────────────┐
 │ Processo principal do Electron                              │
 │  • encontra os cursos (mensagem de índice / pastas do Drive)│
 │  • cache de pedaços de 512 KB–2 MB, download adiantado      │
 │  • servidor local em 127.0.0.1 (HTTP Range, token aleatório)│
 └──────────────────────────────┬──────────────────────────────┘
                                │  http://127.0.0.1:<porta>/<token>/v/…
                                ▼
 ┌─────────────────────────────────────────────────────────────┐
 │ Interface (sandbox): lista de cursos, módulos, player       │
 └─────────────────────────────────────────────────────────────┘
```

- Os vídeos **nunca são baixados inteiros** só para tocar. O player pede faixas de bytes, e o Lectern busca só esses pedaços no Telegram ou no Drive, alguns pedaços à frente do que está tocando.
- A interface roda em sandbox, com `contextIsolation` ativado e uma Content‑Security‑Policy rígida. Ela fala com o processo principal apenas por uma pequena API exposta no `preload.js`.

## Requisitos

| | |
|---|---|
| Sistema operacional | Windows 10/11, macOS 12+ ou uma distribuição Linux recente |
| Para rodar pelo código-fonte | [Node.js](https://nodejs.org/) 20 ou mais novo e npm |
| Telegram | Uma conta do Telegram e seu próprio **API ID / API hash** (grátis, veja abaixo) |
| Google Drive (opcional) | Uma conta Google e seu próprio **cliente OAuth** (grátis, veja abaixo) |

## Instalação

### Pelo código-fonte

```bash
git clone https://github.com/bbrunabrito/Lectern.git
cd Lectern
npm install
npm start
```

### Instalador (Windows)

Baixe o `Lectern-Setup-<versão>.exe` na [versão mais recente](https://github.com/bbrunabrito/Lectern/releases/latest) e execute. O instalador ainda não tem assinatura digital, então o SmartScreen do Windows pode avisar: clique em **Mais informações → Executar assim mesmo**.

Para macOS ou Linux, gere o instalador você mesmo (veja [Gerar instaladores](#gerar-instaladores)). O resultado fica em `dist/`.

## Primeiros passos com o Telegram

O Telegram exige que todo app que entra com uma conta de usuário tenha credenciais próprias da API. Criá-las é grátis e leva uns dois minutos.

1. Abra **[my.telegram.org/apps](https://my.telegram.org/apps)** e entre com seu número de telefone.
2. Crie um aplicativo. Qualquer nome e nome curto servem, e a plataforma pode ser "Desktop".
3. Copie o **`api_id`** (um número) e o **`api_hash`** (32 caracteres hexadecimais).
4. Abra o Lectern, cole os dois valores e clique em **Continuar**.
5. Digite seu telefone com DDI (ex.: `+55 11 99999-9999`) e depois o código que o Telegram enviar. Se sua conta tiver verificação em duas etapas, digite também a senha.

Depois do login, o Lectern procura cursos nos seus canais. Em seguida, abra **Escolher canais** para ligar os outros canais que você quer e escolher o tipo de cada um. A primeira varredura pode levar alguns minutos se você participa de centenas de canais. Os cursos aparecem à medida que são encontrados, e o resultado fica em cache, então as próximas aberturas são instantâneas.

> [!NOTE]
> O Lectern entra como **você**, como qualquer outro app do Telegram. Sua sessão fica salva neste computador (criptografada), e o botão **Sair** encerra a sessão também no Telegram.

## A mensagem de índice do curso (Telegram)

Um canal do Telegram é reconhecido como curso **automaticamente quando uma das mensagens fixadas é um índice do curso**. (Sem índice, você ainda pode escolher o tipo *Curso* para ele em **Escolher canais**.) É aquela mensagem de "sumário" que muitos canais de curso fixam, com títulos `=` e hashtags que levam a cada vídeo. Por exemplo:

```text
Clique aqui para ver o menu de navegação.
Utilize as # para navegar rapidamente no conteúdo.

Documents
#Doc001

= 01 VÍDEO OBRIGATÓRIO (saiba como aproveitar o curso)
#F001

= 02 O Método GUIA (introdução aos conceitos)
== Os Fundamentos da Metodologia
#F002 #F003 #F004 #F005

= 06 Execução Máxima
== 1. O Início - 4 mitos da produtividade
=== 1. Motivação (disciplina)
#F013
=== 2. Esforço
#F014
```

Como o Lectern lê:

| No índice | No Lectern |
|---|---|
| `= Título` (nível 1) | **Módulo**, com o número tirado do título quando existe |
| `== Título` (nível 2) | **Subseção** dentro do módulo |
| `#F013` | A aula cuja legenda começa com `#F013` |
| `#Doc001` | Documento para baixar. Não vira aula e aparece em **Materiais** |
| `🪿=>`, `🪿=>🪿=>` | Também entendidos como níveis 1 e 2 |

Regras e dicas:

- A mensagem precisa estar **fixada**. Se o índice estiver dividido em várias mensagens seguidas, o Lectern junta as partes.
- Uma mensagem conta como índice quando tem pelo menos **três tags numeradas** (`#F001`, `#A12`, …) e pelo menos um título `=` ou uma tag `#Doc…`. Mensagens fixadas comuns, como propagandas ou regras, são ignoradas.
- Aulas que não aparecem no índice continuam na lista, em **Outras aulas**.
- Os canais em que você entra são verificados assim que aparecem. Os canais já verificados são checados de novo automaticamente a cada 7 dias. Dentro de um curso, **Mais → Atualizar aulas** recarrega os vídeos e o índice na hora.

## Usando o Google Drive

O Google Drive é opcional. Para usá-lo, você cria uma única vez seu próprio cliente OAuth. É grátis e garante que nenhum terceiro tenha acesso à sua conta.

### 1. Crie suas credenciais do Google

1. Abra o **[Google Cloud Console](https://console.cloud.google.com/projectcreate)** e crie um projeto com qualquer nome.
2. Ative a **[Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)** nesse projeto.
3. Abra o **[Google Auth Platform](https://console.cloud.google.com/auth/overview)** e configure o app como **Externo**, com seu e-mail como endereço de suporte e de contato. Em **Público-alvo**, adicione seu próprio e-mail como **usuário de teste**.
4. Vá em **[Clientes](https://console.cloud.google.com/auth/clients)** e crie um **ID do cliente OAuth** do tipo **App para computador**.
5. Copie o **Client ID** (termina em `.apps.googleusercontent.com`) e a **chave secreta** (Client secret).

> [!TIP]
> Enquanto o app do Google Cloud estiver **Em teste**, o Google derruba o login a cada **7 dias**. Para não precisar reconectar toda semana, clique em **Publicar app** em *Público-alvo*. Como o app não é verificado pelo Google, a tela de login mostra *"O Google não verificou este app"*. Clique em **Avançado → Acessar …** para continuar, porque o app é seu.

### 2. Conecte e escolha as pastas

1. No Lectern, abra **Google Drive** no menu lateral, cole o Client ID e a chave secreta e clique em **Salvar**.
2. Clique em **Conectar com o Google**. O navegador abre, você entra na conta e autoriza o acesso **somente leitura**.
3. Navegue por **Meu Drive**, **Compartilhados comigo** ou **Drives compartilhados**, entre nas pastas e clique em **+ Adicionar** em cada pasta que deve virar curso.

Só as pastas que você adicionar aparecem no Lectern. Você pode removê-las quando quiser.

### Como as pastas viram cursos

```
Meu Curso/                     → curso
├── 01 - Introdução/           → módulo 1
│   ├── 1 Boas-vindas.mp4      → aula
│   └── slides.pdf             → material
├── 02 - Fundamentos/          → módulo 2
│   ├── Parte A/               → subseção
│   │   └── aula.mp4
│   └── aula 10.mp4
└── extras.zip                 → material
```

- Os vídeos viram aulas e todos os outros arquivos viram materiais. Documentos, Planilhas e Apresentações nativos do Google ficam de fora.
- A ordem é **natural** pelo nome, então `2` vem antes de `10`.
- Uma pasta invólucro (uma única subpasta sem vídeos, como `Curso/Curso/…`) é pulada automaticamente.
- **Pacotes de cursos.** Quando quase nenhum vídeo fica no primeiro nível (por exemplo `Pacote/Cursos/01 - Python/…`), o primeiro nível vira **categoria** e o segundo vira os **módulos**.
- **Atalhos** para pastas e arquivos são seguidos.
- Na primeira vez que você abre uma pasta grande, o Lectern lê todas as subpastas. Nos testes, levou uns 20 s para cerca de 1.000 pastas e 3.000 vídeos. Depois fica em cache e abre na hora, e as mudanças são buscadas em segundo plano.

> [!WARNING]
> Se o dono de uma pasta compartilhada **desativou os downloads** para leitores, o Google não deixa esses vídeos tocarem fora do próprio site. O Lectern marca essas aulas com 🔒 e *Bloqueado pelo dono*.

## Usando o app

- **Início**: saudação, *Continuar assistindo* (os cursos que você começou, do mais recente para o mais antigo) e uma prévia dos seus cursos.
- **Meus cursos**: todos os cursos, com abas *Todos*, *Em andamento*, *Não iniciados*, *Concluídos*, *Telegram* e *Google Drive*, e a busca no topo.
- **Progresso**: seus totais e uma barra para cada curso iniciado.
- **Séries**, **Filmes** e **Livros**: uma aba para cada, com os canais que você marcou com esse tipo.
- **Leitor de livros**: role pelo livro inteiro, pule para um capítulo pela lista ou pelas setas ‹ › e mude o tamanho do texto com **A−** / **A+**. O Lectern reabre o livro onde você parou.
- **Explorar**: o feed dos seus canais de notícias, promoções, receitas e vagas. Filtre por tipo ou por canal, busque e clique numa publicação para ler inteira. O Explorar mostra publicações com texto ou foto; um canal que só tem vídeos combina com outro tipo.
- **Escolher canais**: um botão para mostrar ou esconder cada canal e uma lista para escolher o tipo. Esconder um canal não apaga seu progresso nem tira você dele no Telegram.
- **Voltar**: o botão ‹ ao lado do título da página volta para a tela anterior.
- **Página do curso**:
  - Use o player e os controles de **Anterior**, **Próxima**, **Concluir**, **Próxima automática** e **Velocidade**.
  - O painel **Conteúdo do curso** mostra os módulos em acordeão, com o progresso de cada um. Use **Pendentes** para esconder as aulas concluídas e **Expandir tudo** para abrir todos os módulos. A busca acha aulas pelo título ou módulos inteiros pelo nome.
  - Abas: **Visão geral** (legenda e detalhes), **Anotações** (salvas automaticamente), **Materiais** (baixar arquivos) e **Mais** (baixar o vídeo, atualizar aulas, ordem das aulas e atalhos).
- A aula é marcada como concluída automaticamente quando você assiste 92% dela. Você também pode marcar ou desmarcar à mão.
- **Painel direito**: a semana atual (os dias em que você estudou ganham um ponto), seus números e os cursos em andamento.

## Atalhos de teclado

| Tecla | Ação |
|---|---|
| <kbd>Espaço</kbd> | Tocar / pausar |
| <kbd>←</kbd> / <kbd>→</kbd> | Voltar / avançar 5 s |
| <kbd>J</kbd> / <kbd>L</kbd> | Voltar / avançar 10 s |
| <kbd>P</kbd> / <kbd>N</kbd> | Aula anterior / próxima |
| <kbd>F</kbd> | Tela cheia |
| <kbd>[</kbd> / <kbd>]</kbd> | Mais devagar / mais rápido (passos de 0,25×) |
| <kbd>Alt</kbd>+<kbd>←</kbd> | Voltar para a tela anterior |

## Idiomas

O Lectern fala **Português (Brasil)**, **English** e **Español**.

- Na primeira abertura, ele segue o idioma do sistema e usa o inglês quando o idioma não é um desses.
- Para trocar, use o seletor no canto superior direito das telas de login, ou **menu da conta → Idioma**. A troca é imediata e fica salva.
- As mensagens de erro do Telegram e do Google Drive, e a página que aparece no navegador depois de conectar o Google, seguem o mesmo idioma.

**Adicionar um idioma:** todos os textos estão em [`renderer/i18n.js`](renderer/i18n.js). Copie o bloco `en`, traduza e adicione o idioma em `LANGS` (e em `resolveLang`, se quiser que seja escolhido automaticamente). Os testes conferem se todos os idiomas têm exatamente as mesmas chaves.

## Privacidade e segurança

- **Sem telemetria.** O Lectern conversa com o Telegram e com o Google direto do seu computador.
- **Conta Lectern opcional**: se você entrar numa, seu progresso, anotações, histórico, escolhas de canais, posições de leitura, favoritos, seu API ID/hash do Telegram e seu telefone são sincronizados pelo Firebase (Google Cloud), onde só a sua conta consegue ler. Vídeos, arquivos e a sessão do Telegram nunca saem do seu computador. Sem entrar, nada é sincronizado.
- **Verificação de atualização**: ao abrir, o Lectern pergunta ao GitHub qual é a versão mais recente em [bbrunabrito/Lectern](https://github.com/bbrunabrito/Lectern/releases) (uma consulta, sem enviar dados além do próprio pedido) e avisa quando existe uma mais nova.
- **Armazenamento local**, na pasta de dados do app:
  - Windows: `%APPDATA%\Lectern`
  - macOS: `~/Library/Application Support/Lectern`
  - Linux: `~/.config/Lectern`
- **O que fica salvo**: progresso, anotações, configurações, o cache da lista de cursos, miniaturas e (criptografados) sua sessão do Telegram, suas credenciais da API e o token de acesso do Google.
- **Criptografia**: os segredos são protegidos pelo [`safeStorage`](https://www.electronjs.org/docs/latest/api/safe-storage) do Electron (DPAPI no Windows, Keychain no macOS, libsecret/kwallet no Linux).
- **Acesso ao Google** é **somente leitura** (`drive.readonly`). Esse escopo é necessário para navegar em *Compartilhados comigo*, mas o Lectern só lista e abre as pastas que você adicionar. **Desconectar** revoga o token no Google.
- **Servidor local de mídia**: escuta apenas em `127.0.0.1`, usa um token aleatório a cada abertura e só aceita cabeçalhos `Host` locais, o que protege contra DNS rebinding.
- **Interface protegida**: `sandbox`, `contextIsolation`, sem integração com Node, CSP rígida, e links externos sempre abrem no seu navegador.

## Desempenho

- **Telegram**: os arquivos são lidos em pedaços de 512 KB, com até 4 pedaços baixados em paralelo à frente do player e um cache de 128 MB em memória. Passar o mouse sobre uma aula pré-carrega o começo e o fim dela, onde costuma ficar o índice do MP4, e a próxima aula é pré-carregada automaticamente. A conexão com os servidores de arquivos do Telegram é aberta já na inicialização.
- **Google Drive**: a mesma ideia, com pedaços de 2 MB, porque cada requisição ao Drive leva cerca de um segundo para começar. As árvores de pastas são lidas com 32 requisições em paralelo e ficam em cache.
- **O trabalho em segundo plano dá prioridade a você.** A varredura dos canais pausa enquanto você assiste ou abre um curso, para nunca disputar com o vídeo.
- O Telegram limita quantas requisições uma conta pode fazer (`FLOOD_WAIT`). O Lectern espera e tenta de novo sozinho. Uma primeira varredura grande só demora mais.

## Solução de problemas

<details>
<summary><b>Um canal em que eu entrei não aparece</b></summary>

Ele precisa de uma mensagem de índice do curso **fixada** (veja [o formato](#a-mensagem-de-índice-do-curso-telegram)). Canais novos são verificados assim que aparecem, mas um canal que já foi checado sem índice só é verificado de novo depois de 7 dias. Os grupos ficam ocultos por padrão; ative **Incluir grupos** no menu da conta.
</details>

<details>
<summary><b>"Não foi possível reproduzir. Formato não suportado?"</b></summary>

O Chromium toca MP4/H.264, WebM e a maioria dos MOV. MKV, AVI e alguns codecs (HEVC sem suporte de hardware) podem não tocar. Use **Mais → Baixar este vídeo** e abra no VLC ou em outro player.
</details>

<details>
<summary><b>Google Drive: "A conexão expirou"</b></summary>

Seu app do Google Cloud provavelmente está **Em teste**, e nesse modo o login expira em 7 dias. Publique o app (veja a dica em [Usando o Google Drive](#1-crie-suas-credenciais-do-google)) e conecte de novo.
</details>

<details>
<summary><b>Google Drive: algumas aulas aparecem com 🔒 "Bloqueado pelo dono"</b></summary>

O dono da pasta desativou os downloads para leitores. O Google não permite transmitir esses arquivos fora do drive.google.com, então o Lectern não tem como tocá-los. Peça ao dono ou assista pelo site do Drive.
</details>

<details>
<summary><b>Login do Google: "O Google não enviou o token de acesso contínuo"</b></summary>

Remova o acesso do Lectern em [myaccount.google.com/permissions](https://myaccount.google.com/permissions) e clique de novo em **Conectar com o Google**.
</details>

<details>
<summary><b>Telegram: "Muitas tentativas" / primeira varredura lenta</b></summary>

É o limite de requisições do Telegram (`FLOOD_WAIT`). Aguarde alguns minutos. O Lectern continua sozinho, e as próximas aberturas usam o cache.
</details>

<details>
<summary><b>Materiais terminados em .001, .002…</b></summary>

São partes de um mesmo arquivo compactado. Baixe todas para a mesma pasta e abra o `.001` com o 7‑Zip ou o WinRAR.
</details>

<details>
<summary><b>Como apago tudo e começo do zero?</b></summary>

Saia da conta no app e apague a pasta de dados listada em [Privacidade e segurança](#privacidade-e-segurança).
</details>

## Desenvolvimento

```bash
npm install     # dependências
npm start       # roda o app
npm test        # testes offline (não precisam de acesso ao Telegram nem ao Google)
```

Os testes (`test/run.js`) usam respostas simuladas do Telegram e do Google Drive e cobrem:

- leitura do índice do curso;
- streaming com HTTP Range (alinhamento, fronteiras de pedaço, faixas de sufixo, erro 416, cache de pedaços);
- referências de arquivo expiradas;
- as verificações de segurança do servidor local;
- OAuth do Google com PKCE (inclusive `state` errado);
- leitura das pastas do Drive (ordem, seções, invólucros, pacotes de cursos, atalhos);
- renovação e revogação de token;
- downloads bloqueados;
- traduções.

Tecnologias: **Electron 45**, **[GramJS](https://github.com/gram-js/gramjs)** (`telegram`) para o MTProto, a API REST v3 do Google Drive via `fetch`, e HTML/CSS/JS puro na interface. Não há framework nem bundler.

## Estrutura do projeto

```
main.js               processo principal: janela, IPC, migração da pasta de dados
preload.js            ponte segura entre a interface e o processo principal
src/telegram.js       Telegram: login, varredura dos canais, aulas, streaming por pedaços
src/course-index.js   leitura da mensagem fixada de índice do curso
src/drive.js          Google Drive: OAuth (PKCE), navegação/leitura das pastas, streaming
src/server.js         servidor HTTP local de mídia (Range, token, checagem de Host)
src/store.js          progresso, anotações, configurações, caches e segredos criptografados
src/lessons.js        títulos e ordenação das aulas
renderer/index.html   estrutura da interface
renderer/app.js       lógica da interface (início, cursos, página do curso, Drive, player)
renderer/i18n.js      traduções (EN, ES, PT-BR), compartilhadas com o processo principal
renderer/styles.css   estilos da interface
renderer/fonts/       fonte Urbanist (SIL OFL 1.1)
test/run.js           testes offline (npm test)
```

## Gerar instaladores

```bash
npm run dist          # Windows (instalador NSIS)
npm run dist:mac      # macOS (rode em um Mac)
npm run dist:linux    # Linux (AppImage)
```

Os instaladores ficam em `dist/`. Gere cada plataforma nela mesma. A assinatura de código não está configurada, então o SmartScreen do Windows e o Gatekeeper do macOS vão avisar na primeira abertura até que você assine as versões.

## Como contribuir

Issues e pull requests são bem-vindos.

1. Faça um fork do repositório e crie uma branch.
2. Mantenha a interface traduzida: adicione cada texto novo nos **três** idiomas em `renderer/i18n.js`.
3. Rode `npm test` e confira se passa.
4. Descreva o que mudou e como você testou.

Por favor, não abra issues perguntando onde encontrar cursos ou como contornar restrições. O Lectern só toca conteúdo que a sua conta já consegue acessar.

## Licença

O Lectern é distribuído sob a [Licença MIT](LICENSE).

A fonte **Urbanist** incluída no app é licenciada sob a [SIL Open Font License 1.1](renderer/fonts/OFL-Urbanist.txt).

## Agradecimentos

- [Electron](https://www.electronjs.org/)
- [GramJS](https://github.com/gram-js/gramjs), cliente MTProto do Telegram para JavaScript
- [Urbanist](https://github.com/coreyhu/Urbanist), de Corey Hu (SIL OFL 1.1)
- Interface inspirada em painéis de cursos modernos do Dribbble
