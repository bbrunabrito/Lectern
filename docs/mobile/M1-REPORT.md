# Relatório M1 — Extração do `core/`

**Data:** 2026-11-29  
**Status:** Concluído (sem regressões no desktop; sem commit)

---

## O que mudou

### M1.1 — Módulos puros em `core/`
Movidos de `src/` para `core/` (sem dependências de Electron ou Node):
- `core/lessons.js`
- `core/movies.js`
- `core/course-index.js`
- `core/sync.js`

### M1.2 — Interface de armazenamento (`core/storage.js`)
- Criado `core/storage.js` com `DEFAULT_SETTINGS`, `createDefaultData()` e `MemoryStorage` (contrato `get`, `set`, `getSecret`, `setSecret`, `delSecret`).
- `src/store.js` (`Store`) passou a usar `createDefaultData()` e `DEFAULT_SETTINGS` de `core/storage.js` e expõe `get(key)` / `set(key, value)` mantendo a persistência em `fs` + `safeStorage` no desktop.

### M1.3 — Desacoplamento de `TelegramService` (`core/telegram.js`)
- `TelegramService` movido para `core/telegram.js`.
- Substituído `EventEmitter` (`events`) por uma classe `Emitter` própria sem dependências.
- Removidos `fs` e `path` de `core/telegram.js`; cache de miniaturas e avatares agora é injetado via `thumbCache` (`has(key)` / `set(key, buf)`), com fallback em memória.
- `src/telegram.js` virou um adaptador fino de desktop que injeta `createFsThumbCache(dataDir)` e reexporta `core/telegram.js`.

### M1.4 — Imports do desktop
Atualizados os `require(...)` em:
- `main.js`
- `src/drive.js`
- `src/store.js`
- `src/telegram.js`
- `test/run.js`

---

## Testes

- **Antes (baseline):** `npm test` → **38 testes passaram**
- **Depois (pós-M1):** `npm test` → **38 testes passaram**

---

## O que ficou pendente
- **M2.1–M2.5:** Implementação dos adaptadores mobile (`window.api`, `localStorage`/IndexedDB + armazenamento seguro, Service Worker + `iterDownload`, fluxo de login na UI mobile, download de materiais).
- Nota: `core/telegram.js` ainda usa `require('../renderer/i18n')` (que já é JS puro compatível com browser) e `require('telegram')` (GramJS).
