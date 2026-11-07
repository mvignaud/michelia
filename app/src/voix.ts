import { Platform } from 'react-native';
import { SUPABASE_ANON_KEY, SUPABASE_URL, getAccessToken, supabase } from './supabase';

// La voix de Michel : la fonction « voix » lit une réponse avec ElevenLabs et renvoie un MP3.
// Pour l'instant sur le web seulement (site, bureau, extension) ; les applis suivront avec un build.
// Chaque réponse n'est lue qu'une fois par visite : la réécouter rejoue l'audio gardé ici,
// sans repasser par ElevenLabs ni recompter le quota.

export const VOIX_POSSIBLE = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.Audio === 'function';

const gardes = new Map<string, string>();
const MAX_GARDES = 20;
let enCours: { id: string; audio: HTMLAudioElement } | null = null;
// Chaque arrêt ou nouvelle écoute change de génération : un audio arrivé après coup ne parle pas.
let generation = 0;

// Le bouton « Écouter » ne sort que si la voix est ouverte (voix_active et une voix choisie).
export async function voixOuverte(): Promise<boolean> {
  if (!VOIX_POSSIBLE) return false;
  const { data, error } = await supabase.rpc('voix_ouverte');
  return !error && data === true;
}

async function chercher(texte: string): Promise<string> {
  const token = await getAccessToken();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/voix`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: texte }),
  });
  if (!res.ok) {
    const message = await res.text().catch(() => '');
    throw new Error(message || "J'ai la voix coincée dans le tuyau. Réessaie dans un moment, con.");
  }
  return URL.createObjectURL(await res.blob());
}

// Un seul lecteur pour toute la page. Sur iPhone (Safari, Chrome…), un son ne peut partir que pendant
// l'appui lui-même : on « déverrouille » donc ce lecteur avec un silence au moment du clic, puis on lui
// donne le vrai audio une fois arrivé de chez ElevenLabs, plusieurs secondes après.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
let lecteur: HTMLAudioElement | null = null;

function deverrouiller(): HTMLAudioElement {
  lecteur ??= new window.Audio();
  lecteur.onended = null;
  lecteur.onerror = null;
  lecteur.src = SILENCE;
  lecteur.play().catch(() => undefined);
  return lecteur;
}

// play() peut rester en suspens sur certains navigateurs : au bout de 10 s, on abandonne.
function jouer(audio: HTMLAudioElement): Promise<void> {
  return Promise.race([
    audio.play(),
    new Promise<void>((_, rejeter) => setTimeout(() => rejeter(new Error('lecture bloquée')), 10_000)),
  ]);
}

export function arreter() {
  generation += 1;
  enCours?.audio.pause();
  enCours = null;
}

// Lit la réponse `id` ; si c'est déjà elle qui parle, la coupe. `fini` est appelé quand elle se tait.
// Renvoie vrai si la réponse s'est mise à parler. À appeler directement dans l'appui (sans attendre avant).
export async function ecouter(id: string, texte: string, fini: () => void): Promise<boolean> {
  if (enCours?.id === id) {
    arreter();
    fini();
    return false;
  }
  arreter();
  const audio = deverrouiller();
  const ticket = generation;
  let url = gardes.get(id);
  if (!url) {
    url = await chercher(texte);
    gardes.set(id, url);
    if (gardes.size > MAX_GARDES) {
      const [plusVieux, vieilleUrl] = gardes.entries().next().value as [string, string];
      gardes.delete(plusVieux);
      URL.revokeObjectURL(vieilleUrl);
    }
  }
  // Coupé (déconnexion, autre réponse) pendant le chargement : on se tait.
  if (ticket !== generation) {
    fini();
    return false;
  }
  audio.src = url;
  enCours = { id, audio };
  const fin = () => {
    if (enCours?.audio !== audio || audio.src !== url) return;
    enCours = null;
    fini();
  };
  audio.onended = fin;
  audio.onerror = fin;
  try {
    await jouer(audio);
    return true;
  } catch {
    audio.pause();
    fin();
    throw new Error('Ton navigateur veut pas me laisser parler. Réessaie en cliquant encore, con.');
  }
}
