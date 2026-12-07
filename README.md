# Neuron

**Révise tes cours avec le rappel actif et la répétition espacée.** Neuron est une app de fiches en français, installable sur téléphone et PC (PWA), qui fonctionne hors ligne et se synchronise entre tes appareils. 100 % gratuite : pas d'abonnement, pas de clé API.

Conçue par un technicien systèmes & réseaux en alternance pour réviser l'admin sys, le réseau et la cyber (LPIC-1, CCNA, Active Directory…), mais elle marche pour n'importe quelle matière.

## Ce qui fait progresser (et pas juste stocker des cartes)

- **Rappel actif** : tu écris ta réponse *avant* de voir la correction.
- **Correction sans IA** : Neuron repère les mots-clés de la réponse attendue (ports, commandes, termes techniques) et te montre ceux que tu as trouvés ou oubliés. Tout se calcule sur l'appareil.
- **Répétition espacée FSRS** : l'algorithme moderne (celui d'Anki depuis 23.10) planifie chaque carte au moment où tu allais l'oublier. Objectif de mémorisation réglable (90 % par défaut).
- **3 types de cartes** : *Question* (fait précis), *Explique* (reformuler un concept, méthode Feynman), *Scénario* (dépanner une situation réelle).
- **Explication** facultative sous chaque réponse : le pourquoi, un exemple, un piège.
- **Révisions mélangées** entre matières (interleaving) et session **Points faibles** pour les cartes souvent oubliées.
- **Ma progression** : taux de réussite sur 30 jours, historique sur 14 jours, maîtrise par matière, charge à venir, série de jours.
- Annuler sa dernière note, raccourcis clavier (Espace, 1 à 4, Ctrl+Z), mode sombre automatique.

## Démarrer en local

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # build de production dans dist/
```

Sans configuration, Neuron stocke tout dans le navigateur (IndexedDB). Pense à **Réglages › Télécharger une sauvegarde** de temps en temps.

## Synchro téléphone / PC (gratuit, ~10 min)

1. Crée un compte sur [supabase.com](https://supabase.com) puis un projet (offre gratuite).
2. Dans **SQL Editor**, colle le contenu de [`supabase/schema.sql`](supabase/schema.sql) et clique sur **Run**.
3. Dans **Authentication › URL Configuration**, mets l'adresse de ton app (ex. `https://neuron-xxx.vercel.app`) dans *Site URL* et *Redirect URLs*.
4. Dans **Project Settings › API**, copie l'URL du projet et la clé `anon` publique.
5. Crée un fichier `.env.local` (voir `.env.example`) :
   ```
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=ta-cle-anon
   ```
6. Dans l'app : **Réglages › Recevoir un lien de connexion**, sur chaque appareil, avec le même e-mail.

La clé `anon` est faite pour être publique : la sécurité repose sur les règles RLS du schéma (chacun ne voit que ses données). Sur l'offre gratuite, un projet Supabase inactif 7 jours est mis en pause : il se relance en un clic depuis le tableau de bord.

## Mettre en ligne (Vercel, gratuit)

1. Sur [vercel.com](https://vercel.com), **Add New › Project** et importe ce dépôt GitHub.
2. Framework : *Vite* (détecté tout seul). Ajoute les deux variables `VITE_SUPABASE_*` dans *Environment Variables*.
3. Deploy. Chaque `git push` redéploie l'app.

Installer l'app : sur iPhone, Safari › Partager › *Sur l'écran d'accueil*. Sur Android et PC (Chrome/Edge), le bouton *Installer* dans la barre d'adresse.

## Format d'import CSV

```
question;réponse;matière;type;explication
"Quel port utilise LDAPS ?";"`636/TCP`";Active Directory;question;"LDAP chiffré en TLS. LDAP simple = 389."
"Explique la méthode AGDLP";"Comptes → Groupes Globaux → Groupes Domaine Local → Permissions";Active Directory;explique;"Ex : GG_Compta dans DL_Compta_RW"
```

- Séparateur `;` `,` ou tabulation, détecté automatiquement. Guillemets pour les champs qui contiennent le séparateur.
- Colonnes 3 à 5 facultatives. *matière* : créée si elle n'existe pas. *type* : `question`, `explique` ou `scenario`.
- Dans les textes : `` `code` ``, ```` ```bloc de code``` ````, `**gras**`, et `\n` pour un retour à la ligne.

### Générer un deck depuis un cours

Donne ton cours (PDF) à Claude ou à un autre assistant avec cette consigne, puis importe le fichier obtenu :

> À partir de ce cours, crée des fiches de révision au format CSV `question;réponse;matière;type;explication` (séparateur point-virgule, champs entre guillemets). Une notion par fiche, pas de question oui/non. Environ 60 % de type `question`, 25 % `explique`, 15 % `scenario`. Commandes et ports entre backticks. Uniquement ce qui est dans le cours.

## Brancher une IA plus tard (facultatif)

Tout est prêt dans [`src/lib/ai.ts`](src/lib/ai.ts) : une interface `AiProvider` (correction de réponse, génération de fiches) à implémenter, par exemple via une fonction serveur qui garde la clé API secrète, ou un modèle local avec Ollama. Rien n'est appelé tant qu'aucun fournisseur n'est enregistré.

## Stack

React 18 · TypeScript · Vite · vite-plugin-pwa (Workbox) · Dexie (IndexedDB) · ts-fsrs · Supabase · IBM Plex Sans & JetBrains Mono (auto-hébergées).

L'interface suit un design system construit avec le skill *ui-ux-pro-max* : identité « fiche bristol » (papier ligné, marge rouge, encre bleue), cibles tactiles de 44 px, contrastes AA, focus visibles, `prefers-reduced-motion` respecté.
