// Fonction « pro-sources » : le professionnel nourrit Michel Pro depuis son espace (pro.michel.beer).
// POST { client_id, action, … } avec le JWT du pro (verify_jwt = true, puis propriétaire vérifié ici) :
// - faq      { question, reponse }  → une fiche de FAQ
// - texte    { titre, texte }       → un document déjà converti en texte (PDF/Word lus dans le navigateur)
// - site     { url? }               → explore le site : sitemap.xml (ou page d'accueil et ses liens)
// - supprimer { source_id }
// Sécurité : l'exploration ne visite QUE les domaines déclarés par le pro, en https, sans suivre de redirection,
// avec un délai et une taille maximale. Les passages sont découpés (~900 caractères) pour la recherche.
import "../_shared/sentry.ts";
import { admin } from "../_shared/stancer.ts";

const MAX_SOURCES = 60;
const MAX_PAGES = 40;
const MAX_OCTETS = 1_500_000;
const MAX_PASSAGES = 3000;
const TAILLE_PASSAGE = 900;

const json = (status: number, body: unknown, origine: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origine ?? "*",
      Vary: "Origin",
    },
  });

const nettoyerHote = (h: string) => h.toLowerCase().replace(/^www\./, "");
const hoteAutorise = (h: string, domaines: string[]) =>
  domaines.some((d) => {
    const dom = nettoyerHote(d);
    const x = nettoyerHote(h);
    return x === dom || x.endsWith(`.${dom}`);
  });

// Domaine nu valide (pas d'adresse IP, pas de port, pas de chemin) : empêche d'aller chercher une adresse interne.
const DOMAINE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;

async function lire(url: string): Promise<{ type: string; texte: string } | null> {
  try {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "MichelProBot/1.0 (+https://pro.michel.beer)", Accept: "text/html,application/xml,text/xml" },
    });
    if (res.status !== 200) return null;
    const type = res.headers.get("content-type") ?? "";
    if (!/html|xml|text\/plain/i.test(type)) return null;
    const lecteur = res.body?.getReader();
    if (!lecteur) return null;
    const morceaux: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await lecteur.read();
      if (done) break;
      total += value.length;
      if (total > MAX_OCTETS) {
        await lecteur.cancel();
        break;
      }
      morceaux.push(value);
    }
    const tout = new Uint8Array(total > MAX_OCTETS ? MAX_OCTETS : total);
    let pos = 0;
    for (const m of morceaux) {
      tout.set(m.subarray(0, Math.max(0, Math.min(m.length, tout.length - pos))), pos);
      pos += m.length;
    }
    return { type, texte: new TextDecoder().decode(tout) };
  } catch {
    return null;
  }
}

const ENTITES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&apos;": "'" };

