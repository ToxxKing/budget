# Budget — PWA iPhone hors connexion

Application de budget personnel installable sur l'écran d'accueil de l'iPhone. Elle fonctionne sans connexion et garde toutes les données sur l'appareil.

## Mettre en ligne (une seule fois, ~5 min)

1. Crée un dépôt GitHub vide, par exemple `budget`.
2. Pousse ce dossier :
   ```bash
   git init && git add . && git commit -m "Budget v2"
   git branch -M main
   git remote add origin https://github.com/<ton-pseudo>/budget.git
   git push -u origin main
   ```
3. Sur GitHub : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
4. L'onglet **Actions** lance les tests puis le build. Une fois terminé, l'appli est en ligne sur `https://<ton-pseudo>.github.io/budget/`.

Chaque `git push` sur `main` redéploie automatiquement. L'appli installée se met à jour seule à la prochaine ouverture.

> Autre hébergement possible : `npm run build`, puis envoie le contenu de `dist/` par FTP sur n'importe quel hébergement HTTPS (ex. un sous-domaine de freedev.app). Le build fonctionne à la racine comme dans un sous-dossier.

## Installer sur l'iPhone

1. Ouvre l'adresse dans **Safari** (pas Chrome : sur iOS, seul Safari installe les PWA de façon fiable).
2. Bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
3. Ouvre l'appli depuis l'icône. À partir de là, utilise toujours l'icône : les données de l'appli installée sont séparées de celles de Safari.

## Nouveautés de la version 4.26
- L'argent liquide compte comme de l'argent à dépenser : il s'ajoute à celui du compte pour vivre jusqu'à la paie, et il n'est plus dans l'argent de côté. L'accueil le montre sous le solde du compte.
- Une dépense peut être notée « En liquide » : elle baisse le liquide, pas le compte, et un relevé importé ne la confond pas avec une opération de la banque.
- Un texte à coller peut donner le montant en liquide.

## Nouveautés de la version 4.25
- Ma paie : la mission est encore prolongée, jusqu'au 28 février 2027. La paie de mars compte les nuits en plus. La nuit du 28 n'est pas comptée tant qu'elle n'est pas confirmée : elle s'ajoute en touchant le 28 dans « Ma paie ».
- La nouvelle date s'applique toute seule à l'ouverture, sans toucher aux dépenses ni aux nuits déjà changées.

## Nouveautés de la version 4.24
- Un texte à coller peut changer l'argent de côté sans toucher à celui du compte (achat payé en liquide, par exemple).

## Nouveautés de la version 4.23
- L'argent du compte est gardé pour vivre jusqu'à la paie de janvier : l'accueil montre ce qu'il en reste et combien ça fait par jour. Il n'est plus compté dans ce qui reste en fin de mois, ni pour les projets. Le budget par semaine reprend avec la paie.

## Nouveautés de la version 4.22
- Ma paie : la mission est prolongée jusqu'à la nuit du 14 au 15 février 2027. La paie de février devient une paie classique, et le solde de tout compte (fin de mission et congés payés) passe en mars.
- La nouvelle date s'applique toute seule à l'ouverture. Les nuits retirées, le bulletin reçu, la prime et les réglages de paie sont gardés.

## Nouveautés de la version 4.21
- Ma paie : un dimanche est majoré à 100 % seulement si le samedi du même week-end est travaillé, sinon à 50 %.

## Nouveautés de la version 4.20
- Un texte collé peut ajouter des dépenses lues sur une capture de la banque et remettre le solde à jour. Celles déjà notées ne sont pas ajoutées deux fois, et le relevé suivant les reconnaît.

## Nouveautés de la version 4.19
- Sur l'accueil, le soleil se lève à mesure que la paie approche (avant, il se couchait).

## Nouveautés de la version 4.18
- Nouveau logo : un soleil avec un euro. Pour l'avoir sur un iPhone où l'appli est déjà installée : sauvegarder dans Fichiers, ajouter l'appli à l'écran d'accueil une deuxième fois depuis Safari, y restaurer la sauvegarde, puis supprimer l'ancienne icône.

