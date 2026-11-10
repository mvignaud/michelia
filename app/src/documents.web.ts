// Lecture des PDF, Word, Excel et PowerPoint : web seulement (le trombone). Les applis iPhone et Android
// prennent documents.ts, un bouchon : pdfjs-dist (membres privés de classe) ne se compile pas avec Hermes,
// et ces bibliothèques alourdiraient les applis pour rien.
const MAX_TEXTE = 150_000;
const MAX_PAGES = 60;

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