function htmlEnTexte(html: string): { titre: string; texte: string } {
  const titre = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const texte = html
    .replace(/<(script|style|noscript|nav|footer|header|form|svg|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39|nbsp|apos);/g, (m) => ENTITES[m] ?? m)
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return { titre: titre.replace(/&(amp|lt|gt|quot|#39|nbsp|apos);/g, (m) => ENTITES[m] ?? m), texte };
}

export function decouper(texte: string): string[] {
  const passages: string[] = [];
  let courant = "";
  for (const ligne of texte.split(/\n+/)) {
    const l = ligne.trim();
    if (l.length < 2) continue;
    if ((courant + " " + l).length > TAILLE_PASSAGE && courant) {
      passages.push(courant);
      courant = "";
    }
    if (l.length > TAILLE_PASSAGE) {
      for (let i = 0; i < l.length; i += TAILLE_PASSAGE) passages.push(l.slice(i, i + TAILLE_PASSAGE));
    } else {
      courant = courant ? `${courant} ${l}` : l;
    }
  }
  if (courant) passages.push(courant);
  return passages.filter((p) => p.length >= 20 || passages.length === 1);
}

async function urlsDuSite(base: URL, domaines: string[]): Promise<string[]> {
  const memeSite = (u: string): URL | null => {
    try {
      const x = new URL(u, base);
      if (x.protocol !== "https:" || x.port || !hoteAutorise(x.hostname, domaines)) return null;
      x.hash = "";
      return x;
    } catch {
      return null;
    }
  };
  const trouvees = new Set<string>();
  const sitemaps = [new URL("/sitemap.xml", base).toString()];
  for (let i = 0; i < sitemaps.length && i < 4; i++) {
    const r = await lire(sitemaps[i]);
    if (!r) continue;
    for (const m of r.texte.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
      const x = memeSite(m[1].replace(/&amp;/g, "&"));
      if (!x) continue;
      if (/\.xml(\.gz)?$/i.test(x.pathname)) sitemaps.push(x.toString());
      else if (!/\.(jpe?g|png|gif|webp|pdf|zip|mp4|svg)$/i.test(x.pathname)) trouvees.add(x.toString());
    }
  }
  if (!trouvees.size) {
    // Pas de sitemap : la page d'accueil et ses liens internes.
    trouvees.add(base.toString());
    const accueil = await lire(base.toString());
    for (const m of accueil?.texte.matchAll(/<a\s[^>]*href=["']([^"'#]+)["']/gi) ?? []) {
      const x = memeSite(m[1]);
      if (x && !/\.(jpe?g|png|gif|webp|pdf|zip|mp4|svg|css|js)$/i.test(x.pathname)) trouvees.add(x.toString());
      if (trouvees.size >= MAX_PAGES) break;
    }
  }
  return [...trouvees].slice(0, MAX_PAGES);
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin ?? "*",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        Vary: "Origin",
      },
    });
  }
  if (req.method !== "POST") return json(405, { erreur: "Méthode refusée." }, origin);

  const jeton = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await admin.auth.getUser(jeton);
  const utilisateur = auth?.user;
  if (!utilisateur || utilisateur.is_anonymous) return json(401, { erreur: "Connexion requise." }, origin);

  const corps = await req.json().catch(() => null);
  const clientId = typeof corps?.client_id === "string" ? corps.client_id : "";
  const { data: client } = await admin.from("pro_clients").select("id, domaines").eq("id", clientId).eq("owner", utilisateur.id).maybeSingle();
  if (!client) return json(404, { erreur: "Espace introuvable." }, origin);

  const { count: nbSources } = await admin.from("pro_sources").select("id", { count: "exact", head: true }).eq("client_id", client.id);
  const { count: nbPassages } = await admin.from("pro_passages").select("id", { count: "exact", head: true }).eq("client_id", client.id);

  async function ranger(type: "faq" | "page" | "document", titre: string, url: string, texte: string): Promise<number> {
    const passages = decouper(texte);
    if (!passages.length) return 0;
    const { data: source, error } = await admin.from("pro_sources").insert({ client_id: client!.id, type, titre: titre.slice(0, 200), url: url.slice(0, 500) }).select("id").single();
    if (error || !source) return 0;
    const lignes = passages.map((p) => ({ source_id: source.id, client_id: client!.id, texte: p }));
    await admin.from("pro_passages").insert(lignes);
    return passages.length;
  }

  const action = corps?.action;
  if (action === "supprimer") {
    const { error } = await admin.from("pro_sources").delete().eq("id", String(corps.source_id ?? "")).eq("client_id", client.id);
    return error ? json(400, { erreur: "Suppression impossible." }, origin) : json(200, { ok: true }, origin);
  }

  if ((nbSources ?? 0) >= MAX_SOURCES && action !== "site") return json(409, { erreur: "Nombre maximal de sources atteint." }, origin);
  if ((nbPassages ?? 0) >= MAX_PASSAGES) return json(409, { erreur: "Base de connaissances pleine." }, origin);

  if (action === "faq") {
    const q = String(corps.question ?? "").trim().slice(0, 300);
    const r = String(corps.reponse ?? "").trim().slice(0, 2000);
    if (!q || !r) return json(400, { erreur: "Question et réponse requises." }, origin);
    const n = await ranger("faq", q, "", `${q}\n${r}`);
    return json(200, { passages: n }, origin);
  }

  if (action === "texte") {
    const texte = String(corps.texte ?? "").slice(0, 200_000).trim();
    if (texte.length < 20) return json(400, { erreur: "Texte trop court." }, origin);
    const n = await ranger("document", String(corps.titre ?? "Document"), "", texte);
    return json(200, { passages: n }, origin);
  }

  if (action === "site") {
    const domaines: string[] = (client.domaines ?? []).filter((d: string) => DOMAINE.test(d));
    if (!domaines.length) return json(400, { erreur: "Déclare d'abord le domaine de ton site." }, origin);
    let base: URL;
    try {
      base = new URL(typeof corps.url === "string" && corps.url ? corps.url : `https://${domaines[0]}/`);
    } catch {
      return json(400, { erreur: "Adresse invalide." }, origin);
    }
    if (base.protocol !== "https:" || base.port || !hoteAutorise(base.hostname, domaines)) {
      return json(400, { erreur: "L'adresse doit être en https et sur un de tes domaines." }, origin);
    }
    // On repart de zéro pour les pages déjà explorées : un nouvel appel rafraîchit tout.
    await admin.from("pro_sources").delete().eq("client_id", client.id).eq("type", "page");
    const urls = await urlsDuSite(base, domaines);
    let pages = 0;
    let passages = 0;
    for (const u of urls) {
      if (passages >= MAX_PASSAGES - (nbPassages ?? 0)) break;
      const r = await lire(u);
      if (!r || !/html/i.test(r.type)) continue;
      const { titre, texte } = htmlEnTexte(r.texte);
      const n = await ranger("page", titre || u, u, texte);
      if (n) {
        pages++;
        passages += n;
      }
    }
    return json(200, { pages, passages }, origin);
  }

  return json(400, { erreur: "Action inconnue." }, origin);
});
