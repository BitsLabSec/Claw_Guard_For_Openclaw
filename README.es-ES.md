# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | Español | [Русский](./README.ru-RU.md)

Claw Guard es un plugin de seguridad para OpenClaw que agrega una capa de proteccion local antes de ejecutar acciones de agente arriesgadas.

## Funciones principales

- Inspeccion de llamadas de herramientas mediante hooks de OpenClaw
- Reglas locales allow/deny para comandos, rutas y URL
- Avisos localizados de warning o bloqueo enviados al canal
- Dashboard integrado para estado, escaneos, pause, resume y configuracion
- Pausa de emergencia con recuperacion por snapshot
- Registros de auditoria estructurados
- Integracion opcional con `Claw_Guard_Server`

## Comandos

- `/sec_help`
- `/uninstall`
- `/uninstall confirm <token>`
- `/sec_openclaw_upgrade`
- `/sec_openclaw_upgrade confirm <token>`
- `/sec_scan`
- `/sec_language [auto|locale]`
- `/sec_block_stats [count]`

## Instalacion

```bash
npm install
npm run build
openclaw plugins install -l .
```

## Desarrollo

```bash
npm install
npm run build
npm run typecheck
npm test
npm run check
```

## Documentacion

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/release.md](./docs/release.md)
