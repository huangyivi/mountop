# Mountop · 高峰

Mountop 是一个 Electron 桌面应用。你在像素办公室里组建 AI 团队，将目标交给技术负责人，并查看员工真的改了什么、跑了哪些测试、交付了什么。

目前的真实执行功能面向小型 Node.js 项目。技术负责人读取项目、分派任务；员工在私有副本中修改文件；QA 在独立副本中复测，Owner 汇报结果。它不会自动写回原项目。

## 启动

推荐使用 Node.js 25 和 pnpm 11。先安装依赖，再启动开发窗口：

```sh
pnpm install --frozen-lockfile
pnpm dev
```

无需模型即可打开空办公室。使用招聘、沟通或工程任务时，在 **设置 → 本地 Agent** 选择系统已安装的 CLI。设置页检查可执行文件和版本；不在常用路径时可手动选择文件。请先在对应 CLI 完成登录及供应商配置。mountop 不需要 `.env`，也不接收或保存 API Key。

Agent 目录与 ACPX 0.20.0（AgentDock 当前使用版本）一致，共 27 款。Codex CLI、Claude Code、OpenCode 保留原生适配；其余走 ACP：Pi、OpenClaw、Gemini CLI、Cursor Agent、GitHub Copilot、Google Antigravity、Devin、Factory Droid、Fast Agent、fx、Grok Build、iFlow、Junie、Kilo Code、Kimi Code、Kiro、MiniMax Code、Mux、Octomind、Poolside、Qoder、Qwen Code、Trae、ZeroClaw。需要 CLI 自身支持 ACP；Pi 使用已安装的 `pi-acp`，Fast Agent 使用已安装的 `fast-agent-mcp`。mountop 不自动安装或运行临时下载的 Agent。

Owner 和其他员工（含 QA）可分别选择 CLI 和模型 ID；留空时沿用各自 CLI 的配置。若 Codex 的供应商已支持 Vectorouter 模型，可一键填入 Astra `gpt-6.3-astra` / Sol `gpt-6.2-sol`。OpenCode 的显式模型填写 `provider/model`。招聘按目标岗位选 Agent。文字沟通不发送项目的绝对路径，回复在 CLI 请求结束时显示。

## 项目执行

绑定项目目录后，只有「完全访问」一种工作流程。Owner 使用自己的本地 Agent 制定任务，按顺序派给实际员工；员工使用各自角色配置的 CLI 在原目录工作，Owner 最后汇总。没有其他员工时，由 Owner 执行。只想查看项目时，在目标中明确说明不修改文件。

首次同意后授权按项目保存在本机，重启也保留；目录改动或点击任务面板里的「撤回授权」后，下次提交再询问。员工可能修改原文件或访问目录外内容，终止任务不回滚已完成操作。CLI 将任务、用到的代码和工具输出交给它配置的供应商，可能产生费用。

输入框支持粘贴图片、拖放和多选上传。单文件上限 20 MB，单次最多 8 个、总计 50 MB。附件临时交给 CLI，不自动写入项目；能否识别图片、视频或二进制文件取决于所选 CLI 和模型。Markdown 可渲染表格、代码块、图片和常见视频链接。

如要在线验证整条链路，先确保本机 Codex 已能正常运行，再执行以下命令。该脚本使用虚构员工与临时样例，但会实际请求你配置的模型：

```sh
pnpm build
pnpm qa:execution --live
```

离线验证：`pnpm typecheck`、`pnpm test`、`pnpm build`。`pnpm qa:workspace` 使用固定的 CLI JSONL 事件验证设置、界面和角色路由。`pnpm test` 包含真实 ACPX 与本地 ACP 测试进程的协议联调；运行 `MOUNTTOP_TEST_CODEX_BIN="$(command -v codex)" pnpm test` 可另外验证原生 Codex CLI。上述测试无需在线账户。验收生成的截图与日志均由 Git 忽略。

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
