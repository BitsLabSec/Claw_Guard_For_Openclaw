# Claw Guard 开发与接手文档

本文档用于让任何新同事在最短时间内接手 Claw Guard（OpenClaw 安全插件）开发。

## 1. 项目目标与当前状态

- 目标：在 OpenClaw 内提供一层可扩展的 Agent 安全拦截与审计能力。
- 当前优先：先打通骨架与 Hook 触发链路，再逐步完善规则策略与检测能力。
- 现状结论：
  - 已接入并可运作的 Hook：`before_tool_call`、`message_received`
  - 已有可视化：Hook 触发内存事件流 + 日志输出 + Dashboard 查看
  - 规则引擎可用，但策略深度仍是 MVP（后续按 TODO 完善）

## 2. 高层架构

### 2.1 模块分层

- 插件入口编排：`src/index.ts`
- Hook 接入与拦截：`src/features/hooks/index.ts`
- 工具元数据映射：`src/hooks/tool-metadata.ts`
- 策略判定引擎：`src/guard/engine.ts`
- 配置解析：`src/config/resolve.ts`、`src/config/types.ts`
- 审计落盘：`src/audit/file-writer.ts`
- OpenClaw 运行时适配：
  - 模型调用：`src/runtime/model-adapter.ts`
  - 配置/日志读写：`src/runtime/openclaw-files.ts`
- 紧急暂停控制器：`src/pause/controller.ts`
- 公网暴露扫描骨架：`src/exposure/basic-scanner.ts`
- 命令面：`src/features/commands/*.ts` + `src/index.ts` 中命令注册

### 2.2 启动流程

1. OpenClaw 加载插件入口 `index.ts`
2. `register(api)` 执行：
   - 解析插件配置
   - 初始化模型适配器、文件访问适配器、暴露扫描器
   - 注册命令（`/sec_help`、`/uninstall`、`/sec_scan` 等）
   - 安装 Hook（`installHooks`）
   - 写入插件加载审计事件

## 3. Hook 体系说明（最关键）

### 3.1 Hook 列表与作用

1. `before_tool_call`
   - 作用：在工具调用前统一拦截命令/文件/URL 行为
   - 当前识别类型：
     - 命令类：`exec`（兼容别名 `bash/shell/command`）
     - 文件类：`read/write/edit`（兼容 legacy `read_file/write_file/delete_file`）
     - URL 类：`web_fetch/browser`（兼容 legacy `browse/http`）
   - 主要代码：
     - 事件映射：`readToolEventWithMetadata(...)` in `src/hooks/tool-metadata.ts`
     - 规则判定：`evaluateEvent(...)` in `src/guard/engine.ts`

2. `message_received`
   - 作用：在收到用户消息时进行前置文本拦截
   - 当前行为：对安装类指令进行阻断（如 `openclaw plugins install ...`）
   - 紧急暂停态行为：默认阻断全部消息，仅放行仍保留的控制命令（`/sec_openclaw_upgrade`、`/sec_help`、`/sec_language`）
   - 主要代码：
     - 消息提取：`readMessageBody(...)` in `src/hooks/shared.ts`
     - 安装识别：`buildSecurityEventFromMessageReceived(...)` in `src/hooks/security-event.ts`

3. 紧急暂停拦截（`pause.active=true` 或运行时 `paused=true`）
   - `before_tool_call`：统一阻断所有工具调用
   - `message_received`：统一阻断普通消息，仅保留恢复/状态控制命令
   - 目标：在网关重启前立即止血

### 3.2 Hook 触发可视化

- 机制：
  - `installHooks` 支持 `onSignal(signal)` 回调
  - 每次 Hook 触发都产生 `seen/blocked/warned` 信号
  - 入口层将信号写入内存 ring buffer（最多 200 条）并输出日志
- 代码位置：
  - 信号类型：`HookSignal` in `src/features/hooks/index.ts`
  - 回调接线：`installHooks(api, cfg, { onSignal(...) { ... } })` in `src/index.ts`
  - Dashboard 最近事件：hooks recent in dashboard status

### 3.3 对典型场景的覆盖结论

1. 用户发消息（例如“下载skill.md”）
   - 可触发 `message_received`
   - 当前默认只强拦安装类语义，社工/下载语义还需增强

2. Agent 执行沙箱命令（例如 `git clone`）
   - 若命令通过工具层发起，可触发 `before_tool_call`
   - 是否阻断取决于策略配置（deny/allow + enforce/audit）

3. 用户通过 `openclaw plugins install` 安装插件
   - 可触发并命中安装拦截逻辑，默认会阻断

4. Agent 访问浏览器 URL
   - 命中当前 URL 工具名映射时可触发并进入 URL 策略
   - 若未来工具名变化，需要扩展映射层

## 4. 规则与模式

- 模式：`enforce` / `audit`
  - `enforce`：命中 red 直接抛错阻断
  - `audit`：不阻断，只告警
- 规则模型：
  - `rules.allow.commands/paths/urls`
  - `rules.deny.commands/paths/urls`
