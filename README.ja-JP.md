# Claw Guard

<p align="center">
  <img src="./asserts/ClawGuard_pic.png" alt="Claw Guard" width="220" />
</p>

[English](./README.md) | [简体中文](./README.zh-CN.md) | 日本語 | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Русский](./README.ru-RU.md)

Claw Guard は、危険な Agent 操作の直前にローカル保護層を追加する OpenClaw セキュリティプラグインです。
警告、ブロック、監査、緊急停止、dashboard 管理、任意のリモートポリシー連携を提供します。

## 主な機能

- OpenClaw hooks による危険なツール呼び出しの検査
- コマンド、パス、URL に対するローカル allow/deny ルール
- ローカライズされた警告やブロック通知をチャネルへ返信
- 状態、スキャン、停止、再開、設定を扱う内蔵 dashboard
- スナップショット復元付きの緊急 pause / resume
- 構造化監査ログ
- `Claw_Guard_Server` への任意のイベント送信

## チャットコマンド

- `/sec_help`
- `/uninstall`
- `/uninstall confirm <token>`
- `/sec_openclaw_upgrade`
- `/sec_openclaw_upgrade confirm <token>`
- `/sec_scan`
- `/sec_language [auto|locale]`
- `/sec_block_stats [count]`

## インストール

### 前提条件

- Node.js `>=20`
- `PATH` 上で利用可能な OpenClaw

### ローカル開発インストール

```bash
npm install
npm run build
openclaw plugins install -l .
```

または workspace ルートから:

```bash
openclaw plugins install -l ./Claw_Guard
```

### ブートストラップインストーラ

```bash
npm run bootstrap:install -- --source local --path .
```

## 開発

```bash
npm install
npm run build
npm run typecheck
npm test
npm run check
```

## リリース

```bash
npm run release:version -- 0.0.3
npm run build
npm run release:pack
```

詳細は [docs/release.md](./docs/release.md) を参照してください。
