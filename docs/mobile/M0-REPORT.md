# Relatório M0 — Prova de Conceito (Lectern Mobile)

**Data:** 2026-11-29  
**Dispositivo de teste:** Android físico (`LF85PZCIJNBY4XIV`, via USB)  
**Decisão:** **Seguir com o plano** (Capacitor + GramJS no WebView + Service Worker para `Range`).

---

## Resumo dos resultados

### M0.1 — Projeto Capacitor mínimo (`mobile/`)
- **Status:** **Funcionou**
- Projeto criado em `mobile/` com `@capacitor/core`, `@capacitor/android`, `vite`, `vite-plugin-node-polyfills`, `telegram` (`^2.26.22`) e `big-integer`.
- Build web (`vite build`) gerado em ~625 ms (bundle ~1,55 MB / ~440 kB gzip).
- Build Android (`gradlew.bat assembleDebug` com JDK 21) e instalação via `adb` no aparelho físico funcionaram normalmente.

### M0.2 — GramJS no WebView
- **Status:** **Parcialmente validado (conexão e login OK)**
- **O que funcionou:** `TelegramClient` com `useWSS: true` conectou aos servidores do Telegram e concluiu a autenticação no WebView Android (WebSocket, `BigInt` e `crypto.subtle` operacionais).
- **O que falhou / pendente:** Ao tocar em **Listar Canais**, os canais não foram listados na tela de PoC (requer investigação rápida na etapa M1/M2 — provavelmente filtro `isChannel`/`isGroup` ou estado da Promise de `client.start()`).

### M0.3 — Service Worker com `Range`
- **Status:** **Funcionou**
- **O que funcionou:** O Service Worker (`public/sw.js`) registrou com sucesso no esquema `https://localhost` do Capacitor WebView e respondeu requisições `Range: bytes=100-1123` com **`status 206 Partial Content`** e `Content-Range`.
- **Observação:** Não foi necessário recorrer ao plano B (servidor HTTP local nativo). Na etapa M2.3, falta apenas conectar o `sw.js` ao `iterDownload` do GramJS para streaming real de vídeo `<video>` com seek.

---

## Conclusão

**Seguimos com o plano original** definido em `docs/mobile/SPEC.md`:
1. Manter Capacitor + Vite + `vite-plugin-node-polyfills`.
2. Manter GramJS rodando diretamente no WebView.
3. Manter Service Worker para atender `Range` (`206 Partial Content`) no player `<video>`.
4. Próximo passo: iniciar **M1** (extrair `core/` sem quebrar o desktop).
