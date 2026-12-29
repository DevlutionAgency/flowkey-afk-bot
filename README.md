# Flowkey Multi-Bot AFK Manager

Gestionnaire **multi-bots Discord** conçu pour maintenir plusieurs bots **AFK 24/7** dans les salons vocaux de **Flowkey Communauté** (ex: 2 bots dans une même room, ou 1 bot par room) afin de garder le serveur actif et vivant.

> **Important** : Chaque bot dans une room doit avoir son propre **Token de Bot Discord** (créé sur le [Discord Developer Portal](https://discord.com/developers/applications)), car Discord limite chaque compte bot à **1 seul salon vocal à la fois par serveur**.

## Mise en place

1. Crée autant d'applications/bots que nécessaire sur le [Discord Developer Portal](https://discord.com/developers/applications) (ex: `Bot-1`, `Bot-2`, `Bot-3`...) et invite-les sur **Flowkey Communauté** avec les permissions :
   - `Connect` (Se connecter)
   - `View Channel` (Voir les salons)
   - `Use Application Commands` (pour le premier bot qui gère `/afk`)
2. Copie `.env.example` en `.env` et ajoute tes tokens :
   ```env
   DISCORD_TOKEN_1=ton_token_1
   DISCORD_TOKEN_2=ton_token_2
   DISCORD_TOKEN_3=ton_token_3
   ```
3. Configure `config.json` :
   - `guildId` : l'ID de ton serveur **Flowkey Communauté**
   - `bots` : liste tes bots avec :
     - `name` : nom interne (ex: `Bot-1`, `Bot-2`)
     - `tokenEnv` : nom de la variable dans `.env` (ex: `DISCORD_TOKEN_1`)
     - `voiceChannelId` : ID de la room où ce bot doit rester AFK (tu peux mettre **le même ID** pour deux bots afin d'en avoir 2 dans la même room)
     - `selfMute` / `selfDeaf` : `true` ou `false` (mettre `selfDeaf: false` évite l'icône casque coupé)
     - `presence` : statut (`online`, `idle`, `dnd`) et activité (`Listening`, `Playing`, `Watching`)

## Lancement

Double-clique sur `start.bat` ou lance :
```bash
npm start
```

## Commandes Slash (`/afk`)

Gérées par le premier bot de la liste :
- `/afk status` : Affiche tous les bots et la room où chacun est connecté.
- `/afk move bot:<nom> salon:<salon>` : Déplace un bot vers une autre room et sauvegarde le changement.
- `/afk leave [bot]` : Déconnecte un bot (ou tous si `bot` est vide).
- `/afk reconnect [bot]` : Reconnecte un bot (ou tous si `bot` est vide).
