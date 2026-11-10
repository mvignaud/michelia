// DeepSeek : le seul fournisseur d'IA de Michel. API compatible OpenAI, réponse en flux SSE.
// La clé vit dans le secret Supabase DEEPSEEK_API_KEY, jamais dans le dépôt.
const URL_DEEPSEEK = "https://api.deepseek.com/chat/completions";
// Sans aucun octet de DeepSeek dans ce délai, on abandonne.
const ATTENTE_MS = 45_000;

export type Partie =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };
export type AppelOutil = { id: string; type: "function"; function: { name: string; arguments: string } };
export type Message =
  | { role: "system" | "user"; content: string | Partie[] }
  | { role: "assistant"; content: string | null; tool_calls?: AppelOutil[]; reasoning_content?: string }
  | { role: "tool"; tool_call_id: string; content: string };
export type Outil = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};
// Réflexion : false = coupée (le moins cher, le plus rapide), sinon l'effort demandé.
export type Reflexion = false | "high" | "max";
// input : jetons d'entrée hors cache ; cacheRead : jetons servis par le cache de DeepSeek (bien moins chers).
export type Jetons = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type Fin = "fin" | "longueur" | "refus" | "outils";
export type Reponse = {
  fin: Fin;
  texte: string;
  reflexion: string;
  outils: AppelOutil[];
  jetons: Jetons;
};

type Morceau = {
  choices?: {
    delta?: {
      content?: string | null;
      reasoning_content?: string | null;
      tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_cache_hit_tokens?: number;
    prompt_cache_miss_tokens?: number;
  } | null;
};

export const jetonsVides = (): Jetons => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
export const ajouter = (total: Jetons, j: Jetons) => {
  total.input += j.input;
  total.output += j.output;
  total.cacheRead += j.cacheRead;
  total.cacheWrite += j.cacheWrite;
};

export async function deepseek(options: {
  modele: string;
  messages: Message[];
  maxTokens: number;
  reflexion?: Reflexion;
  // Créativité (0 à 2) : n'agit que sans réflexion.
  temperature?: number;
  outils?: Outil[];
  // false : l'outil ne doit plus être appelé (dernier tour).
  outilsPermis?: boolean;
  signal?: AbortSignal;
  onText?: (text: string) => void;
  // Reçoit les jetons dès qu'ils sont connus, même si le flux est coupé ensuite.
  onJetons?: (jetons: Jetons) => void;
}): Promise<Reponse> {
  const cle = Deno.env.get("DEEPSEEK_API_KEY")?.trim();
  if (!cle) throw new Error("DEEPSEEK_API_KEY manquante");
  const attente = new AbortController();
  let timer = setTimeout(() => attente.abort(), ATTENTE_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, attente.signal]) : attente.signal;
  const reflexion = options.reflexion ?? false;
  const jetons = jetonsVides();
  let fin: Fin = "fin";
  let texte = "";
  let pensee = "";
  const outils = new Map<number, AppelOutil>();
  // Le flux doit se clore par une raison de fin ou [DONE] : sinon il a été coupé en route.
  let termine = false;
  try {
    const res = await fetch(URL_DEEPSEEK, {
      method: "POST",
      headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: options.modele,
        messages: options.messages,
        max_tokens: options.maxTokens,
        stream: true,
        stream_options: { include_usage: true },
        thinking: { type: reflexion ? "enabled" : "disabled" },
        ...(reflexion ? { reasoning_effort: reflexion } : {}),
        ...(!reflexion && options.temperature != null ? { temperature: options.temperature } : {}),
        ...(options.outils?.length
          ? { tools: options.outils, tool_choice: options.outilsPermis === false ? "none" : "auto" }
          : {}),
      }),
      signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`DeepSeek ${res.status} ${(await res.text().catch(() => "")).slice(0, 300)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let reste = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      // Tant que DeepSeek envoie quelque chose (même un commentaire de maintien), on patiente.
      clearTimeout(timer);
      timer = setTimeout(() => attente.abort(), ATTENTE_MS);
      reste += decoder.decode(value, { stream: true });
      const lignes = reste.split("\n");
      reste = lignes.pop() ?? "";
      for (const ligne of lignes) {
        const donnee = ligne.startsWith("data:") ? ligne.slice(5).trim() : "";
        if (donnee === "[DONE]") termine = true;
        if (!donnee || donnee === "[DONE]") continue;
        const morceau = JSON.parse(donnee) as Morceau;
        if (morceau.usage) {
          const lu = morceau.usage.prompt_cache_hit_tokens ?? 0;
          jetons.cacheRead = lu;
          jetons.input = morceau.usage.prompt_cache_miss_tokens ??
            Math.max((morceau.usage.prompt_tokens ?? 0) - lu, 0);
          jetons.output = morceau.usage.completion_tokens ?? 0;
          options.onJetons?.({ ...jetons });
        }
        const choix = morceau.choices?.[0];
        const delta = choix?.delta;
        if (delta?.reasoning_content) pensee += delta.reasoning_content;
        if (delta?.content) {
          texte += delta.content;
          options.onText?.(delta.content);
        }
        for (const t of delta?.tool_calls ?? []) {
          const appel = outils.get(t.index) ??
            { id: "", type: "function" as const, function: { name: "", arguments: "" } };
          if (t.id) appel.id = t.id;
          if (t.function?.name) appel.function.name += t.function.name;
          if (t.function?.arguments) appel.function.arguments += t.function.arguments;
          outils.set(t.index, appel);
        }
        if (choix?.finish_reason) {
          termine = true;
          if (choix.finish_reason === "length") fin = "longueur";
          else if (choix.finish_reason === "content_filter") fin = "refus";
          else if (choix.finish_reason === "tool_calls") fin = "outils";
          else if (choix.finish_reason === "insufficient_system_resource") {
            throw new Error("DeepSeek : ressources insuffisantes");
          }
        }
      }
    }
    if (!termine) throw new Error("DeepSeek : flux coupé avant la fin");
    const appels = [...outils.entries()].sort((a, b) => a[0] - b[0]).map(([, a]) => a);
    if (fin === "outils" && !appels.length) fin = "fin";
    return { fin, texte, reflexion: pensee, outils: appels, jetons };
  } finally {
    clearTimeout(timer);
  }
}
