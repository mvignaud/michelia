// Fonction « voix » : lit une réponse de Michel à voix haute avec ElevenLabs et renvoie l'audio (MP3).
// Réservée aux inscrits (jamais aux visiteurs anonymes), avec un quota de caractères par jour plus large
// pour les abonnés MichelIA+, et un plafond global du jour pour tenir la facture.
// Tout se règle dans app_config (voix_*) ; la clé ElevenLabs reste dans le secret ELEVENLABS_API_KEY.
// Rien n'est enregistré : ni le texte, ni l'audio. Seuls les compteurs de caractères le sont.
import "../_shared/sentry.ts";
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { corsHeaders, origineRefusee } from "../_shared/cors.ts";

const API = "https://api.elevenlabs.io/v1/text-to-speech";
const TIMEOUT_MS = 30_000;
// Texte reçu au-delà duquel on refuse sans réfléchir (une réponse de Michel fait rarement plus de 3 000).
const MAX_BODY_CHARS = 8000;
// Identifiant de voix ElevenLabs : lettres et chiffres.
const VOICE_ID = /^[A-Za-z0-9]{10,40}$/;

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

function reply(status: number, text: string, origin: string | null): Response {
  return new Response(text, {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "text/plain; charset=utf-8" },
  });
}

async function loadConfig(): Promise<Record<string, string>> {
  const { data, error } = await admin.from("app_config").select("key, value").like("key", "voix%");
  if (error) throw error;
  return Object.fromEntries(data.map((row) => [row.key, row.value]));
}

const nombre = (value: string | undefined, defaut: number) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : defaut;
};

// Ce que la voix ne doit pas lire tel quel : la mise en forme, les liens, les émojis,
// et deux ou trois mots que la synthèse écorche.
export function pourLaVoix(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/(www\.)?michel\.beer\S*/gi, "michel point beer")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/\*\*|__|\*|~~/g, "")
    .replace(/\p{Extended_Pictographic}️?/gu, "")
    .replace(/\bMichelIA\+/g, "Michel I A plus")
    .replace(/\bMichelIA\b/g, "Michel I A")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

// Coupe à la dernière fin de phrase avant la limite, pour ne pas s'arrêter au milieu d'un mot.
export function couper(text: string, max: number): string {
  if (text.length <= max) return text;
  const debut = text.slice(0, max);
  const fin = Math.max(debut.lastIndexOf(". "), debut.lastIndexOf("! "), debut.lastIndexOf("? "), debut.lastIndexOf("\n"));
  return (fin > max / 2 ? debut.slice(0, fin + 1) : debut.replace(/\s+\S*$/, "")).trim();
}

const LIMITE_JOUR = [
  "Hè, j'ai plus de voix pour aujourd'hui, j'ai trop causé. Lis-moi, ça marche aussi. Demain je te relis tout.",
  "Pétard, la gorge est sèche, con. Pour la voix, reviens demain ; pour l'écrit, je suis toujours là.",
];
const LIMITE_JOUR_MEMBRE = [
  "Ma voix, c'est quelques réponses par jour pour les inscrits. Avec MichelIA+, je te lis bien plus, hè. Sinon, à demain !",
];

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(origin) });
  if (req.method !== "POST") return reply(405, "Méthode non autorisée.", origin);
  if (origineRefusee(origin)) return reply(403, "Origine refusée.", origin);

  const jwt = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const { data: auth } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
  if (!auth.user) return reply(401, "Session manquante, recharge la page.", origin);
  if (auth.user.is_anonymous ?? true) {
    return reply(403, "Pour m'entendre causer, faut t'inscrire, con. C'est gratuit, et ça prend deux minutes.", origin);
  }

  let texte = "";
  try {
    const body = await req.json();
    const raw = (body as { text?: unknown })?.text;
    if (typeof raw === "string" && raw.length <= MAX_BODY_CHARS) texte = raw;
  } catch {
    // corps illisible : refusé juste en dessous
  }

  let config: Record<string, string>;
  try {
    config = await loadConfig();
  } catch (e) {
    console.error("voix: config", e);
    return reply(500, "Michel s'est éclairci la gorge trop fort, réessaie dans un moment.", origin);
  }
  const cle = Deno.env.get("ELEVENLABS_API_KEY");
  const voix = config.voix_id?.trim() ?? "";
  if (config.voix_active !== "true" || !cle || !VOICE_ID.test(voix)) {
    if (config.voix_active === "true") console.error("voix: ELEVENLABS_API_KEY ou voix_id manquant");
    return reply(503, "Ma voix est pas encore réglée, con. Ça vient, ça vient.", origin);
  }

  texte = couper(pourLaVoix(texte), nombre(config.voix_max_chars, 1000));
  if (!texte) return reply(400, "Y a rien à lire là-dedans, con.", origin);

  // Quota du jour en caractères (ce qu'ElevenLabs facture), compté avant l'appel et rendu en cas d'échec.
  const { data: plus } = await admin.rpc("michelia_plus", { p_user: auth.user.id });
  const limite = plus === true ? nombre(config.voix_jour_plus, 5000) : nombre(config.voix_jour_membre, 1000);
  const { data: quota, error: quotaError } = await admin.rpc("consume_voix", {
    p_user: auth.user.id,
    p_chars: texte.length,
    p_limit: limite,
    p_global_limit: nombre(config.voix_jour_global, 4000),
  });
  if (quotaError) {
    console.error("voix: quota", quotaError);
    return reply(500, "Michel s'est éclairci la gorge trop fort, réessaie dans un moment.", origin);
  }
  if (quota === "user_limit") return reply(429, pick(plus === true ? LIMITE_JOUR : LIMITE_JOUR_MEMBRE), origin);
  if (quota === "global_limit") {
    console.warn("voix: plafond global du jour atteint");
    return reply(429, "Miladiou, j'ai tant causé aujourd'hui que j'ai plus de voix. Je te réponds par écrit, et demain je te lis.", origin);
  }

  const rendre = () =>
    admin.rpc("rendre_voix", { p_user: auth.user!.id, p_chars: texte.length }).then(({ error }) => {
      if (error) console.error("voix: rendre", error);
    });

  const modele = config.voix_modele?.trim() || "eleven_multilingual_v2";
  let res: Response;
  try {
    res = await fetch(`${API}/${voix}?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": cle, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: texte,
        model_id: modele,
        // Seuls les modèles Flash et Turbo acceptent qu'on leur impose la langue.
        ...(/flash|turbo/.test(modele) && { language_code: "fr" }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    console.error("voix: ElevenLabs injoignable", e);
    await rendre();
    return reply(502, "J'ai la voix coincée dans le tuyau. Réessaie dans un moment, con.", origin);
  }
  if (!res.ok || !res.body) {
    console.error("voix: ElevenLabs", res.status, (await res.text().catch(() => "")).slice(0, 300));
    await rendre();
    return reply(502, "J'ai la voix coincée dans le tuyau. Réessaie dans un moment, con.", origin);
  }

  return new Response(res.body, {
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
    },
  });
});