## Nouveautés de la version 4.17
- Un plan complet collé avant la mise à jour est terminé tout seul à l'ouverture : les anciennes lignes sont retirées, avec un bouton pour annuler.
- Un vieux plan ne peut plus remplacer un plan plus récent. L'appli affiche la date du plan appliqué.
- L'appli cherche une mise à jour à chaque fois qu'on y revient.

## Nouveautés de la version 4.16
- Un plan complet remplace toutes les lignes du budget, quelles que soient celles déjà présentes sur le téléphone. Les dépenses et les paiements restent, et les lignes retirées sont affichées.

## Nouveautés de la version 4.15
- Un plan collé peut arrêter des abonnements et retirer des lignes à payer. Le relevé suivant ne les rajoute pas.

## Nouveautés de la version 4.14
- Un plan collé peut aussi compter la prime PEAK. Un plan corrigé, collé par-dessus le premier, garde le solde et les dépenses notées depuis.

## Nouveautés de la version 4.13
- Un plan de budget préparé hors de l'appli se colle d'un geste : argent réel, lignes modifiées, reports et budget par semaine. Les dépenses saisies ne changent pas.
- Budget par semaine : l'accueil dit ce qu'il reste à dépenser jusqu'à dimanche. Il se change en touchant « Sur ton compte ».

## Nouveautés de la version 4.12
- **Nouveau style « coucher de soleil »** sur tous les écrans : fond bleu nuit, cartes ambre, corail et menthe, police Gabarito (embarquée et mise en cache pour marcher hors connexion). Sur l'accueil, le soleil descend à mesure que la paie approche.
- Nouvelle icône. Sur un iPhone où l'appli est déjà installée, iOS garde l'ancienne icône.

## Nouveautés de la version 4.11
- Un mois se clôture seulement une fois terminé. Un mois en cours clôturé trop tôt se rouvre tout seul : ses dépenses comptent à nouveau dans ce mois.
- L'accueil montre l'argent sur le compte et les dépenses du mois en cours, mis à jour à chaque dépense ajoutée, modifiée ou supprimée.

## Nouveautés de la version 4.10
- « Coller mon relevé » : un relevé préparé hors de l'appli s'importe d'un seul geste, depuis le presse-papiers.

## Nouveautés de la version 4.9
- L'import adapte le budget tout seul : les dépenses perso des mois suivants sont calculées au rythme réel du relevé, et les abonnements absents sont ajoutés. Tout reste modifiable, et un montant changé à la main n'est plus recalculé.
- Un relevé déjà importé peut être rechoisi pour adapter le budget, sans rien compter deux fois.

## Nouveautés de la version 4.8
- « Mon argent aujourd'hui » : l'appli part du vrai solde du compte et de l'argent de côté. Un relevé BoursoBank met le solde à jour tout seul.
- L'accueil montre le calcul (ce que tu as, ce qui rentre, ce qui sort, les projets) et explique plus simplement quand il manque de l'argent.
- Ce qui n'est pas payé un mois revient le mois suivant (Dépenses → « Reste des mois d'avant »), clôturé ou non.
- Au changement de mois, l'argent qui reste des mois d'avant est gardé dans les calculs tant qu'il y a des projets à payer.
- L'import repère les abonnements absents du budget et propose de les ajouter.
- Import du relevé BoursoBank (export CSV) : le montant de chaque opération est lu correctement, avec le nom propre du commerçant.
- Les opérations déjà comptées dans l'appli (relevé de départ, dépenses saisies à la main, lignes déjà cochées) sont mises de côté au lieu d'être comptées deux fois.
- Une dépense importée est rattachée à une ligne qui existe ce mois-là, comme une dépense saisie à la main.

## Nouveautés de la version 4.6
- Les enveloppes ne sont plus affichées (Dépenses, saisie, Analyses, clôture). Rien n'est supprimé : leurs lignes restent dans « Mon budget détaillé » et comptent toujours dans les calculs.
- Une dépense saisie utilise d'abord l'argent prévu en « Vie courante » pour son mois, sans rien demander.

## Nouveautés de la version 4.5
- **Modifier sur place** : dans Dépenses, touche une charge, une dette ou une enveloppe pour la changer. Le rond, à gauche, sert à cocher « payé ».
- **Seulement ce mois ou tous les mois** : une ligne mensuelle peut avoir un montant différent pour un seul mois (`item.overrides`), les autres mois ne bougent pas.
- La paie du mois, l'ajout d'une ligne et les enveloppes sont accessibles depuis Dépenses ; le virement se modifie depuis Épargne. Chaque modification peut être annulée.

