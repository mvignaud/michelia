// Fichiers que Michel prépare (tableur, Word, texte, agenda) et documents que la personne lui joint.
// Web seulement pour l'instant : les applis suivront avec un prochain build.
import { Platform } from 'react-native';

export type Fichier = { nom: string; format: 'csv' | 'doc' | 'txt' | 'md' | 'ics' | 'json' | 'svg'; contenu: string };

const TYPES: Record<Fichier['format'], { ext: string; mime: string }> = {
  csv: { ext: 'csv', mime: 'text/csv;charset=utf-8' },
  doc: { ext: 'doc', mime: 'application/msword' },
  txt: { ext: 'txt', mime: 'text/plain;charset=utf-8' },
  md: { ext: 'md', mime: 'text/markdown;charset=utf-8' },
  ics: { ext: 'ics', mime: 'text/calendar;charset=utf-8' },
  json: { ext: 'json', mime: 'application/json;charset=utf-8' },
  svg: { ext: 'svg', mime: 'image/svg+xml' },
};

export const fichiersOk = Platform.OS === 'web';
export const nomFichier = (f: Fichier) => `${f.nom}.${TYPES[f.format].ext}`;

// Vérifie le format reçu du serveur avant d'en faire un fichier.
export function fichiersValides(valeur: unknown): Fichier[] {
  if (!Array.isArray(valeur)) return [];
  return valeur
    .filter((f): f is Fichier =>
      !!f && typeof f.nom === 'string' && typeof f.contenu === 'string' && f.format in TYPES)
    .slice(0, 3);
}

export function telecharger(f: Fichier) {
  if (!fichiersOk) return;
  // Un fichier CSV avec BOM s'ouvre avec les accents dans Excel ; un document Word est du HTML.
  const corps =
    f.format === 'csv'
      ? '﻿' + f.contenu
      : f.format === 'doc'
        ? `<html><head><meta charset="utf-8"></head><body>${f.contenu}</body></html>`
        : f.contenu;
  const url = URL.createObjectURL(new Blob([corps], { type: TYPES[f.format].mime }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nomFichier(f);
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Document joint à une question : texte lu sur l'appareil, jamais envoyé ailleurs qu'à Michel.
export type Document = { nom: string; texte: string };
const MAX_OCTETS = 300_000;
const LISIBLES = /\.(txt|md|csv|json|html?|xml|ics|log)$/i;

export function choisirDocument(): Promise<Document | undefined> {
  return new Promise((resolve, reject) => {
    if (!fichiersOk) return resolve(undefined);
    const champ = document.createElement('input');
    champ.type = 'file';
    champ.accept = '.txt,.md,.csv,.json,.html,.htm,.xml,.ics,.log,text/plain';
    champ.onchange = async () => {
      const fichier = champ.files?.[0];
      if (!fichier) return resolve(undefined);
      if (!LISIBLES.test(fichier.name) && !fichier.type.startsWith('text/')) {
        return reject(new Error('Je sais lire le texte, les tableaux CSV et le JSON, con. Pas les PDF ni les Word pour l’instant : colle le texte.'));
      }
      if (fichier.size > MAX_OCTETS) return reject(new Error('Ton document est trop gros pour mes lunettes. Coupe-le en morceaux.'));
      resolve({ nom: fichier.name.slice(0, 80), texte: await fichier.text() });
    };
    champ.oncancel = () => resolve(undefined);
    champ.click();
  });
}