- 策略判定逻辑入口：`evaluateEvent(cfg, event)` in `src/guard/engine.ts`

## 5. 命令面（运行期运维与验证）

- `/sec_help`：查看总览与可用命令
- 所有 command 返回给用户的消息首行统一为 `Claw Guard`
- `/uninstall`：危险命令，首次调用返回确认码；二次确认后后台执行官方 OpenClaw 卸载，并默认尝试删除 CLI
- `/sec_scan`：合并执行配置安全扫描与公网暴露扫描
- `/sec_language auto`：清空固定告警语言，恢复为运行时自动语言回退
  - 语言覆盖值持久化到 `state/claw-guard/notification-locale.json`
  - 不再写回 `openclaw.json`，避免触发 gateway restart
- `/sec_openclaw_upgrade` 的用户提示文案跟随当前保存语言国际化
- 其他插件可变设置也持久化到 `state/claw-guard/mutable-config.json`
  - 包括 `enabled`、`mode`、`autoUpgrade`、`pause` 设置、`intercept`、`intel`
- Dashboard：保留配置读写与最近 Hook 事件查看能力
- Dashboard `pause` action：紧急暂停（关闭 channels + cron，写入快照，并触发硬中断）
- Dashboard `resume` action：按快照恢复暂停前状态并触发重启
- Dashboard status：查看暂停状态、快照状态、最近动作

命令注册位置：`src/index.ts`。

### 5.1 紧急暂停/恢复机制（硬中断优先）

- 持久化状态：插件配置 `pause.active`
- 子进程止血策略（默认开启）：
  - `pause.killChildren=true`
  - `pause.killScope=managed|descendants`（默认 `managed`）
  - `pause.killGraceMs=3000`（先 `SIGTERM`，宽限后 `SIGKILL`）
- 内存态：运行时 `paused`（命令触发后立即生效）
- 快照文件：`state/claw-guard/pause-snapshot.json`
  - 保存 `cron.enabled` 原值
  - 保存每个 `channels.<key>.enabled` 的原值与是否原本存在
- Dashboard `pause` action：
  - 写快照 + 写配置（`pause.active=true`、`channels.*.enabled=false`、`cron.enabled=false`）
  - 先按 `pause.kill*` 策略终止当前网关子进程，再发重启/停机信号
  - 触发中断：优先 `SIGUSR1`；若 `commands.restart=false` 则降级 `SIGTERM`
- Dashboard `resume` action：
  - 快照缺失/损坏直接失败（不猜测恢复值）
  - 按快照恢复开关，清理快照，触发 `SIGUSR1`

### 5.2 卸载命令二次确认

说明：`/uninstall` 需要二次确认。首次调用会返回一个 60 秒有效的确认码，只有执行 `/uninstall confirm <token>` 才会真正启动卸载。卸载任务会交给独立后台进程执行，再返回日志路径，避免命令所在的网关进程在卸载过程中被提前停掉。实现使用跨平台 Node runner，支持 Windows / macOS / Linux。默认流程是官方 `openclaw uninstall --all --yes --non-interactive`，成功后继续尝试通过包管理器删除 CLI。

## 6. TODO 清单（面向后续实现同事）

以下 TODO 已在代码中标注，接手同事可按标注直接实现：

1. Hook 适配层稳定化
   - 已完成：改为基于 OpenClaw 官方工具名与别名元数据映射（含 legacy 兼容）
   - 后续 TODO：若 OpenClaw 暴露运行时工具元数据，切换为运行时拉取，减少静态映射维护
   - 位置：`src/hooks/tool-metadata.ts`

2. 安装策略升级
   - TODO：从硬编码正则升级为可配置策略 DSL（前缀/正则/上下文）
   - 位置：`src/hooks/security-event.ts`，安装模式识别逻辑处

3. 消息语义增强
   - TODO：增强“下载/社工”类语义检测，覆盖“下载 skill.md”等弱提示文案
   - 位置：`src/hooks/message-received.ts`，`message_received` 处理处

## 7. 与 OpenClaw 集成使用

以下假设用户已经安装好 OpenClaw。

### 7.1 以源码形式安装本插件（推荐开发调试）

1. 获取本仓库并安装依赖

```bash
cd /path/to/Claw_Guard
npm install
npm run build
```

2. 将插件路径加入 OpenClaw 配置（`plugins.load.paths`）

示例（将路径替换为你的本地绝对路径）：

```json
{
  "allow": [
      "...",
      "claw-guard"
    ],
  "plugins": {
    "load": {
      "paths": [
        "/absolute/path/to/Claw_Guard"
      ]
    },
    "entries": {
      "claw-guard": {
        "enabled": true,
        "config": {
          "enabled": true,
          "mode": "enforce",
          "intercept": {
            "installOperations": true
          }
        }
      }
    }
  }
}
```

3. 重启 OpenClaw Gateway，使插件生效

4. Windows 路径示例（源码目录方式，推荐）

```json
{
  "plugins": {
    "load": {
      "paths": [
        "D:/_Work/Safe/Claw_Guard"
      ]
    }
  }
}
```

