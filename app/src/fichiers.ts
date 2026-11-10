// Fichiers que Michel prépare (tableur, Word, texte, agenda) et documents que la personne lui joint.
// Web seulement pour l'instant : les applis suivront avec un prochain build.
import { Platform } from 'react-native';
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
const MAX_TEXTE = 150_000;
const MAX_PAGES = 60;
const BINAIRES = /\.(pdf|docx|xlsx|pptx)$/i;

const entites = (t: string) =>
  t
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');

// PDF : le texte de chaque page (jamais l'image : un PDF scanné reste illisible pour Michel).
async function textePdf(fichier: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
  const pages: string[] = [];
  let total = 0;
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES) && total < MAX_TEXTE; n++) {
    const contenu = await (await doc.getPage(n)).getTextContent();
    let page = '';
    for (const item of contenu.items as { str?: string; hasEOL?: boolean }[]) {
      page += (item.str ?? '') + (item.hasEOL ? '\n' : ' ');
    }
    pages.push(`--- Page ${n} ---\n${page.trim()}`);
    total += page.length;
  }
  await doc.cleanup();
  return pages.join('\n\n');
}

// Word, Excel et PowerPoint (.docx, .xlsx, .pptx) sont des archives zip de XML : on en tire le texte.
async function texteOffice(fichier: File): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await fichier.arrayBuffer());
  const lire = async (chemin: string) => (await zip.file(chemin)?.async('string')) ?? '';
  const nom = fichier.name.toLowerCase();

  if (nom.endsWith('.docx')) {
    return entites((await lire('word/document.xml')).replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, ''));
  }

  if (nom.endsWith('.pptx')) {
    const diapos = Object.keys(zip.files)
      .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
      .sort((a, b) => Number(a.match(/(\d+)/)![1]) - Number(b.match(/(\d+)/)![1]));
    const sorties: string[] = [];
    for (const [i, f] of diapos.entries()) {
      const xml = await lire(f);
      const textes = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => entites(m[1]));
      sorties.push(`--- Diapositive ${i + 1} ---\n${textes.join('\n')}`);
    }
    return sorties.join('\n\n');
  }

  // .xlsx : chaque feuille devient un tableau CSV (séparateur point-virgule).
  const partages = [...(await lire('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    entites([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join('')),
  );
  const feuilles = Object.keys(zip.files)
    .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/(\d+)/)![1]) - Number(b.match(/(\d+)/)![1]));
  const colonne = (ref: string) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const sorties: string[] = [];
  for (const [i, f] of feuilles.entries()) {
    const xml = await lire(f);
    const lignes: string[] = [];
    for (const ligne of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cases: string[] = [];
      for (const c of ligne[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = c[1].match(/r="([A-Z]+\d+)"/)?.[1];
        const type = c[1].match(/t="(\w+)"/)?.[1];
        const corps = c[2] ?? '';
        const v = corps.match(/<v>([^<]*)<\/v>/)?.[1] ?? corps.match(/<t[^>]*>([^<]*)<\/t>/)?.[1] ?? '';
        cases[ref ? colonne(ref) : cases.length] = type === 's' ? (partages[Number(v)] ?? '') : entites(v);
      }
      lignes.push(Array.from(cases, (x) => (x ?? '').replace(/[;\n]/g, ' ')).join(';'));
    }
    sorties.push(`--- Feuille ${i + 1} ---\n${lignes.join('\n')}`);
  }
  return sorties.join('\n\n');
}

export async function texteDepuis(fichier: File): Promise<string> {
  const texte = /\.pdf$/i.test(fichier.name) ? await textePdf(fichier) : await texteOffice(fichier);
  if (!texte.trim()) {
    throw new Error('Pas un mot de texte là-dedans, con : un scan ? Je lis le texte, pas les images de texte.');
  }
  return texte.slice(0, MAX_TEXTE);
}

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
