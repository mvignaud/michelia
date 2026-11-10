// Copie le moteur de lecture des PDF (PDF.js) à la racine du site, pour qu'il soit servi par michel.beer
// lui-même : aucun script d'un autre site. À lancer après « expo export » (voir build:web).
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(racine, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs');
const cible = join(racine, 'dist/pdf.worker.min.mjs');
if (!existsSync(source)) {
  console.error('pdf-worker : ' + source + ' introuvable (npm ci fait ?)');
  process.exit(1);
}
copyFileSync(source, cible);
console.log('pdf-worker : copié dans dist/');
