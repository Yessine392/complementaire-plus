# Complémentaire +

Déposez votre contrat de mutuelle (PDF ou photos) : l'appli le traduit en avantages simples
(« 2 séances de kiné par an ») et vous cochez ce que vous avez utilisé.

## Déploiement Vercel

1. Importer ce dépôt sur https://vercel.com/new (aucun réglage de build : site statique + fonction `api/analyse.js`).
2. Dans *Settings → Environment Variables*, ajouter **une** des deux clés :
   - `GEMINI_API_KEY` : clé gratuite créée sur https://aistudio.google.com/apikey (en formule gratuite, Google peut utiliser les données envoyées pour améliorer ses produits) ;
   - ou `ANTHROPIC_API_KEY` (payante, prioritaire si présente).
   Optionnel : `GEMINI_MODEL` pour forcer un modèle (par défaut `gemini-flash-latest`).
3. Redéployer. Sans clé, le site fonctionne mais les avantages s'ajoutent à la main.

Les coches sont enregistrées dans le navigateur (localStorage) de chaque appareil.
