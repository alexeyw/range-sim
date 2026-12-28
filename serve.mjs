// Простой сервер для локального запуска: node serve.mjs [порт]
// С ключом --phone игру видно и с телефона в той же сети Wi-Fi. Наклон браузеры отдают только по https,
// поэтому сертификат сервер выписывает себе сам, и телефон один раз о нём предупредит.
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const phone = process.argv.includes('--phone');
const port = Number(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? (phone ? 8796 : 8795));
const PUBLIC = /^\/(index\.html|style\.css|(src|lib|models|sounds)\/[^.][^]*)?$/; // по сети отдаём только саму игру
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.wav': 'audio/wav', '.avif': 'image/avif', '.wasm': 'application/wasm' };

function answer(request, response) {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  const file = join(root, path === sep ? 'index.html' : path);
  try {
    if ((phone && !PUBLIC.test(path)) || !file.startsWith(root) || !statSync(file).isFile()) throw new Error('нет файла');
  } catch {
    response.writeHead(404).end('Не найдено');
    return;
  }
  response.writeHead(200, {
    'Content-Type': `${types[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`,
    'Cache-Control': 'no-store',
  });
  createReadStream(file).pipe(response);
}

if (!phone) createServer(answer).listen(port, '127.0.0.1', () => console.log(`Тир открыт: http://localhost:${port}`));
else {
  const addresses = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address);
  const folder = join(root, '.phone');
  const [key, cert] = ['key.pem', 'cert.pem'].map((name) => join(folder, name));
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const names = ['127.0.0.1', ...addresses].map((a) => `IP:${a}`).join(',');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=range-sim',
    '-addext', `subjectAltName=${names}`, '-keyout', key, '-out', cert], { stdio: 'ignore' });
  createSecureServer({ key: readFileSync(key), cert: readFileSync(cert) }, answer)
    .listen(port, () => console.log(`С телефона: ${addresses.map((a) => `https://${a}:${port}`).join(' или ')}`));
}
