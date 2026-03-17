# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | Deutsch | [Español](./README.es-ES.md) | [Русский](./README.ru-RU.md)

Claw Guard ist ein OpenClaw-Sicherheitsplugin, das vor riskanten Agent-Aktionen eine lokale Schutzschicht einzieht.

## Hauptfunktionen

- Pruefung riskanter Tool-Aufrufe ueber OpenClaw-Hooks
- Lokale Allow/Deny-Regeln fuer Befehle, Pfade und URLs
- Lokalisierte Warn- und Blockmeldungen im Chat
- Integriertes Dashboard fuer Status, Scans, Pause, Resume und Einstellungen
- Notfall-Pause mit Snapshot-Wiederherstellung
- Strukturierte Audit-Logs
- Optionale Anbindung an `Claw_Guard_Server`

## Chat-Befehle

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

## Entwicklung

```bash
npm install
npm run build
npm run typecheck
npm test
npm run check
```

## Dokumentation

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/release.md](./docs/release.md)
