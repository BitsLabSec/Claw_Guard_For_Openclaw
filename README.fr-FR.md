# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | Français | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Русский](./README.ru-RU.md)

Claw Guard est un plugin de securite OpenClaw qui ajoute une couche de protection locale avant l execution d actions agent risquees.

## Pourquoi Claw Guard ?

1. Renseignement sur les menaces partage: Claw Guard peut partager les detections de skills malveillants dans l ecosysteme OpenClaw, afin qu une menace confirmee protege aussi les autres utilisateurs.
2. Revue IA distribuee: les skills suspects peuvent etre evalues a la fois par le modele OpenClaw local de chaque utilisateur et par la pipeline d analyse cloud de Claw Guard.
3. Double couche de detection: la protection ne repose pas sur un seul point de controle. Claw Guard combine l inspection locale et la detection cloud optionnelle.
4. Couverture large: Claw Guard est concu pour inspecter les skills, fichiers, commandes et URL a risque.
5. Reponse en temps reel: un comportement malveillant confirme peut etre bloque immediatement, tandis qu un comportement risque avec une confiance plus faible peut declencher un avertissement.
6. Uploads respectueux de la vie privee: le plugin est concu pour ne pas televerser les secrets des utilisateurs ni leur contenu prive complet. Le service distant ne recoit que des metadonnees utiles a la securite, comme les skills, chemins de fichiers, lignes de commande, URL et le contexte des tool calls OpenClaw. L implementation serveur doit egalement etre open source.

## Install

Si vous voulez que l agent OpenClaw fasse l installation automatiquement, envoyez-lui ce prompt :

```text
Please install the OpenClaw plugin "@bitslabguard/claw-guard" for me.
Use the standard OpenClaw plugin install flow, enable the plugin after installation if needed, and then verify the install result by checking the plugin info for "claw-guard".
```

## Install From npm

Installation directe depuis npm :

```bash
openclaw plugins install @bitslabguard/claw-guard
```

Pour une version specifique :

```bash
openclaw plugins install @bitslabguard/claw-guard@0.0.3
```

## Install From GitHub Release

Pour la plupart des utilisateurs, le plus simple est d installer le zip publie le plus recent depuis GitHub Releases.
OpenClaw peut installer directement une archive plugin `.zip`.

```bash
openclaw plugins install /path/to/claw-guard-v0.0.3.zip
```

Verification :

```bash
openclaw plugins info claw-guard
```

## What It Does

- Inspection des appels d outils via les hooks OpenClaw
- Regles locales allow/deny pour commandes, chemins et URL
- Notifications localisees de warning ou de blocage dans les canaux
- Dashboard integre pour l etat, les scans, pause, resume et la configuration
- Pause d urgence avec restauration par snapshot
- Journaux d audit structures
- Integration optionnelle avec `Claw_Guard_Server`

## Fonctionnalites principales

- Inspection des appels d outils via les hooks OpenClaw
- Regles locales allow/deny pour commandes, chemins et URL
- Notifications localisees de warning ou de blocage dans les canaux
- Dashboard integre pour l etat, les scans, pause, resume et la configuration
- Pause d urgence avec restauration par snapshot
- Journaux d audit structures
- Integration optionnelle avec `Claw_Guard_Server`

## Commandes

- `/sec_help`
- `/uninstall`
- `/uninstall confirm <token>`
- `/sec_openclaw_upgrade`
- `/sec_openclaw_upgrade confirm <token>`
- `/sec_scan`
- `/sec_language [auto|locale]`
- `/sec_block_stats [count]`

## Dashboard

Claw Guard embarque un dashboard base sur Preact.

- etat runtime
- signaux hook recents
- resume d audit
- scans de securite
- actions pause et resume
- reglages `autoUpgrade`, langue, interception, intel et pause par defaut

## Installation

### Exigences

- Node.js `>=20`
- Une installation OpenClaw disponible dans `PATH`

### Installation locale de developpement

```bash
npm install
npm run build
openclaw plugins install -l .
```

### Installeur bootstrap

```bash
npm run bootstrap:install -- --source local --path .
```

- `--skip-doctor`
- `--no-restart`
- `--dry-run`

## Developpement

```bash
npm install
npm run build
npm run typecheck
npm test
npm run check
```

## Release

```bash
npm run release:version -- 0.0.3
npm run build
npm run release:pack
```

## Documentation

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/release.md](./docs/release.md)
- [docs/server-api.md](./docs/server-api.md)
