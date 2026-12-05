export function attachCellularGuard(store) {
  document.addEventListener('play', (e) => {
    const video = e.target;
    if (!(video instanceof HTMLVideoElement)) return;
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const isCellular = conn && conn.type === 'cellular';
    if (!isCellular) return;

    const wifiOnly = !!store.data.settings.wifiOnly;
    if (wifiOnly) {
      video.pause();
      alert('Modo "Só Wi-Fi" ativado. Conecte-se ao Wi-Fi para reproduzir.');
      return;
    }

    if (!video.dataset.cellularAck) {
      video.pause();
      if (confirm('Você está usando dados móveis. Deseja reproduzir o vídeo mesmo assim?')) {
        video.dataset.cellularAck = '1';
        video.play().catch(() => {});
      }
    }
  }, true);
}
