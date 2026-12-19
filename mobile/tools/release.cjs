// Publica uma atualização: sobe a versão, gera o APK release assinado e prepara a pasta `hosting/`
// (version.json + Lectern.apk). Depois: `firebase deploy --only hosting` (na raiz do repositório).
// Uso: node tools/release.cjs "o que mudou"   (opcional: --no-bump para só reempacotar)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const vp = path.join(root, 'version.json');
const v = JSON.parse(fs.readFileSync(vp, 'utf8'));
const notes = process.argv.slice(2).filter((a) => !a.startsWith('--')).join(' ');
if (!process.argv.includes('--no-bump')) {
  v.versionCode += 1;
  const p = String(v.versionName).split('.').map(Number);
  p[p.length - 1] = (p[p.length - 1] || 0) + 1;
  v.versionName = p.join('.');
  fs.writeFileSync(vp, JSON.stringify(v, null, 2) + '\n');
}
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: 'inherit', env: process.env, ...(process.platform === 'win32' ? { shell: 'bash' } : {}) });
run('npm run build', root);
run('npx cap sync android', root);
run(process.platform === 'win32' ? './gradlew assembleRelease -q' : './gradlew assembleRelease -q', path.join(root, 'android'));
const out = path.resolve(root, '..', 'hosting');
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(path.join(root, 'android/app/build/outputs/apk/release/app-release.apk'), path.join(out, 'Lectern.apk')); // vai para o GitHub Releases (o Firebase Spark não aceita APK)
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(out, 'Lectern.apk'))).digest('hex'); // o app confere o arquivo baixado contra este hash
const prev = (() => { try { return JSON.parse(fs.readFileSync(path.join(out, 'version.json'), 'utf8')); } catch { return {}; } })();
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ ...prev, versionCode: v.versionCode, versionName: v.versionName, url: 'https://github.com/wanderalvess/Lectern-fork/releases/latest', apk: 'https://github.com/wanderalvess/Lectern-fork/releases/latest/download/Lectern.apk', sha256, notes }, null, 2) + '\n');
console.log(`\nVersão ${v.versionName} (${v.versionCode}) pronta em hosting/. Publique com: firebase deploy --only hosting`);
