// Prefixo dos endereços que o Service Worker atende (stream de vídeo/áudio e avatares).
// No app Android a base é "/"; na versão web (PWA) ela fica em "/app/", então o prefixo acompanha.
export const SW_BASE = String(import.meta.env.BASE_URL || '/').replace(/\/$/, '') + '/sw-video';
