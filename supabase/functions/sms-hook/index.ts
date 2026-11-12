// Fonction « sms-hook » : le « Send SMS Hook » de Supabase Auth. Quand quelqu'un se connecte ou ajoute un
// numéro, Supabase n'envoie plus le SMS lui-même (Twilio) : il appelle cette fonction, qui l'envoie par OVH.
// Signature « Standard Webhooks » (webhook-id, webhook-timestamp, webhook-signature : HMAC-SHA256 de
// « id.horodatage.corps »), secret posé dans SMS_HOOK_SECRET (« v1,whsec_… » tel que Supabase le donne).
// Le numéro et le code ne sont jamais journalisés. Voir docs/MISE-EN-LIGNE.md.
import "../_shared/sentry.ts";
import { envoyerSms, smsConfigure } from "../_shared/mandat.ts";

const SECRET = (Deno.env.get("SMS_HOOK_SECRET") ?? "").replace(/^v1,whsec_/, "").replace(/^whsec_/, "");

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
// Supabase Auth lit ce format pour renvoyer l'erreur à l'appli (sms_send_failed).
const echec = (status: number, message: string) => json(status, { error: { http_code: status, message } });

function deBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function signatureValide(req: Request, corps: string): Promise<boolean> {
  if (!SECRET) return false;
  const id = req.headers.get("webhook-id") ?? "";
  const ts = req.headers.get("webhook-timestamp") ?? "";
  const recues = (req.headers.get("webhook-signature") ?? "").split(" ").map((s) => s.replace(/^v1,/, ""));
  if (!id || !/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  let cle: CryptoKey;
  try {
    cle = await crypto.subtle.importKey("raw", deBase64(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  } catch {
    return false;
  }
  const attendue = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(`${id}.${ts}.${corps}`)))));
  let ok = false;
  for (const r of recues) {
    if (r.length === attendue.length) {
      let diff = 0;
      for (let i = 0; i < r.length; i++) diff |= r.charCodeAt(i) ^ attendue.charCodeAt(i);
      if (diff === 0) ok = true;
    }
  }
  return ok;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Méthode non permise" });
  const corps = await req.text();
  if (!(await signatureValide(req, corps))) return json(401, { error: "Signature invalide" });
  let data: any;
  try {
    data = JSON.parse(corps);
  } catch {
    return echec(400, "Requête illisible");
  }
  const brut = String(data?.user?.phone ?? "").replace(/[^\d]/g, "");
  const code = String(data?.sms?.otp ?? "");
  if (!/^\d{8,15}$/.test(brut) || !/^\d{4,10}$/.test(code)) return echec(400, "Numéro ou code invalide");
  if (!smsConfigure()) {
    console.error("SMS : ALERTE secrets SMS manquants, connexion par SMS impossible");
    return echec(503, "SMS indisponible");
  }
  const envoye = await envoyerSms(
    `+${brut}`,
    `Miladiou, ton code MichelIA : ${code}. Le donne à personne, même pas au cousin Jeannot.`,
  );
  return envoye ? json(200, {}) : echec(502, "Le SMS n'est pas parti");
});
