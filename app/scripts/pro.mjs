// Construit pro.michel.beer (Michel Pro) dans dist-pro : pages statiques de app/pro + appli.json (réglages publics).
// Lancé par npm run build:pro (commande de build du projet Cloudflare Pages « michelia-pro », dossier de sortie dist-pro).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { construirePagesPro } from './pro-pages.mjs';

fs.rmSync('dist-pro', { recursive: true, force: true });
fs.cpSync('pro', 'dist-pro', { recursive: true });
// Pages publiques (accueil, tarifs, installation), plan du site et robots.txt.
const pages = construirePagesPro('dist-pro');
execFileSync('node', ['scripts/appli-json.mjs', 'dist-pro'], { stdio: 'inherit' });
console.log(`Michel Pro construit dans dist-pro (${pages.length} pages publiques).`);
