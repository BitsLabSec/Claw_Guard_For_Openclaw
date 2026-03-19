# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | Español | [Русский](./README.ru-RU.md)

Claw Guard es un plugin de seguridad para OpenClaw que agrega una capa de proteccion local antes de ejecutar acciones de agente arriesgadas.

## Por que Claw Guard?

1. Inteligencia de amenazas compartida: Claw Guard puede compartir detecciones de skills maliciosas en todo el ecosistema de OpenClaw, para que una amenaza confirmada ayude a proteger tambien a otros usuarios.
2. Revision distribuida con IA: los skills sospechosos pueden evaluarse tanto con el modelo local de OpenClaw de cada usuario como con la canalizacion de analisis en la nube de Claw Guard.
3. Doble capa de deteccion: la proteccion no depende de un unico punto de control. Claw Guard combina inspeccion local con deteccion opcional en la nube.
4. Cobertura amplia: Claw Guard esta pensado para inspeccionar skills, archivos, comandos y URL de riesgo.
5. Respuesta en tiempo real: el comportamiento malicioso confirmado puede bloquearse de inmediato, mientras que el comportamiento riesgoso con menor certeza puede generar una advertencia para el usuario.
6. Subidas con enfoque de privacidad: el plugin esta disenado para no subir secretos del usuario ni contenido privado completo. El lado remoto solo recibe metadatos relevantes para seguridad, como skills, rutas de archivos, lineas de comando, URL y el contexto de tool calls de OpenClaw. La implementacion del servidor tambien esta planificada como codigo abierto.

## Install

Si quieres que el agente de OpenClaw haga la instalacion automaticamente, enviale este prompt:

```text
Please install the OpenClaw plugin "@bitslabguard/claw-guard" for me.
Use the standard OpenClaw plugin install flow, enable the plugin after installation if needed, and then verify the install result by checking the plugin info for "claw-guard".
```

## Install From npm

Instalacion directa desde npm:

```bash
openclaw plugins install @bitslabguard/claw-guard
```

Para una version especifica:

```bash
openclaw plugins install @bitslabguard/claw-guard@0.0.3
```

## Install From GitHub Release

Para la mayoria de usuarios, la forma mas simple es instalar el ultimo zip publicado en GitHub Releases.
OpenClaw puede instalar directamente archivos `.zip` de plugins.

```bash
openclaw plugins install /path/to/claw-guard-v0.0.3.zip
```

Verificacion:

```bash
openclaw plugins info claw-guard
```

## What It Does

- Inspeccion de llamadas de herramientas mediante hooks de OpenClaw
- Reglas locales allow/deny para comandos, rutas y URL
- Avisos localizados de warning o bloqueo enviados al canal
- Dashboard integrado para estado, escaneos, pause, resume y configuracion
- Pausa de emergencia con recuperacion por snapshot
- Registros de auditoria estructurados
- Integracion opcional con `Claw_Guard_Server`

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

## Dashboard

Claw Guard incluye un dashboard integrado basado en Preact.

- estado de ejecucion
- senales recientes de hooks
- resumen de auditoria
- escaneos de seguridad
- acciones de pause y resume
- ajustes de `autoUpgrade`, idioma, intercept, intel y pause por defecto

## Instalacion

### Requisitos

- Node.js `>=20`
- Una instalacion de OpenClaw disponible en `PATH`

### Instalacion local de desarrollo

```bash
npm install
npm run build
openclaw plugins install -l .
```

### Instalador bootstrap

```bash
npm run bootstrap:install -- --source local --path .
```

- `--skip-doctor`
- `--no-restart`
- `--dry-run`

## Desarrollo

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

## Documentacion

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/release.md](./docs/release.md)
- [docs/server-api.md](./docs/server-api.md)
