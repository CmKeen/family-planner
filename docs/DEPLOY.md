# Mise en ligne et démarrage de la famille

## 1. Mettre l'app en ligne (une seule fois)

1. **GitHub** : créer un dépôt privé `family-menu` et y pousser la branche `main`.
2. **Vercel** : *Add New → Project*, importer le dépôt. Framework détecté : Next.js.
3. **Base de données** : dans le projet Vercel, *Storage → Marketplace → Neon (Postgres)*, plan gratuit. Vercel ajoute `DATABASE_URL` tout seul.
4. **Variables d'environnement** (Vercel → *Settings → Environment Variables*) :
   - `APP_URL` : l'adresse du site, par ex. `https://family-menu.vercel.app`
   - `CRON_SECRET` : une longue chaîne aléatoire (`openssl rand -base64 32`)
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` : `npx web-push generate-vapid-keys`
   - `VAPID_SUBJECT` : `mailto:` + ton adresse
   - `DEEPSEEK_API_KEY` (et/ou `GEMINI_API_KEY` pour l'option gratuite)
   - `UNSPLASH_ACCESS_KEY` (facultatif, pour les photos des plats)
5. **Créer les tables** : en local, avec le `DATABASE_URL` de Neon dans `.env.local` :
   `npx drizzle-kit migrate`
6. **Déployer** (Vercel le fait à chaque push). Vérifier :
   - `https://<site>/api/cron/tick` sans en-tête → **401**
   - avec `Authorization: Bearer <CRON_SECRET>` → **200** et `{"actions":[]}`

## 2. Le réveil automatique (toutes les 15 minutes)

Le plan gratuit de Vercel ne lance une tâche planifiée qu'une fois par jour (déjà configurée dans `vercel.json`, en secours). Pour le brouillon du vendredi, les rappels et « Ce soir », il faut un appel toutes les 15 minutes :

1. Créer un compte gratuit sur **cron-job.org**.
2. Nouveau job : URL `https://<site>/api/cron/tick`, toutes les 15 minutes.
3. *Advanced → Headers* : `Authorization` = `Bearer <CRON_SECRET>`.

## 3. Les liens de la famille

En local, avec le `DATABASE_URL` et `APP_URL` de production dans `.env.local` :

```
npm run setup:family -- "Maman:boss" "Papa:boss" "Prénom1:member" "Prénom2:member"
```

Le script affiche un lien par personne. Les envoyer chacun en privé (WhatsApp). Un téléphone perdu ? *Chef → Réglages → Nouveau lien*.

## 4. Check-list de démarrage

- [ ] Chacun ouvre **son** lien dans Chrome → menu ⋮ → **Ajouter à l'écran d'accueil**.
- [ ] Chacun ouvre l'app depuis l'icône et touche **Active les notifications**.
- [ ] Les parents collent la liste des ~30 plats habituels dans **Plats** (un par ligne). L'IA remplit le temps, les tags et la catégorie casher : vérifier et corriger si besoin (bouton *Modifier*).
- [ ] Vérifier qu'il y a au moins 2 plats **Fête / Shabbat** (viande) et 2 plats **Garde au chaud** pour le samedi midi.
- [ ] Les enfants donnent leur avis ❤️ 👍 👎 sur les classiques.
- [ ] *Chef → Préparer le menu de la semaine prochaine* pour un premier essai, ou attendre vendredi 18:00.
- [ ] Vendredi : le menu arrive, tout le monde réagit avant dimanche 18:00, maman (ou papa) valide. 🎉
