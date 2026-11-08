// Sentry (projet « michelia », hébergé en UE) : ne remonte que les erreurs et plantages.
// Rien de ce que les gens écrivent à Michel ne part : pas de rediffusion de session, pas de capture d'écran,
// pas d'IP ni d'e-mail, ni fil d'Ariane (les clics et appels réseau ne sont pas gardés), et les textes
// d'exception sont passés au crible avant l'envoi. Le DSN est une clé publique (elle ne sert qu'à envoyer).
import * as Sentry from '@sentry/react-native';

const DSN = 'https://2320935be01247a40184ecc788b955b4@o4511241814278144.ingest.de.sentry.io/4512393628811344';

// Ce qui ressemble à une adresse e-mail, un jeton ou un long texte est masqué.
function nettoyer(texte: string): string {
  return texte
    .replace(/[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+/g, '[e-mail]')
    .replace(/\b(?:eyJ[\w-]{10,}|[A-Za-z0-9_-]{32,})\b/g, '[jeton]')
    .slice(0, 300);
}

export function initSentry() {
  if (__DEV__) return;
  Sentry.init({
    dsn: DSN,
    environment: 'production',
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    maxBreadcrumbs: 0,
    tracesSampleRate: 0,
    enableAutoPerformanceTracing: false,
    enableUserInteractionTracing: false,
    beforeSend(event) {
      delete event.user;
      delete event.request;
      delete event.contexts?.device?.name;
      for (const e of event.exception?.values ?? []) if (e.value) e.value = nettoyer(e.value);
      if (event.message) event.message = nettoyer(event.message);
      delete event.extra;
      return event;
    },
  });
}

export const wrap = Sentry.wrap;
export const testerSentry = () => Sentry.captureException(new Error('Test Sentry depuis l’admin'));
