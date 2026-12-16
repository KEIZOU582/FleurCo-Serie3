# Fleur&co. — Version complète Série 3 (Exercices 1 à 4)

Application React + Redux Toolkit + Node.js/Express + Sequelize + SQLite3, basée sur les séries précédentes et complétée avec la suite de la Série 3 : rôles, historique des achats et persistance de la connexion.

## Installation

Prérequis : Node.js 18+ et npm.

Depuis le dossier `tp2-bouquets` :

```bash
npm install
npm run install:all
npm run dev
```

- Frontend : http://localhost:5173
- API : http://localhost:5000
- Base SQLite : `backend/database.sqlite` (créée automatiquement)
- Images téléversées : `backend/uploads/`

## Comptes de démonstration

| Rôle | Login | Mot de passe |
|---|---|---|
| Employé (back-office) | `admin` | `admin123` |
| Client | `client` | `client123` |

Le seed crée les comptes, fleurs et bouquets avec `findOrCreate`, sans écraser les données existantes. Les anciens rôles `admin`/`staff` sont migrés vers `employé` et `customer` vers `client` au démarrage.

## Exigences couvertes

### Exercices 1, 2 et 3
- Modèles Sequelize `User`, `Flower`, `Bouquet`, `BouquetFlower`, `Purchase`, `PurchaseItem`, `Draft` et `RevokedToken`.
- SQLite3 et associations pour la composition florale, les likes et les achats.
- Quantité de chaque fleur dans la composition du bouquet.
- Achat daté contenant un ou plusieurs bouquets et prix figé au moment de l'achat.
- Seed non destructif ; brouillons persistés dans SQLite et liés à leur employé.
- Création, modification et suppression des bouquets ; likes et liste des utilisateurs ayant liké.
- Connexion, inscription, panier, validation d'achat et déconnexion.
- Sans authentification, les prix et compteurs de likes ne sont pas renvoyés par les routes publiques.
- Panier et likes masqués pour le compte employé.

### Exercice 4 — Rôles, historique et connexion persistante
- L'attribut `User.role` prend les valeurs `client` ou `employé`.
- Le JWT contient `id`, `login` et `role` ; la réponse de connexion renvoie aussi le rôle au frontend.
- Middleware `requireRole('employé')` sur POST, PUT et DELETE des bouquets.
- Réponse HTTP `401` si l'utilisateur n'est pas authentifié ; `403` s'il est authentifié mais n'a pas le rôle requis.
- Les boutons Ajouter, Modifier et Supprimer sont affichés uniquement à l'employé. La protection réelle reste faite côté serveur.
- Menu utilisateur client avec « Mes achats » ; historique limité à l'utilisateur connecté, contenant date, bouquets, quantités, prix unitaires et total recalculé côté backend.
- À la connexion, le JWT est placé dans un cookie `httpOnly`, `sameSite=lax`, valable une heure. Le frontend ne peut pas lire ce cookie.
- `/api/user/me` vérifie le cookie au chargement de l'application et remplit Redux avec le nom complet et le rôle.
- Le middleware accepte le JWT depuis le cookie ou `Authorization: Bearer ...`.
- Le logout révoque le JWT et efface le cookie.
- CORS autorise les origines locales du frontend avec `credentials: true`, et les appels `fetch` utilisent `credentials: 'include'`.

## Routes API principales

| Méthode | Route | Description |
|---|---|---|
| POST | `/api/user` | Connexion demandée dans les exercices précédents |
| GET | `/api/user/me` | Restaurer l'utilisateur depuis le cookie |
| GET | `/api/user/purchases` | Historique personnel des achats |
| POST | `/api/auth/register` | Inscription client |
| POST | `/api/auth/logout` | Révoquer le JWT et effacer le cookie |
| GET | `/api/bouquets` | Liste des bouquets |
| POST | `/api/bouquets` | Ajouter (employé uniquement) |
| PUT | `/api/bouquets/:id` | Modifier (employé uniquement) |
| DELETE | `/api/bouquets/:id` | Supprimer (employé uniquement) |
| POST | `/api/bouquets/:id/like` | Like/unlike (client connecté) |
| GET | `/api/bouquets/:id/likes` | Liste des utilisateurs ayant liké |
| GET | `/api/flowers` ou `/fleurs` | Liste des fleurs |
| GET/POST/DELETE | `/api/drafts` | Brouillons persistants |
| POST | `/api/purchases` | Enregistrer un achat client |

## Vérifications manuelles conseillées

1. Se connecter avec `client / client123`, rafraîchir avec F5 : le nom et le rôle doivent être restaurés.
2. Effectuer un achat puis ouvrir « Mon compte > Mes achats » : la date, les bouquets et le total doivent apparaître.
3. Se connecter avec `admin / admin123` : le back-office est visible, mais pas le panier ni les likes.
4. En tant que client, tenter directement un POST/PUT/DELETE sur `/api/bouquets` : le serveur doit répondre `403`.
5. Se déconnecter puis rafraîchir : l'utilisateur ne doit plus être connecté.

## Notes techniques

- En développement local, le cookie est `httpOnly`, `sameSite=lax` et `secure=false` afin de fonctionner sur localhost. En production, `secure=true` et `sameSite=none` (HTTPS requis). Configurer `FRONTEND_ORIGIN` avec l'origine frontend autorisée, et `JWT_SECRET` avec une valeur longue et aléatoire.
- Pour un déploiement réel, définir `JWT_SECRET` avec une valeur longue, aléatoire et privée.
