// Claude (Anthropic) : cerveau de Michel pour les messages ordinaires et les photos. Parle le même
// langage que _shared/deepseek.ts (messages au format OpenAI, réponse identique) pour que la boucle
// des outils de la fonction chat serve les deux fournisseurs.
import Anthropic from "npm:@anthropic-ai/sdk@1.3.0";
import { type AppelOutil, jetonsVides, type Message, type Outil, type Reponse } from "./deepseek.ts";

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

type Media = "image/jpeg" | "image/png" | "image/webp";

export function versClaude(messages: Message[]): Anthropic.Messages.MessageParam[] {
  const sortie: Anthropic.Messages.MessageParam[] = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    if (m.role === "tool") {
      const bloc: Anthropic.Messages.ToolResultBlockParam = { type: "tool_result", tool_use_id: m.tool_call_id, content: m.content };
      const dernier = sortie[sortie.length - 1];
      // Plusieurs résultats d'outils de suite forment un seul message.
      if (dernier?.role === "user" && Array.isArray(dernier.content) && dernier.content[0]?.type === "tool_result") {
        dernier.content.push(bloc);
      } else {
        sortie.push({ role: "user", content: [bloc] });
      }
    } else if (m.role === "assistant") {
      const blocs: Anthropic.Messages.ContentBlockParam[] = [];
      if (m.content) blocs.push({ type: "text", text: m.content });
      for (const t of m.tool_calls ?? []) {
        let input: unknown = {};
        try {
          input = JSON.parse(t.function.arguments || "{}");
        } catch {
          // arguments illisibles : appel vide
        }
        blocs.push({ type: "tool_use", id: t.id, name: t.function.name, input });
      }
      sortie.push({ role: "assistant", content: blocs.length ? blocs : m.content ?? "" });
    } else if (typeof m.content === "string") {
      sortie.push({ role: "user", content: m.content });
    } else {
      sortie.push({
        role: "user",
        content: m.content.map((p): Anthropic.Messages.ContentBlockParam => {
          if (p.type === "text") return { type: "text", text: p.text };
          const [, media, data] = p.image_url.url.match(/^data:([^;]+);base64,(.*)$/s) ?? [];
          return { type: "image", source: { type: "base64", media_type: media as Media, data } };
        }),
      });
    }
  }
  return sortie;
}

export async function claude(options: {
  modele: string;
  // Deux blocs : le prompt de Michel (gardé en cache, 1re partie) et le contexte du message.
  systeme: [string, string];
  messages: Message[];
  maxTokens: number;
  outils?: Outil[];
  outilsPermis?: boolean;
  signal?: AbortSignal;
  onText?: (text: string) => void;
  onJetons?: (jetons: ReturnType<typeof jetonsVides>) => void;
}): Promise<Reponse> {
  const outils: Anthropic.Messages.Tool[] | undefined = options.outils?.map((o) => ({
    name: o.function.name,
    description: o.function.description,
    input_schema: o.function.parameters as Anthropic.Messages.Tool["input_schema"],
  }));
  const stream = anthropic.messages.stream({
    model: options.modele,
    max_tokens: options.maxTokens,
    output_config: { effort: "low" },
    ...(outils?.length
      ? { tools: outils, tool_choice: options.outilsPermis === false ? { type: "none" as const } : { type: "auto" as const } }
      : {}),
    system: [
      { type: "text", text: options.systeme[0], cache_control: { type: "ephemeral" } },
      { type: "text", text: options.systeme[1] },
    ],
    messages: versClaude(options.messages),
  }, { signal: options.signal });
  const compter = (u: Anthropic.Messages.Usage) => ({
    input: u.input_tokens,
    output: u.output_tokens,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  });
  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") options.onText?.(event.delta.text);
    }
    const final = await stream.finalMessage();
    const jetons = compter(final.usage);
    options.onJetons?.(jetons);
    const appels: AppelOutil[] = final.content
      .filter((b): b is Anthropic.Messages.ToolUseBlock => b.type === "tool_use")
      .map((b) => ({ id: b.id, type: "function" as const, function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
    const fin = final.stop_reason === "tool_use" && appels.length
      ? "outils"
      : final.stop_reason === "max_tokens"
      ? "longueur"
      : final.stop_reason === "refusal"
      ? "refus"
      : "fin";
    const texte = final.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { fin, texte, reflexion: "", outils: appels, jetons };
  } catch (e) {
    // Jetons déjà consommés avant la coupure.
    const partiel = stream.currentMessage?.usage;
    if (partiel) options.onJetons?.(compter(partiel));
    throw e;
  }
}
