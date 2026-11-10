// Fichiers que Michel prépare (tableur, Word, texte, agenda) et documents que la personne lui joint.
// Web seulement pour l'instant : les applis suivront avec un prochain build.
import { Platform } from 'react-native';
import { texteDepuis } from './documents';
import type { Photo } from './photo';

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
// Une image choisie à la place (JPEG, PNG, WebP) devient une photo, comme avec le bouton appareil photo.
export type Document = { nom: string; texte: string };
export type Joint = { document: Document } | { photo: Photo };
const MAX_OCTETS = 300_000;
const LISIBLES = /\.(txt|md|csv|json|html?|xml|ics|log)$/i;

const MAX_COTE = 1024;

// Réduit une image choisie dans le sélecteur de fichiers : JPEG de 1 024 px de côté au plus, comme les photos.
async function photoDepuisFichier(fichier: File): Promise<Photo> {
  const bitmap = await createImageBitmap(fichier).catch(() => {
    throw new Error('Hòu, ton image est illisible. Essaie avec un JPEG ou un PNG.');
  });
  const echelle = Math.min(1, MAX_COTE / Math.max(bitmap.width, bitmap.height));
  const largeur = Math.max(1, Math.round(bitmap.width * echelle));
  const hauteur = Math.max(1, Math.round(bitmap.height * echelle));
  const toile = document.createElement('canvas');
  toile.width = largeur;
  toile.height = hauteur;
  const contexte = toile.getContext('2d');
  if (!contexte) throw new Error('Hòu, ton image est restée coincée dans le tuyau.');
  // Fond blanc : un PNG transparent ne devient pas noir en JPEG.
  contexte.fillStyle = '#fff';
  contexte.fillRect(0, 0, largeur, hauteur);
  contexte.drawImage(bitmap, 0, 0, largeur, hauteur);
  bitmap.close();
  const data = toile.toDataURL('image/jpeg', 0.7).split(',')[1];
  return { media_type: 'image/jpeg', data, width: largeur, height: hauteur };
}

const MAX_OCTETS_BINAIRE = 15_000_000;
const BINAIRES = /\.(pdf|docx|xlsx|pptx)$/i;

export function choisirDocument(): Promise<Joint | undefined> {
  return new Promise((resolve, reject) => {
    if (!fichiersOk) return resolve(undefined);
    const champ = document.createElement('input');
    champ.type = 'file';
    champ.accept =
      '.txt,.md,.csv,.json,.html,.htm,.xml,.ics,.log,.pdf,.docx,.xlsx,.pptx,text/plain,image/jpeg,image/png,image/webp';
    champ.onchange = async () => {
      const fichier = champ.files?.[0];
      if (!fichier) return resolve(undefined);
      try {
        if (/^image\/(jpeg|png|webp)$/.test(fichier.type)) {
          return resolve({ photo: await photoDepuisFichier(fichier) });
        }
        if (BINAIRES.test(fichier.name)) {
          if (fichier.size > MAX_OCTETS_BINAIRE) return reject(new Error('Ton document est trop gros pour mes lunettes. Coupe-le en morceaux.'));
          return resolve({ document: { nom: fichier.name.slice(0, 80), texte: await texteDepuis(fichier) } });
        }
        if (!LISIBLES.test(fichier.name) && !fichier.type.startsWith('text/')) {
          return reject(new Error('Je sais lire les PDF, Word, Excel, PowerPoint, le texte, le CSV, le JSON et les images. Pour le reste, colle le texte.'));
        }
        if (fichier.size > MAX_OCTETS) return reject(new Error('Ton document est trop gros pour mes lunettes. Coupe-le en morceaux.'));
        resolve({ document: { nom: fichier.name.slice(0, 80), texte: await fichier.text() } });
      } catch (e) {
        reject(e);
      }
    };
    champ.oncancel = () => resolve(undefined);
    champ.click();
  });
}
