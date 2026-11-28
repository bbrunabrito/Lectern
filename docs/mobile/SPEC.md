# Lectern Mobile — especificação

Status: rascunho · Escopo: Android primeiro, iOS depois · Idioma da UI: EN, ES, PT-BR (como o desktop)

## 1. Objetivo

Assistir aos cursos, filmes e séries do Lectern no celular, sem depender do PC, com o mesmo
progresso, anotações e bibliotecas do desktop (via conta online, já implementada em `src/sync.js`).

## 2. Decisões

| Tema | Decisão | Por quê |
|---|---|---|
| Casca do app | **Capacitor** (WebView) reaproveitando `renderer/` | A UI já é HTML/JS; evita reescrever em outro framework |
| Telegram | **GramJS rodando dentro do app** (WebSocket direto aos DCs do Telegram) | A sessão do Telegram nunca sai do aparelho; sem servidor |
| Vídeo | **Service Worker** que atende `Range` e baixa blocos com `iterDownload` | Equivalente ao `src/server.js` do desktop; `<video>` com seek normal |
| Armazenamento | `localStorage`/IndexedDB para dados; **Keystore/Keychain** (plugin de armazenamento seguro) para segredos | Substitui `fs` + `safeStorage` |
| Sincronização | `src/sync.js` como está (REST do Firebase) | Já funciona em WebView (usa `fetch`) |
| Google Drive | **Fora da v1** | O login hoje usa redirecionamento para `127.0.0.1`, que não existe no celular |
| Plataforma | Android na v1; iOS depende de Mac/Xcode e conta de desenvolvedor | Foco em entregar |

## 3. Arquitetura

O desktop tem 3 camadas: **renderer** (UI) → `window.api` (preload/IPC) → **serviços** no processo
principal (`telegram.js`, `store.js`, `sync.js`, `server.js`). No celular não há processo principal,
então os serviços rodam **no mesmo WebView**, e `window.api` chama os serviços diretamente.

```
renderer/ (UI, igual)  ->  window.api (adaptador mobile)  ->  core/ (telegram, store, sync, lessons, movies, course-index)
                                                                 |
                                                                 +- adapters/storage  (localStorage + armazenamento seguro)
                                                                 +- adapters/media    (Service Worker + iterDownload)
                                                                 +- adapters/platform (abrir link, baixar arquivo)
```

### Refatoração necessária (compartilhada com o desktop)
- Mover a lógica sem dependência de Electron para `core/` e importar de lá nos dois apps.
- Remover acoplamentos de plataforma dos serviços, injetando-os:
  - `fs`/`path` em `TelegramService` (cache de miniaturas, `dataDir`) → interface de armazenamento.
  - `EventEmitter` de `events` → `EventTarget` ou polyfill leve.
  - `require('telegram')` → import do pacote em modo navegador.
  - `Store` (`fs.writeFileSync`) → backend de armazenamento plugável.
- `window.api` mobile expõe os mesmos métodos de `preload.js`; os métodos de Drive devolvem "indisponível".

## 4. Requisitos funcionais (v1)

1. Configurar as credenciais da API do Telegram (apiId/apiHash) no próprio celular.
2. Login no Telegram por telefone + código + senha 2FA (fluxo do desktop).
3. Listar cursos (canais com índice fixado) e bibliotecas marcadas; abrir um curso e ver módulos/aulas.
4. Reproduzir vídeo com seek, retomar de onde parou, velocidade, próxima aula automática.
5. Salvar progresso e anotações; "Continuar assistindo".
6. Conta online: entrar/criar conta, sincronizar ao abrir e a cada mudança (mesmo comportamento do desktop).
7. Tela **Bibliotecas** (marcar canais de filmes/séries).
8. Baixar material (PDF/zip) para o armazenamento do celular.
9. Interface responsiva para telas estreitas e modo paisagem no player.

## 5. Requisitos não funcionais

- **Segurança:** sessão e credenciais do Telegram só no armazenamento seguro do aparelho; nada disso vai para a nuvem. A conta online sincroniza apenas progresso, anotações e bibliotecas.
- **Dados móveis:** aviso antes de reproduzir fora do Wi-Fi (opção "só Wi-Fi").
- **Bateria/memória:** limitar a taxa de requisições ao Telegram (como o desktop faz) e o tamanho do cache.
- **Offline:** abre o app e mostra cursos/progresso do cache; reprodução exige rede.
- **Privacidade:** nenhuma telemetria.

## 6. Riscos e pontos em aberto

| Risco | Mitigação / decisão pendente |
|---|---|
| GramJS em WebView: tamanho do bundle, WebSocket e `BigInt`/`crypto` no navegador | Prova de conceito antes de qualquer refatoração (tarefa M0) |
| Service Worker em WebView do Capacitor (esquema `https://localhost`) | Validar suporte a SW + `Range`; plano B: servidor HTTP local nativo via plugin |
| Reprodução em segundo plano / tela bloqueada | Avaliar plugin de mídia nativo; fora da v1 se complexo |
| Formatos de vídeo não suportados pelo WebView (ex.: MKV) | Mesmo limite do desktop; avisar e oferecer "abrir no Telegram" |
| Limites do Telegram (FLOOD_WAIT) com dois aparelhos ao mesmo tempo | Respeitar o backoff já existente |
| iOS | Decidir após o Android (exige Mac e conta Apple Developer) |
| Distribuição | **Decidido: APK direto** (uso pessoal, sem loja). Sem conta de desenvolvedor nem revisão de loja; atualização manual |

## 7. Critérios de aceite da v1

- Em um Android real, entrar no Telegram, abrir um curso e reproduzir um vídeo de 1 GB ou mais com seek, sem baixar tudo.
- O progresso feito no celular aparece no desktop, e vice-versa, em até ~1 minuto.
- Nenhuma regressão no desktop (`npm test` verde) depois da refatoração para `core/`.
