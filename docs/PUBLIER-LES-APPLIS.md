# Publier les applis Michel IA (iOS + Android) — mode d'emploi pour les sessions Claude

But : mener une sortie d'applis **de bout en bout, sans aucune action de Mathieu**, avec les outils GitHub (MCP) : fusion des PR, lancement des tâches (`actions_run_trigger`), lecture des résultats (`actions_get`, `actions_list`, `get_job_logs`). Détail technique complémentaire : [PUBLIER-UNE-VERSION.md](PUBLIER-UNE-VERSION.md). Aucun secret ici : tout est dans les secrets du dépôt GitHub (jamais dans le chat ni le dépôt, le dépôt est public).

## Ce qu'il faut savoir avant

- **Pas d'`expo-updates`** : chaque correctif d'appli = un nouveau build EAS + un passage dans les stores. Le web (Cloudflare Pages), les fonctions Edge et `app_config` n'ont pas besoin de build.
- **Numéros de build séparés par plateforme** (iOS et Android n'avancent pas ensemble) et **un build raté consomme un numéro**. Ne jamais les deviner : les lire avec la tâche « État Expo ».
- **« Publier les applis » ne fait que lancer le build EAS** (`--no-wait`, ~15 s) puis rend la main : le build dure ensuite 15–40 min et l'envoi aux stores suit. Il faut **attendre le résultat dans « État Expo »** avant de passer aux étapes suivantes.
- Quota Expo (plan gratuit) : 15 builds iOS/mois. Ne pas lancer de build « pour voir ».
- Mathieu a décidé que **Claude fusionne lui-même les PR vérifiées** (« merge auto ») et tient les fiches des stores. Réponses à Mathieu toujours en français.

## Étape 0 — Avant tout build : ce qui doit déjà être fusionné

1. Les correctifs/fonctions de la sortie sont fusionnés sur `main` (CI verte, retours Codex et graphify lus et traités).
2. Chaque évolution visible a sa **nouveauté** `app/nouveautes/AAAA-MM-JJ-sujet.md` (voir `app/nouveautes/LISEZMOI.md`) **et** `app/ca-mijote.md` est à jour (la tâche CI « Carnet et Ça mijote » refuse la PR sinon ; étiquette `sans-nouveaute` seulement si vraiment rien de visible).
3. `app/store/fiche.json` reflète ce que fait l'appli (règle : toute évolution qui change ce que fait l'appli met la fiche à jour dans la même PR).
4. **Piège Hermes** : aucune lib web-only lourde dans le bundle natif. Le build Android 18 a échoué (« Invalid expression encountered ») à cause de `pdfjs-dist` (membres privés de classe). Règle : tout ce qui est web-only passe par un fichier `.web.ts` / `.web.tsx` avec un bouchon natif (`app/src/documents.web.ts` + `documents.ts`). Test local avant un build si on a ajouté une dépendance :
   ```sh
   cd app && npx expo export:embed --platform android --entry-file index.js --bundle-output /tmp/b.js --dev false
   node_modules/hermes-compiler/hermesc/linux64-bin/hermesc -emit-binary /tmp/b.js
   ```
5. Dépendances natives : garder les versions épinglées connues (ex. `react-native-purchases` 10.16.0 ; la 11.0.0 casse les pods).

## Étape 1 — Notes de version (PR à fusionner)

1. Lire les numéros réels : lancer **« État Expo »** (étape 3 ci-dessous pour la lecture) → dernier build iOS = *N*, dernier Android = *M*. Les prochains seront *N+1* et *M+1* (si un build précédent a échoué, il a quand même pris un numéro : se fier à la liste).
2. Depuis `app/` : `npm run notes-stores -- <N+1> <version> --android <M+1> --essai`, puis sans `--essai`.
   - `<version>` = version visible dans les stores (ex. `1.0.1`), à donner pour toute sortie publique **après** la 1.0.0 ; elle s'inscrit dans `expo.version` d'`app/app.json`. Apple refuse une version déjà utilisée.
   - Produit `app/nouveautes/builds/<N+1>.md` (notes App Store ≤ 4000 car., notes Google ≤ 500 car. en balises `<fr-FR>`) et inscrit `build:` dans les nouveautés concernées. Ne jamais écrire `build:` à la main.
3. Relire les notes, PR, fusion (voir étape 0 pour les contrôles CI).

## Étape 2 — Lancer le build + l'envoi

Tâche GitHub **« Publier les applis »** (`.github/workflows/publier-applis.yml`), via `mcp__github__actions_run_trigger` (workflow `publier-applis.yml`, ref `main`) :

| Entrée | Valeurs | Usage |
|---|---|---|
| `plateforme` | `all` / `ios` / `android` | `all` par défaut ; une seule plateforme si l'autre n'a pas changé ou a déjà réussi |
| `piste_android` | `internal` / `alpha` / `beta` / `production` | piste où le build Android est déposé en **brouillon** (`releaseStatus: draft`) |
| `vider_cache` | booléen | à cocher après une erreur de pods/dépendances |

Elle lance `eas build --profile production --auto-submit-with-profile ci --non-interactive --no-wait`. Le profil `ci` (clés App Store Connect et compte de service Play) est fabriqué à la volée depuis les secrets : rien à faire. Les secrets requis existent déjà : `EXPO_TOKEN`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, `PLAY_SERVICE_ACCOUNT_JSON` (+ `REVENUECAT_API_KEY` pour « Boutiques »). Si un secret manque ou est invalide, c'est le **seul** cas où Mathieu doit intervenir (jamais de clé collée dans le chat : s'il en colle une, ne pas l'utiliser, lui dire de la révoquer).

