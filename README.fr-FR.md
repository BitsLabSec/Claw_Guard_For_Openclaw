# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | Français | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Русский](./README.ru-RU.md)

Claw Guard est un plugin de securite OpenClaw qui ajoute une couche de protection locale avant l execution d actions agent risquees.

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

## Installation

```bash
npm install
npm run build
openclaw plugins install -l .
```

## Developpement

```bash
npm install
npm run build
npm run typecheck
npm test
npm run check
```

## Documentation

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
