// Miniatura flutuante (picture-in-picture) do player.
// No Android quem encolhe é a Activity inteira (plugin nativo `Pip`); no navegador usa o PiP do próprio <video>.
import { Capacitor, registerPlugin } from '@capacitor/core';

const native = Capacitor.getPlatform() === 'android';
const Pip = native ? registerPlugin('Pip') : null;

let supported = native ? null : !!document.pictureInPictureEnabled;
if (native) Pip.isSupported().then((r) => { supported = !!r.supported; }, () => { supported = false; });

// Enquanto não chega a resposta do nativo, assume que há suporte (Android 8+ quase sempre tem).
export const pipSupported = () => supported !== false;

// Avisa o nativo se há vídeo tocando (sair do app com o Home vira miniatura) e a proporção dele.
export function pipSetState(active, video) {
  if (!native) return;
  Pip.setState({ active: !!active, width: (video && video.videoWidth) || 0, height: (video && video.videoHeight) || 0 }).catch(() => {});
}

// Entra na miniatura; devolve false se não deu.
export async function pipEnter(video) {
  try {
    if (native) return !!(await Pip.enter()).entered;
    await video.requestPictureInPicture();
    return true;
  } catch { return false; }
}

// A página inteira vira a miniatura: `body.pip` esconde os controles e deixa só o vídeo.
if (native) {
  Pip.addListener('pipChange', (d) => {
    document.body.classList.toggle('pip', !!d.active);
    const v = document.getElementById('m-video');
    if (d.closed && v) v.pause(); // miniatura fechada: não continua tocando escondido
  });
}
