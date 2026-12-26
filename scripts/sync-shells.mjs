import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const distDir = path.join(rootDir, 'dist');
const targetDir = path.join(rootDir, 'harmonyos', 'entry', 'src', 'main', 'resources', 'rawfile', 'www');

if (!fs.existsSync(distDir)) {
  console.error(`[sync-shells] Error: "${distDir}" does not exist. Run "npm run build:web" first.`);
  process.exit(1);
}

if (fs.existsSync(targetDir)) {
  fs.rmSync(targetDir, { recursive: true, force: true });
}

fs.mkdirSync(targetDir, { recursive: true });
fs.cpSync(distDir, targetDir, { recursive: true });

console.log(`[sync-shells] Synced dist/ -> ${path.relative(rootDir, targetDir)}`);
