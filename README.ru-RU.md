# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | Русский

Claw Guard — eto plugin bezopasnosti dlia OpenClaw, kotoryi dobavliaet lokalnyi zashchitnyi sloi pered vypolneniem riskovannykh deistvii agenta.

## Osnovnye vozmozhnosti

- Proverka vyzovov instrumentov cherez OpenClaw hooks
- Lokalnye allow/deny pravila dlia komand, putei i URL
- Lokalizovannye preduprezhdeniia i blokirovki v chat-kanalakh
- Vstroennyi dashboard dlia statusa, skanov, pause, resume i nastroek
- Avariinaia pauza so snapshot-vosstanovleniem
- Strukturirovannye audit-logi
- Neobiazatelnaia integratsiia s `Claw_Guard_Server`

## Komandy

- `/sec_help`
- `/uninstall`
- `/uninstall confirm <token>`
- `/sec_openclaw_upgrade`
- `/sec_openclaw_upgrade confirm <token>`
- `/sec_scan`
- `/sec_language [auto|locale]`
- `/sec_block_stats [count]`

## Ustanovka

```bash
npm install
npm run build
openclaw plugins install -l .
```

## Razrabotka

```bash
npm install
npm run build
npm run typecheck
npm test
npm run check
```

## Dokumentatsiia

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/release.md](./docs/release.md)
