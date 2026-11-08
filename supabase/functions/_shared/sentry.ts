// Sentry pour les Edge Functions : « import "../_shared/sentry.ts" » en premier import de la fonction.
// Le SDK repère tout seul Deno.serve et remonte les erreurs non attrapées, sans corps de requête,
// sans en-têtes ni cookies (clés, jetons, textes de conversation, e-mails). Erreurs seulement, pas de traces.
import * as Sentry from "npm:@sentry/deno@11.11.0";

const DSN = "https://2320935be01247a40184ecc788b955b4@o4511241814278144.ingest.de.sentry.io/4512393628811344";

// Ce qui ressemble à une adresse e-mail ou à un jeton est masqué dans les messages d'erreur.
const nettoyer = (t: string) =>
  t
    .replace(/[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g, "[e-mail]")
    .replace(/\b(?:eyJ[\w-]{10,}|[A-Za-z0-9_-]{32,})\b/g, "[jeton]")
    .slice(0, 300);

Sentry.init({
  dsn: DSN,
  environment: "production",
  sendDefaultPii: false,
  tracesSampleRate: 0,
  maxBreadcrumbs: 0,
  beforeSend(event) {
    delete event.user;
    delete event.request;
    delete event.extra;
    for (const e of event.exception?.values ?? []) if (e.value) e.value = nettoyer(e.value);
    if (event.message) event.message = nettoyer(event.message);
    return event;
  },
});
