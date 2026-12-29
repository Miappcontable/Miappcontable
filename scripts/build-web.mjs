import { cp, mkdir, rm } from 'node:fs/promises';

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
console.log('Web assets copied to www/.');
