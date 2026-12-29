import { cp, mkdir, rm } from 'node:fs/promises';
import { build } from 'esbuild';

const files = [
  'index.html',
  'assistant.js',
  'offline.js',
  'sw.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png'
];

await rm('www', { recursive: true, force: true });
await mkdir('www', { recursive: true });
for (const file of files) await cp(file, `www/${file}`);

await build({
  entryPoints: ['native/voice-bridge.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  outfile: 'www/native-voice-bridge.js'
});
console.log('Web assets and bundled native voice bridge copied to www/.');
