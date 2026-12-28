// Сжимает картинки из assets/out/ в models/*.avif: node assets/pack.mjs. Нужен ffmpeg (путь можно задать в FFMPEG).
// Рельефу нужен полный цвет: наклон записан в нём, и обычное для фотографий прореживание стёрло бы зерно.
import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const [from, to] = [here('out/'), here('../models/')];
const run = promisify(execFile);
const FULL = 'scale=in_range=full:out_range=full:out_color_matrix=bt601';
const KINDS = [
  [/_light\.jpg$/, 3, `${FULL},format=yuv444p`], // плавный свет: сильнее сжать — пойдёт ступеньками
  [/_normal\.jpg$/, 10, `${FULL},format=yuv444p`],
  [/_rough\.jpg$/, 10, 'format=gbrp,extractplanes=g,setparams=colorspace=smpte170m:range=pc'], // игра читает только зелёный канал
  [/\.jpg$/, 12, `${FULL},format=yuv420p`],
];

const list = readdirSync(from, { recursive: true }).filter((f) => f.endsWith('.jpg'));
let before = 0, after = 0;
async function worker() {
  for (let file = list.pop(); file; file = list.pop()) {
    const [, quality, filter] = KINDS.find(([name]) => name.test(file));
    const out = join(to, file.replace('.jpg', '.avif'));
    mkdirSync(dirname(out), { recursive: true });
    await run(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-i', join(from, file), '-vf', filter,
      '-c:v', 'libaom-av1', '-still-picture', '1', '-crf', String(quality), '-b:v', '0', '-cpu-used', '6',
      '-color_range', 'pc', '-colorspace', 'smpte170m', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', out]);
    before += statSync(join(from, file)).size;
    after += statSync(out).size;
  }
}
await Promise.all(Array.from({ length: Math.ceil(cpus().length / 2) }, worker));
console.log(`картинки: было ${(before / 1048576).toFixed(1)} МБ, стало ${(after / 1048576).toFixed(1)} МБ`);
