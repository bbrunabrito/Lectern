# Lectern Mobile — tarefas

Legenda: **[P]** pode rodar em paralelo · tamanho: S (até meio dia) · M (1–2 dias) · L (3+ dias)

## M0 — Prova de conceito (decide o resto)
- [ ] **M0.1 (M)** Projeto Capacitor mínimo (Android) rodando no emulador/aparelho.
- [ ] **M0.2 (M)** GramJS no WebView: conectar, fazer login e listar canais.
- [ ] **M0.3 (M)** Service Worker servindo um vídeo do Telegram com `Range` e seek. Se falhar: plano B (servidor HTTP local nativo).
- **Saída:** relatório curto com "segue / muda de plano".

## M1 — Extrair `core/` (sem quebrar o desktop)
- [ ] **M1.1 (M)** Criar `core/` e mover `lessons`, `movies`, `course-index`, `sync` (já sem Electron).
- [ ] **M1.2 (M)** Interface de armazenamento (`get/set/secret`); o `Store` do desktop vira uma implementação.
- [ ] **M1.3 (L)** Desacoplar `TelegramService` de `fs`/`path`/`events`; injetar armazenamento e cache de miniaturas.
- [ ] **M1.4 (S)** Desktop passa a importar de `core/`; `npm test` continua verde.
- **Depende de:** M0 aprovado. Estes itens são a base de tudo abaixo.

## M2 — App mobile funcional
- [ ] **M2.1 (M)** `window.api` mobile (mesmos métodos do `preload.js`; Drive indisponível). **[P]**
- [ ] **M2.2 (M)** Armazenamento: localStorage/IndexedDB + armazenamento seguro para segredos. **[P]**
- [ ] **M2.3 (L)** Reprodução: Service Worker + `iterDownload`, pré-carga do início da aula, tratamento de erros.
- [ ] **M2.4 (M)** Fluxo de credenciais e login do Telegram (telefone, código, 2FA) na UI mobile.
- [ ] **M2.5 (S)** Abrir links externos e baixar materiais para o aparelho. **[P]**

## M3 — Interface mobile
- [ ] **M3.1 (M)** Layout responsivo: navegação inferior, cards em coluna, lista de aulas em tela cheia. **[P]**
- [ ] **M3.2 (M)** Player: paisagem/tela cheia, gestos de seek, retomar posição, velocidade.
- [ ] **M3.3 (S)** Telas Bibliotecas e Conta online adaptadas ao toque. **[P]**
- [ ] **M3.4 (S)** Opção "só Wi-Fi" e aviso de dados móveis.

## M4 — Qualidade e entrega
- [ ] **M4.1 (M)** Testes do `core/` (reaproveitar os testes atuais) + teste manual em 2 aparelhos.
- [ ] **M4.2 (S)** Ícone, nome, splash e build de **APK assinado** com chave própria (distribuição direta; guardar a chave de assinatura com segurança, fora do repositório).
- [ ] **M4.3 (S)** Documentar a instalação no README (EN e PT-BR).

## Depois da v1
- [ ] Google Drive no celular (login PKCE com esquema próprio).
- [ ] iOS (Mac + Xcode + conta Apple Developer).
- [ ] Reprodução em segundo plano / Picture-in-Picture.
- [ ] Sincronizar a lista de cursos e aulas na nuvem (hoje só progresso, notas e bibliotecas).

## Ordem sugerida
M0 → M1 → (M2.1, M2.2, M2.5, M3.1, M3.3 em paralelo) → M2.3 → M2.4 → M3.2 → M3.4 → M4.
