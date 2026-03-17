# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | 한국어 | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Русский](./README.ru-RU.md)

Claw Guard는 위험한 Agent 동작이 실제 실행되기 전에 로컬 보안 계층을 추가하는 OpenClaw 보안 플러그인입니다.

## 주요 기능

- OpenClaw hooks 기반 위험 도구 호출 검사
- 명령, 경로, URL에 대한 로컬 allow/deny 규칙
- 채널로 다시 보내는 현지화된 경고/차단 알림
- 상태, 스캔, pause, resume, 설정을 위한 내장 dashboard
- 스냅샷 복구 기반 긴급 pause / resume
- 구조화된 감사 로그
- 선택적 `Claw_Guard_Server` 연동

## 채팅 명령

- `/sec_help`
- `/uninstall`
- `/uninstall confirm <token>`
- `/sec_openclaw_upgrade`
- `/sec_openclaw_upgrade confirm <token>`
- `/sec_scan`
- `/sec_language [auto|locale]`
- `/sec_block_stats [count]`

## 설치

### 요구 사항

- Node.js `>=20`
- `PATH` 에 있는 OpenClaw

### 로컬 개발 설치

```bash
npm install
npm run build
openclaw plugins install -l .
```

또는 workspace 루트에서:

```bash
openclaw plugins install -l ./Claw_Guard
```

## 개발

```bash
npm install
npm run build
npm run typecheck
npm test
npm run check
```

## 문서

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/release.md](./docs/release.md)