### 7.2 未安装状态下的自动化安装（Bootstrap，首版本地路径）

当 Claw Guard 尚未安装时，不能依赖插件内部命令，需使用插件外安装器：

```bash
node ./scripts/bootstrap-install-openclaw-plugin.mjs --source local --path /absolute/path/to/Claw_Guard
```

或使用 npm script 别名：

```bash
npm run bootstrap:install -- --source local --path /absolute/path/to/Claw_Guard
```

若只有仓库地址，可让 OpenClaw 或运维脚本直接执行：

```bash
tmp_dir="$(mktemp -d)"
git clone --depth 1 https://github.com/BitsLabSec/Claw_Guard.git "$tmp_dir/Claw_Guard"
node "$tmp_dir/Claw_Guard/scripts/bootstrap-install-openclaw-plugin.mjs" --source local --path "$tmp_dir/Claw_Guard"
```

说明：

- 首版安装链路统一走本地路径：`openclaw plugins install <local-path>`
- 安装后默认执行 `openclaw doctor` 与 `openclaw gateway restart`
- npm 参数接口已预留但未启用：`--source npm --spec <pkg>`
- 给最终用户的 AI 安装提示模板：`OPENCLAW_AUTO_INSTALL_PROMPT.md`

### 7.3 通过 OpenClaw CLI 安装发布包（非源码开发路径）

```bash
openclaw plugins install <npm-package-name>
```

构建后的 `dist/` 目录本身就是一个可加载的 OpenClaw 插件根目录，至少包含：

- `package.json`
- `openclaw.plugin.json`
- `index.js`

因此本地调试时，你可以直接把 `dist/` 当成插件目录使用。

如果是本地 release zip，压缩包根目录也必须保持同样的插件结构。对应的
`package.json` 中 `openclaw.extensions` 需要指向 `./index.js`，这样
`openclaw plugins install <archive-path>` 才能通过 OpenClaw 的安装校验。

说明：本仓库当前主要以源码开发调试为主，建议优先 `plugins.load.paths` 方式。

### 7.4 常见配置错误与修复

错误示例：

- `plugin manifest not found: D:\_Work\Safe\Claw_Guard\dist\openclaw.plugin.json`
- `plugins.allow: plugin not found: claw-guard`

原因：

- OpenClaw 正在从 `dist` 目录发现插件，但该目录没有 `openclaw.plugin.json`。
- 插件未被成功发现时，`plugins.allow` 里写 `claw-guard` 会被判定为不存在。

修复步骤：

1. 优先改为从源码根目录加载（`D:\_Work\Safe\Claw_Guard`），不要指向 `dist`。
2. 在本仓库执行：

```bash
npm run build
```

说明：构建脚本会自动把 `openclaw.plugin.json` 同步到 `dist/`，兼容误配到 `dist` 的场景。

3. 确认插件可发现：

```bash
openclaw plugins list
```

4. 再执行修复命令并重启网关：

```bash
openclaw doctor --fix
```

默认日志路径说明：

- Windows：`%USERPROFILE%\.openclaw\state\claw-guard\audit.jsonl`
- macOS/Linux：`~/.openclaw/state/claw-guard/audit.jsonl`

## 8. 功能验证与联调手册

### 8.1 先验证插件已加载

```bash
openclaw plugins list
```

在会话里执行：

```text
/sec_help
```

若返回 Claw Guard 帮助文本，说明命令面加载成功。

### 8.2 验证 Hook 是否触发

1. 发送普通消息后打开 dashboard。

预期在 hooks recent 中看到 `message_received` 的 `seen` 事件。

2. 触发工具调用（命令/文件/URL 任一）后刷新 dashboard。

预期在 hooks recent 中看到 `before_tool_call` 事件。

3. 触发安装指令（例如 `openclaw plugins install ...`）
   - 预期出现 `blocked` 事件，并有阻断报错。

### 8.3 验证可视化输出

- 日志可视化：网关日志会打印 `claw-guard hook ...`
- Dashboard 可视化：hooks recent 展示最近事件流
- 日志与运行态诊断保留在 dashboard 中查看

## 9. 本地开发与质量门禁

```bash
npm run test
npm run build
npm run typecheck
```

测试覆盖入口：

- `src/features/hooks/index.test.ts`
- `src/guard/engine.test.ts`
- `src/runtime/model-adapter.test.ts`
- `src/runtime/openclaw-files.test.ts`
- `src/exposure/basic-scanner.test.ts`
- `src/config/resolve.test.ts`
- `src/pause/controller.test.ts`
- `src/index.test.ts`

## 10. 接手建议（执行顺序）

1. 先跑通 `npm run test/build/typecheck`
2. 在 OpenClaw 中完成 Hook 实机触发验证
3. 优先做 Hook 适配层稳定化（工具名映射）
4. 再做消息语义增强与策略 DSL
5. 最后补齐更强检测模块与威胁情报联动

---

如需快速定位主入口，从 `src/index.ts` 开始读，再看 `src/features/hooks/index.ts` 与 `src/guard/engine.ts`。
