# Complémentaire +

Déposez votre contrat de mutuelle (PDF ou photos) : l'appli le traduit en avantages simples
(« 2 séances de kiné par an ») et vous cochez ce que vous avez utilisé.

Site 100 % statique, sans serveur ni API : la lecture des contrats se fait **dans le navigateur**
avec le modèle open source Qwen3.5-2B (transformers.js + WebGPU). Le contrat ne quitte jamais l'appareil.

- Premier usage : environ 2,2 Go téléchargés une fois depuis Hugging Face, puis gardés en cache.
- Nécessite WebGPU (Chrome ou Edge récent sur ordinateur ; certains téléphones récents).
- Sans WebGPU, une lecture simplifiée sans IA (règles sur le texte du PDF) prend le relais ; les avantages trouvés sont marqués « à vérifier ». Les photos et scans demandent WebGPU.
- Les coches sont enregistrées dans le navigateur (localStorage) de chaque appareil, avec un bouton de sauvegarde / restauration (fichier JSON) pour changer d'appareil.
- Les compteurs suivent la période de chaque avantage : année civile par défaut, ou fenêtre glissante de 2, 3 ou 4 ans (lunettes, audition…). L'historique des dates est conservé.

## Déploiement Vercel

Importer ce dépôt sur https://vercel.com/new et cliquer sur Deploy : aucun réglage ni variable d'environnement.
