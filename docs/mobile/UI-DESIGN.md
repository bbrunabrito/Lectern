# Lectern Mobile — design da interface (mobile-first)

Substitui o uso do `renderer/app.js` do desktop no celular. A UI nova fica em `mobile/src/ui/` e usa o mesmo `window.api` de `mobile/src/api.js` (contrato inalterado). Não alterar o desktop.

Referência visual (canvas privado do Claude): https://claude.ai/artifact/7UB7QL8LhpJcKte2ZitpFG — este arquivo é a versão em texto.

## Princípios
- Tema escuro de streaming, uma coluna, polegar primeiro, tela de 360–430 px de largura.
- Navegação por barra de abas inferior (4 abas). Telas de detalhe (Curso, Player) escondem a barra e têm botão Voltar de 44 px.
- Alvos de toque >= 44 px. Fonte base 16 px em campos (evita zoom no Android). Respeitar `env(safe-area-inset-*)`.
- Sem emojis; ícones SVG inline com traço de 1.8 px. Textos em PT-BR via `renderer/i18n.js` (EN/ES/PT já existem; criar chaves novas nos 3 idiomas).
- Contraste mínimo 4.5:1 para texto.

## Tokens
| Token | Valor |
|---|---|
| Fundo | `#0B0C10` |
| Superfície | `#14161D` · elevada `#1C1F29` · barra `#101218` |
| Borda | `rgba(255,255,255,0.08)` |
| Texto | `#F2F3F7` · secundário `#9AA0B2` · suave `#C5C9D8` |
| Acento | `#7C8CFF` (texto sobre acento: `#0B0C10`) |
| Sucesso | `#34D399` · Perigo `#F87171` |
| Fonte | Inter (400/500/600/700), com fallback `system-ui` |
| Raios | cards 14–20, botões 14, chips 22 (pílula), switches 16 |
| Título de tela | 26 px / 700 · seção 17 px / 700 · rótulo de seção 13 px / 600 em caixa alta |

## Telas

### 1. Início (aba Início)
- Topo: logo "▶ Lectern" e avatar de 44 px que abre Conta.
- **Continuar assistindo:** card grande (capa 176 px, título "Série · Temporada", subtítulo "Episódio · áudio", botão play de 52 px, barra de progresso de 4 px). Toque abre o Player.
- Chips: Todos / Cursos / Filmes / Séries (Filmes e Séries levam às bibliotecas).
- **Seus cursos:** carrossel horizontal de capas 132×176 com legenda de progresso. Link "Ver todos".

### 2. Cursos (aba Cursos)
- Título, campo de busca (48 px), chips Todos / Em andamento / Concluídos com contagem.
- Grade de 2 colunas: capa 190 px, barra de progresso, "N episódios · N temporadas" ou "N aulas · N módulos".

### 3. Curso / série (detalhe)
- Capa de 230 px com botão Voltar; título 28 px; meta "N episódios · N temporadas · N% assistido".
- Botão principal grande: "Continuar · Temporada 2, Episódio 26".
- Seletor de temporada/módulo em chips (as seções vêm de `lesson.section`; sem seção, lista única).
- Lista de aulas: miniatura 112×64 com barra de progresso, título, duração e estado (assistido com check, "parou em 14:20").

### 4. Player (paisagem)
- Tela cheia em paisagem; controles aparecem/somem ao tocar.
- Topo: voltar, título e episódio, botão de anotações, velocidade (1x).
- Centro: -10 s, play/pause (76 px), +10 s. Rodapé: tempo, barra de busca com alça de 20 px, "Próximo: ...".
- Retomar da posição salva (`getProgress`); salvar com `setProgress` a cada ~5 s e ao sair. Respeitar o aviso de dados móveis (`attachCellularGuard`).

### 5. Login do Telegram (3 passos curtos)
- Barra de passos (3 segmentos). Passo 1: credenciais API ID/API Hash. Passo 2: telefone com DDI. Passo 3: código e, se pedir, senha 2FA (tela separada).
- Texto de privacidade: a sessão fica só neste aparelho. Eventos: `login-ask`, `login-error`, `login-failed`, `login-done`.

### 6. Conta online (aba Conta)
- Estado conectado: avatar, e-mail, "última sincronização", botões "Sincronizar agora" e "Sair da conta".
- Estado desconectado: campos E-mail e Senha, botões Entrar e Criar conta.
- Nota do que é sincronizado (progresso, anotações, cursos dispensados, bibliotecas).

### 7. Bibliotecas (aba Bibliotecas)
- Texto de ajuda, busca de canal, lista com ícone, nome, tipo/contagem e **switch** de 52×32 (`setLibrary`). Canais que já são cursos aparecem sem switch.

### 8. Ajustes
- Reprodução: Só no Wi-Fi, Próxima aula automática, Velocidade padrão.
- Geral: Idioma, Incluir grupos, Credenciais do Telegram. Botão "Sair do Telegram neste aparelho" (perigo).

## Aceite
- Nenhuma barra de rolagem horizontal; nada cortado em 360 px de largura.
- Navegar pelas 4 abas, abrir um curso, tocar uma aula e voltar funciona só com toque.
- O desktop continua com `npm test` verde (38 testes).