## Nouveautés de la version 4.4

- Ma paie : la nuit du 25 décembre et celle du 1er janvier sont comptées avec la règle des jours fériés (3h10 au taux de base, puis 6h15 majorées nuit + repos compensateur). Décembre : 16 nuits, environ 2 446 € net. La mission s'arrête le 2 janvier au matin.
- Prime PEAK (500 € brut, environ 393 € net) : interrupteur pour la compter ou non, et choix du mois (janvier ou février). Comptée, elle entre aussi dans la fin de mission et les congés payés. Elle remplace l'ancienne « Prime Q4 ».
- Réglages de paie : taux de prélèvement à la source, net/brut, IFM et congés payés.
- « J'ai reçu mon bulletin » : saisir le vrai brut et le vrai net d'un mois remplace l'estimation.
- Février (solde de tout compte) recalculé sur tout le brut de la mission : environ 1 108 € net sans la prime PEAK, 1 190 € avec.

## Nouveautés de la version 4.3

- Écran « Ma paie » (touche la carte « Prochaine paie ») : tes nuits sont préremplies (vendredi au lundi, jusqu'au 2 janvier, sans le 25 décembre). Touche une nuit pour la retirer ou l'ajouter (jusqu'au 12 janvier, souplesse du contrat).
- Brut, net (≈ 78,6 %), date de virement, et en dernière paie l'indemnité de fin de mission + congés payés (10 % + 10 %). Les paies prévues du budget suivent automatiquement.

## Nouveautés de la version 4.2

- Scooter payé en deux fois : 2 300 € en janvier, 840 € en février (reste du scooter, carte grise, équipement).

## Nouveautés de la version 4.1

- Comptes réels au 17 décembre 2026 (relevé BoursoBank) : Hadrien remboursé, 250 € pour maman, 904 € mis de côté (liquide + Trade Republic), 448,80 € de dépenses saisies.
- Moi → « Mettre à jour avec mes comptes du 17 décembre » applique tout ça sur une appli déjà installée (annulable).

## Nouveautés de la version 4.0

- **Nouvelle interface** : fond bordeaux, grosses cartes de couleur, police Bricolage Grotesque (embarquée, marche hors connexion).
- **Onglets** : Accueil, Projets, + (ajouter une dépense), Dépenses, Moi.
- **Accueil** : ce que tu peux dépenser jusqu'à ta prochaine paie sans toucher à tes projets, et par jour.
- **Projets** : les achats prévus (catégorie « Projets ») avec ce qui sera de côté avant leur mois. Un projet ou un bonus « à vérifier » est affiché mais pas compté.
- **Je peux me l'acheter ?** : un nom, un prix, et la date à partir de laquelle ça passe sans mettre tes projets en danger.
- **Tes chiffres de décembre 2026** sont préremplis (paies, charges, dettes, scooter). Si l'appli est déjà installée avec d'anciennes données : Moi → « Recharger mes chiffres de décembre 2026 » (tes dépenses saisies sont gardées, et c'est annulable).
- Le jour de paie est fixé au 10 du mois (`settings.payDay` dans `src/lib/defaults.js`).

## Nouveautés de la version 3.1

- **Import du relevé bancaire** (Réglages → Banque) : télécharge le relevé de tes opérations au format CSV ou OFX depuis l'espace client de ta banque, puis choisis-le dans l'appli. Chaque opération reçoit une catégorie proposée (règle apprise, nom d'une ligne du budget comme « Canal+ », ou enseigne connue comme Carrefour, Deliveroo, Zara). Tu corriges si besoin, et l'appli retient tes corrections. Les dépenses vont dans les enveloppes, les prélèvements cochent les charges fixes au montant réel. Une opération n'est jamais importée deux fois, et les mois clôturés ne sont pas touchés. Le fichier est lu sur l'iPhone, rien n'est envoyé.
- **Analyses** (icône camembert sur l'accueil) : répartition des dépenses du mois, prévu vs réel, enveloppes, plus grosses dépenses et évolution sur 6 mois.
- **Projections** : l'horizon « Fin d'année » avance tout seul (décembre de l'année prochaine) au lieu de s'arrêter en 2027.
- **Taux du Livret A / LDDS** modifiable dans les Réglages, appliqué à tes comptes ; un rappel apparaît dans Épargne quand la période de validité est passée.
- **Annuler** ne revient en arrière que si rien d'autre n'a changé entre-temps, pour ne jamais effacer une saisie récente.

## Où sont mes données ?

| Élément | Choix | Pourquoi |
|---|---|---|
| Stockage | IndexedDB (`idb-keyval`) | Pas de limite de 5 Mo comme `localStorage`, écriture asynchrone, et c'est ce stockage que `navigator.storage.persist()` protège. |
| Protection | `navigator.storage.persist()` au lancement | Demande à iOS de ne pas effacer les données sous pression de stockage. |
| Écriture | Différée de 300 ms + écriture immédiate quand l'appli passe en arrière-plan | iOS peut fermer une PWA sans prévenir. |
| Sauvegarde | Fichier JSON via la feuille de partage iOS → « Enregistrer dans Fichiers » | Copie dans iCloud Drive, sans serveur. Rappel sur l'accueil après 7 jours (réglable). |

**À savoir :** supprimer l'icône de l'écran d'accueil efface les données. Sauvegarde avant. L'appli accepte aussi les sauvegardes JSON de la première version (artifact claude.ai).

## Développement

```bash
npm install
npm run dev      # serveur local, accessible depuis l'iPhone sur le même Wi-Fi
npm test         # tests du moteur de calcul et de l'import bancaire (Vitest)
npm run build    # build de production dans dist/
```

## Architecture

```
src/
  lib/
    engine.js       Moteur de calcul pur (prévu, réel, clôture, reports, comptes, projections, objectifs)
    engine.test.js  Tests Vitest du moteur
    bankImport.js   Lecture des relevés CSV/OFX, catégorisation automatique, règles apprises
    bankImport.test.js
    defaults.js     Données de départ, catégories, migration v1 → v2
    storage.js      IndexedDB + secours localStorage, persistance, détection PWA
    backup.js       Export JSON/CSV par partage iOS, import
    store.jsx       État global (Context React), sauvegarde automatique
    dates.js, format.js
  components/       UI réutilisable, graphiques SVG, feuilles d'édition
  tabs/             Accueil, Budget, Épargne, Simuler, Analyses, Réglages
```

**Choix techniques**
- **React + Vite** : build rapide, et `vite-plugin-pwa` génère le service worker (Workbox) et le manifest.
- **Tailwind CSS** : thème sombre défini une fois dans `tailwind.config.js`, classes utilitaires dans les composants.
- **Graphiques en SVG fait main** : environ 3 Ko au lieu d'environ 400 Ko pour une librairie de graphiques, et un contrôle total du toucher.
- **Police système (SF Pro)** : rendu natif iOS, aucun téléchargement, fonctionne hors connexion.
- **Moteur séparé de l'interface** : toute la logique financière est testable sans navigateur.

## Logique des calculs

- **Prévu** : salaire + revenus annexes du mois − charges fixes − dettes du mois − enveloppes (budget + report éventuel).
- **Réel** : dépenses saisies + échéances cochées (au montant prévu) + revenus annexes cochés « reçus ».
- **Reste à vivre (mois en cours)** : prévu, corrigé par le réel. Un dépassement d'enveloppe le fait baisser.
- **Clôture** : fige le mois. Les échéances non cochées peuvent être comptées payées ou ignorées. Le montant épargné est réparti entre les comptes selon leur part. On ne peut clôturer que le premier mois ouvert, et seulement le dernier mois clôturé peut être rouvert.
- **Report d'enveloppe** : en mode « Reporter », le reste d'une semaine s'ajoute à la suivante, et le reste du mois s'ajoute au budget du mois suivant. Il n'est pas compté comme épargné, puisqu'il reste disponible. En mode « Vers l'épargne », le reste est compté épargné à la clôture.
- **Intérêts** : taux annuel ÷ 12, appliqué chaque mois au solde. C'est une approximation : le Livret A calcule par quinzaine et verse les intérêts en fin d'année.
- **Objectif inversé** : (objectif − déjà de côté) ÷ nombre de mois restants, comparé au surplus du mois type.
