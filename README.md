# MountTop · 高峰

MountTop 是一个 Electron 桌面应用。你在像素办公室里组建 AI 团队，将目标交给技术负责人，并查看员工真的改了什么、跑了哪些测试、交付了什么。

目前的真实执行功能面向小型 Node.js 项目。技术负责人读取项目、分派任务；员工在私有副本中修改文件；QA 在独立副本中复测，Owner 汇报结果。它不会自动写回原项目。

## 启动

推荐使用 Node.js 25 和 pnpm 11。先安装依赖，再启动开发窗口：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

无需模型即可打开空办公室。招聘和文字沟通是可选功能：复制 `.env.example` 为 `.env`，填入你有权限使用的网关、密钥及默认模型。`VECTORROUTER_OWNER_MODEL` 和 `VECTORROUTER_WORKER_MODEL` 可分别覆盖两个岗位的模型。当前文字客户端用 `gpt-` 前缀匹配 Chat Completions，其余模型使用 Messages 协议；填写前请确认网关的协议。应用不会在启动时调用网关，文字沟通不会发送本机项目的绝对目录。

## 本地执行

当前支持 macOS（需 `sandbox-exec`，以及 Homebrew 安装的 Node）。准备一个支持原生工具调用、监听于 `127.0.0.1` 的本机模型服务，把 `.env` 中的 `MOUNTTOP_LOCAL_PORT` 和 `MOUNTTOP_LOCAL_MODEL` 设为该服务的端口和模型名。模型文件由使用者自行准备。

招募技术负责人、开发和 QA 后，绑定一个独立的小型 Node.js 项目，在「交代任务」中选择「本地执行」。授权后，模型只收到经过筛选的项目内容；工具调用受文件范围及终端白名单限制。可以在办公室里看状态，在任务面板里看差异和测试。

只想先验证整条链路，可用已有的 Qwen3 GGUF 和 Homebrew `llama-server` 运行隔离样例。脚本自行建立虚构员工、临时存档和测试项目，无需配置在线网关：

```sh
pnpm build
MT_GGUF=/path/to/local-model.gguf pnpm qa:execution
```

普通验证：`pnpm typecheck`、`pnpm test`、`pnpm build`。`pnpm qa:workspace` 使用固定回复验证界面；上面的 `qa:execution` 使用真实本机模型。两者生成的本地截图和日志均由 Git 忽略。

## 目录

| 目录 | 内容 |
| --- | --- |
| `electron/` | 主进程、IPC、模型配置及授权 |
| `server/runtime/` | Agent 循环、工具权限、任务编排、检查点和成果记录 |
| `web/` | React 界面和 Canvas 像素办公室 |
| `art/r1/` | 可离线重建的像素图集源文件 |
| `scripts/` | 构建、单测和隔离验收 |

可用 `uv run --with-requirements art/r1/requirements.txt python art/r1/build.py` 重建像素图集。执行功能没有通用 shell、自动发布、自动合并原目录或团队任务断点自动续跑。生产用途前需自行审查拟授权的项目和模型。

## 许可证

项目源码和随仓库分发的原创像素美术（含美术源文件、精灵及图集）均采用 [MIT 许可证](LICENSE)。第三方依赖和自行下载的模型适用各自的许可证。
