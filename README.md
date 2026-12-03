# Application de gestion d’école privée (Node.js + PostgreSQL)

1. Installer Node.js (v18+) et PostgreSQL + pgAdmin.
2. Dans pgAdmin : clic droit sur Databases > Create > Database, nom `ecole`.
3. Clic droit sur `ecole` > Query Tool > ouvrir `schema.sql` > Exécuter (F5). Les tables et les données de démonstration sont créées.
4. Copier `.env.example` en `.env` et mettre votre mot de passe PostgreSQL.
5. Dans un terminal, dans ce dossier : `npm install` puis `npm start`.
6. Ouvrir http://localhost:3000

Comptes de démonstration (mot de passe : Demo@2026) :
admin@ecole.tn, directeur@ecole.tn, prof@ecole.tn, compta@ecole.tn, parent@ecole.tn, eleve@ecole.tn

Logo de l’école : déposer `logo.png` dans le dossier `public`.
Déploiement : voir la partie IV du cahier des charges (Railway/Render, variable DATABASE_URL).

## Mise en ligne (Railway)
1. Pousser le dossier sur GitHub (le `.gitignore` exclut `.env`).
2. Railway > New Project > Deploy from GitHub repo, puis + > Database > PostgreSQL.
3. Variables du service : `DATABASE_URL` (référence à la base Postgres), `SECRET` (phrase longue). Sur Render ou une base externe, ajouter `DATABASE_SSL=true`.
4. Settings > Networking > Generate Domain : votre lien public.
Les tables sont créées automatiquement au premier démarrage.
Super administrateur SaaS : super@saas.tn. Changez tous les mots de passe de démonstration avant la mise en ligne.