Piste Android : `internal` pour tester, **`production`** pour déposer directement le brouillon de la version publique (c'est ce qui a marché pour le build 19).

## Étape 3 — Attendre la fin des builds : « État Expo »

Tâche **« État Expo »** (`etat-expo.yml`, lecture seule, GraphQL Expo) : affiche les 5 derniers builds et envois de chaque plateforme (id, statut `FINISHED`/`ERRORED`/`IN_PROGRESS`, n° de build, erreur).
- Entrées facultatives : `envoi` (ID d'un envoi à détailler, avec `logsUrl`), `build` (ID d'un build dont on veut les lignes d'erreur).
- Relancer toutes les ~10–15 min (ne pas boucler en polling serré) jusqu'à voir, pour chaque plateforme : build `FINISHED` **et** envoi `FINISHED`.
- En cas d'`ERRORED` : relancer avec l'ID du build pour lire les erreurs, corriger (PR), puis relancer l'étape 2 avec la **seule** plateforme en échec. Noter que le numéro d'échec est consommé : adapter `--android` / `build_android` ensuite.

## Étape 4 — Fiches des stores (textes, captures, notes de version)

Tâche **« Fiches des stores »** (`fiches.yml`, `app/scripts/fiches.mjs`, textes dans `app/store/fiche.json`). **Toujours d'abord un essai** (`appliquer=false`), lire le journal, puis `appliquer=true`.

| Entrée | Usage |
|---|---|
| `appliquer` | `false` = essai, `true` = pour de vrai |
| `build` | numéro de build **iOS** : pousse les notes de `app/nouveautes/builds/<build>.md` |
| `build_android` | code de version Android s'il diffère (ex. notes 18, Android 19) |
| `seulement` | `apple`, `google` ou vide = les deux |

Pas d'envoi à l'examen ici : seulement les textes/captures/notes. Description App Store : toujours garder les liens EULA Apple + conditions + confidentialité (rejet 3.1.2 du 6/11).

## Étape 5 — Mise en examen / production : « Examen des stores »

Tâche **« Examen des stores »** (`examen.yml`, `app/scripts/examen.mjs`). **Essai d'abord**, puis `appliquer=true`. Une seule à la fois (`concurrency`).

| Entrée | Usage |
|---|---|
| `build` (obligatoire) | n° de build **iOS** à publier |
| `build_android` | code de version Android s'il diffère (ex. `build=18`, `build_android=19`) |
| `appliquer` | `true` pour agir |
| `seulement` | `apple`, `google` ou vide |
| `piste_google` | `production` (défaut) ou `alpha` (test fermé) |

- **Apple** : rattache le build à la version en préparation, vérifie captures/contact/classification/copyright, joint les achats intégrés prêts, envoie à l'examen. La sortie reste **MANUELLE** (« Publier cette version » dans App Store Connect ; `releaseType` non modifiable par l'API).
- **Google** : valide le brouillon posé sur la piste cible (déposé à l'étape 2) et passe en production (PR #202 : fonctionne avec un brouillon sur la piste visée).
- Ce que le script ne peut pas faire est listé à la fin (« ⚠ … ») : c'est la liste exacte de ce qui reste à Mathieu.

## Étape 6 — Quand un store valide : après-coup (par Claude)

1. Dès qu'un store a validé : passer `"publie": true` pour ce store dans `app/store/liens.json` (accueil + pied du chat web/bureau affichent alors le bouton) — PR, nouveauté si besoin, fusion.
2. **Prévenir le fil réseaux** pour programmer le post « en rayon » : `message_thread` vers le fil « Planifier les publications réseaux » (id `cmsg_01WWMazShJ67N8gBNAicpA3r4TXfjPUwxpnKmW8AsXj5vS`, cité dans la mémoire projet).
3. Mettre à jour la mémoire projet (n° de builds, états des stores) et, si une nouveauté est maintenant « dans les applis », vérifier que `build:` est bien inscrit (page `/confit-de-canard`) et que `app/ca-mijote.md` est à jour.
4. Vérifier le lien public de chaque store (200, pas « introuvable ») avant d'annoncer.

## Ce qui exige vraiment Mathieu (liste courte)

- **Apple : clic « Publier cette version »** dans App Store Connect (sortie manuelle) — et, pour les tout premiers achats intégrés, les cocher dans la console (l'API répond 409). Réponse au Centre de résolution en cas de refus : texte à lui préparer, il le colle.
- Refus d'un store à traiter côté juridique/compte (ex. changement de titulaire Apple vers GOLDEN PRINT).
- Secret/clé expiré ou absent (il le repose lui-même dans GitHub > Settings > Secrets and variables > Actions, **Secrets du dépôt** et non Environments).
- Tout le reste (build, envoi, fiches, notes, examen, Google production, `liens.json`, fusions, annonce au fil réseaux) = fait par la session, sans demander.

## Pièges rencontrés (mémoire)

- « Publier les applis » rend la main en 14 s : ce n'est **pas** un succès de build.
- `ASC_KEY_ID` / `ASC_ISSUER_ID` sont inversés dans GitHub : la tâche les remet dans l'ordre.
- Espaces autour d'une clé de secret : les ignorer côté code (cas STANCER_API_KEY, PR #189) ; vérifier à l'œil un secret qui « ne marche pas ».
- Ne jamais utiliser `eas submit --latest` (peut prendre un build `preview`).
- Android sans changement natif : toujours un nouveau build (pas d'OTA).
- Questionnaire IARC Google à refaire seulement si recherche web/fichiers/tons durs arrivent dans les applis.
- Applis de bureau et extension Chrome ont leurs propres tâches (`bureau.yml`, `extension-chrome.yml`), voir `APPLIS-DE-BUREAU.md` et `EXTENSION-CHROME.md`.
