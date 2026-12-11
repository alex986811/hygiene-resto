# Hygiène resto

Appli web (PWA) pour consulter, même sans réseau, le niveau d'hygiène et l'historique des contrôles sanitaires officiels **Alim'confiance** des restaurants et commerces alimentaires en France.

Ouvrir le site une fois sur le téléphone, puis « Ajouter à l'écran d'accueil ». Les données (≈ 9 Mo compressées) restent ensuite sur l'appareil.

## Données

Source : résultats des contrôles officiels sanitaires « Alim'confiance », ministère de l'Agriculture et de la Souveraineté alimentaire, Licence Ouverte. Appli non officielle.

L'export officiel ne contient que le dernier contrôle de chaque établissement sur un an glissant. L'historique est reconstitué à partir d'archives publiques de cet export :

- `cquest/data-alim-confiance` : archive quotidienne, avril 2017 → octobre 2024 ;
- `flemops/alimconfiance-archive` : archive hebdomadaire depuis août 2026 ;
- copies ponctuelles de l'export trouvées dans d'autres dépôts publics (2020, 2021, 2023-2024, 2025-2026).

Trous connus : contrôles de février à octobre 2019 et d'octobre 2024 à juillet 2025.

`scripts/merge.py` fusionne les versions, `scripts/build.py` produit `data.json`. Pour mettre à jour : régénérer `data.json` et `version.json`, l'appli télécharge la nouvelle version au prochain lancement avec réseau.
