# Sentry (suivi des erreurs)

Projet `michelia`, organisation `golden-print`, région UE (`ingest.de.sentry.io`).

- **Appli et web** : `app/src/sentry.ts`, lancé au tout début de `app/index.ts`. Erreurs seulement : pas de session replay, pas de capture d'écran, pas de fil d'Ariane, pas d'IP ni d'e-mail, messages d'exception nettoyés (e-mails, jetons). Inactif en développement.
- **Edge Functions** : `supabase/functions/_shared/sentry.ts`, importé en premier par chaque fonction (le SDK `@sentry/deno` repère `Deno.serve`). Ni corps de requête, ni en-têtes. Une fonction qui attrape elle-même son erreur ne remonte rien : appeler `Sentry.captureException` au besoin.
- **DSN** : clé publique, dans le code. Aucun jeton dans le dépôt.
- **Source maps et symboles (erreurs lisibles dans les applis)** : poser le secret `SENTRY_AUTH_TOKEN` (jeton d'organisation Sentry) dans EAS (variable secrète, environnement production). Sans lui, le build marche (`SENTRY_ALLOW_FAILURE`) mais les traces restent compactées.
- **Test** : Admin > « Tester Sentry » envoie une fausse erreur (build de production seulement).
- Les applis ne l'ont qu'au prochain build (pas d'expo-updates) ; le web dès le déploiement. Les fonctions dès leur redéploiement.
