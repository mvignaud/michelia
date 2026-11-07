# La voix de Michel (ElevenLabs)

Un bouton « 🔊 Écouter » sous chaque réponse de Michel la lit à voix haute. Sur le web d'abord (site, appli de bureau, extension) ; les applis iPhone et Android suivront avec un build (lecteur audio natif).

## Comment ça marche

- Le chat envoie le texte de la réponse à l'Edge Function `voix` (`supabase/functions/voix/`).
- La fonction refuse les visiteurs anonymes, compte les caractères (`consume_voix`), appelle ElevenLabs et renvoie un MP3. En cas d'échec chez ElevenLabs, les caractères sont rendus (`rendre_voix`).
- Le navigateur garde l'audio des 20 dernières réponses écoutées : réécouter ne coûte rien.
- Rien n'est enregistré, ni texte ni audio : seulement `voix_chars` dans `usage_daily` et `usage_global`. Le coût indicatif (`voix_cost`) s'ajoute au « Coût IA » du back-office et du comptoir.
- Le bouton n'apparaît que si `voix_ouverte()` est vrai : `voix_active = true` **et** `voix_id` posé.

## Réglages (table `app_config`)

| Clé | Défaut | Rôle |
| --- | --- | --- |
| `voix_active` | `false` | Interrupteur général |
| `voix_id` | (vide) | Identifiant de la voix ElevenLabs |
| `voix_modele` | `eleven_multilingual_v2` | Modèle ElevenLabs (`eleven_flash_v2_5` coûte deux fois moins, accent moins fin) |
| `voix_max_chars` | `1000` | Longueur lue au plus par écoute (coupée à la fin d'une phrase) |
| `voix_jour_membre` | `1000` | Caractères par jour pour un inscrit (≈ 2 réponses) ; `0` = réservé à MichelIA+ |
| `voix_jour_plus` | `5000` | Caractères par jour pour un abonné MichelIA+ (≈ 10 réponses) |
| `voix_jour_global` | `4000` | Plafond du jour pour tout le monde (≈ 120 000 car./mois) |
| `price_voix_kchar` | `0.08` | Prix indicatif en $ pour 1 000 caractères (Coût IA) |

Le plafond global doit rester sous le forfait ElevenLabs divisé par 30. Si le forfait est épuisé, ElevenLabs refuse, Michel dit qu'il a « la voix coincée » et rien n'est compté.

## Mise en service

1. SQL : coller `supabase/migrations/20261107040000_voix.sql` dans le SQL Editor (la dernière requête doit afficher 5 × `true`).
2. Secret : `ELEVENLABS_API_KEY` dans Supabase → Edge Functions → Secrets (jamais dans le chat ni le dépôt). Clé restreinte conseillée : seulement « Text to Speech ».
3. Déployer la fonction `voix` (avec l'accord de Mathieu).
4. Choisir la voix, puis la poser : `update public.app_config set value = '<id>' where key = 'voix_id';` (insert si la ligne manque).
5. Ouvrir : `update public.app_config set value = 'true' where key = 'voix_active';`

## Choisir la voix

- **Pour démarrer** : une voix de la bibliothèque ElevenLabs (Voices → Library), filtres langue français, homme, âgé, accent du Sud si proposé. Écouter avec une vraie réponse de Michel (« Hè, con, la garbure c'est pas une soupe… »). Ajouter la voix à « My Voices » puis copier son identifiant.
- **La vraie voix** : cloner un vrai Gersois. Clonage pro (Professional Voice Clone, forfait Creator ou plus) : 30 min à 3 h d'enregistrement propre, et la personne doit elle-même valider son identité chez ElevenLabs. Toujours un **accord écrit** de la personne (usage commercial, durée, rémunération éventuelle, droit de retrait).
- Usage commercial : forfait payant obligatoire (le gratuit l'interdit).
