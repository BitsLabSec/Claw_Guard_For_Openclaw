# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | [日本語](./README.ja-JP.md) | 한국어 | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Русский](./README.ru-RU.md)

Claw Guard는 위험한 Agent 동작이 실제 실행되기 전에 로컬 보안 계층을 추가하는 OpenClaw 보안 플러그인입니다.

## Why Claw Guard?

1. 위협 인텔리전스 공유: Claw Guard는 OpenClaw 생태계 전반에서 악성 skill 탐지 결과를 공유할 수 있으므로, 한 번 확인된 위협이 다른 사용자 보호에도 바로 활용됩니다.
2. 분산 AI 검토: 의심스러운 skill은 각 사용자의 로컬 OpenClaw 모델과 Claw Guard의 클라우드 분석 파이프라인 양쪽에서 함께 평가할 수 있습니다.
3. 이중 탐지 계층: 보호는 단일 검사 지점에 의존하지 않습니다. Claw Guard는 로컬 검사와 선택적 클라우드 탐지를 함께 사용합니다.
4. 넓은 검사 범위: Claw Guard는 위험한 skill, 파일, 명령, URL을 검사하도록 설계되었습니다.
5. 실시간 대응: 악의적 행위가 확인되면 즉시 차단할 수 있고, 확신은 낮지만 위험한 행위에는 사용자에게 경고를 보낼 수 있습니다.
6. 개인정보를 고려한 업로드 정책: 이 플러그인은 사용자 비밀이나 전체 개인 콘텐츠를 업로드하지 않도록 설계되었습니다. 원격 측에는 skill, 파일 경로, 명령줄, URL, OpenClaw tool-call 컨텍스트 같은 보안 관련 메타데이터만 전달됩니다. 서버 구현도 오픈소스로 공개할 예정입니다.

## Install

OpenClaw 에이전트가 자동으로 설치하도록 하려면 아래 프롬프트를 보내면 됩니다.

```text
Please install the OpenClaw plugin "@bitslabguard/claw-guard" for me.
Use the standard OpenClaw plugin install flow, enable the plugin after installation if needed, and then verify the install result by checking the plugin info for "claw-guard".
```

## Install From npm

npm 패키지로 직접 설치:

```bash
openclaw plugins install @bitslabguard/claw-guard
```

특정 버전 설치:

```bash
openclaw plugins install @bitslabguard/claw-guard@0.0.3
```

## Install From GitHub Release

일반 사용자에게는 GitHub Releases의 최신 zip을 직접 설치하는 방법이 가장 간단합니다.
OpenClaw는 `.zip` 플러그인 아카이브를 바로 설치할 수 있습니다.

```bash
openclaw plugins install /path/to/claw-guard-v0.0.3.zip
```

설치 확인:

```bash
openclaw plugins info claw-guard
```

필요하면 설치 후 OpenClaw를 한 번 재시작하세요.

## What It Does

- OpenClaw hooks 기반 위험 도구 호출 검사
- 명령, 경로, URL에 대한 로컬 allow/deny 규칙
- 채널로 다시 보내는 현지화된 경고/차단 알림
- 상태, 스캔, pause, resume, 설정을 위한 내장 dashboard
- 스냅샷 복구 기반 긴급 pause / resume
- 구조화된 감사 로그
- 선택적 `Claw_Guard_Server` 연동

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

## Dashboard

Claw Guard에는 Preact 기반 dashboard가 내장되어 있습니다.

- 런타임 상태
- 최근 hook 신호
- 감사 요약
- 보안 스캔
- pause / resume 동작
- `autoUpgrade`, 언어, intercept, intel, pause 기본값 설정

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

### 부트스트랩 설치 스크립트

```bash
npm run bootstrap:install -- --source local --path .
```

- `--skip-doctor`
- `--no-restart`
- `--dry-run`

## 개발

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

## 문서

- [docs/README.md](./docs/README.md)
- [docs/architecture.md](./docs/architecture.md)
- [docs/release.md](./docs/release.md)
- [docs/server-api.md](./docs/server-api.md)
