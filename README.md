# Photoshop MCP

Windows · v3.0.0 · 28 个工具 · MCP 标准输入输出（stdio）

从可编辑钢笔路径到压感笔触，可以在 Photoshop 中分层设计，也可以直接在本地生成 PSD 和 PNG。

[下载 Windows 安装包](https://github.com/Mayfly1111/photoshop-mcp/releases/tag/v3.0.0) · [安装指南](docs/安装指南.md) · [使用指南](docs/使用指南.md) · [中文 PDF 手册](安装与使用手册.pdf) · [工具参数](docs/tools.json)

![《归帆》分层绘画示例](examples/归帆-预览.png)

## 可以做什么

- 用 `photoshop_pen` 保留锚点与控制手柄，用 `photoshop_brush` 在独立像素层绘制笔触。
- 用 `photoshop_canvas` 新建画布。处理已有设计时，先用 `photoshop_copy` 制作副本。
- 用 `photoshop_preview` 检查画面，再用 `photoshop_export` 输出 PSD、PNG 或 JPG。

## 首次安装

1. 在 [Releases](https://github.com/Mayfly1111/photoshop-mcp/releases/tag/v3.0.0) 下载 `Photoshop-MCP-3.0.0-Windows.zip`，完整解压到固定且可写的目录。也可以直接使用完整的仓库副本。
2. 准备 Windows PowerShell 5.1 和 Node.js，确保 `node --version` 能显示版本。本版在 Node.js 24 上测试，无需运行 `npm install`。
3. 双击 `Test-Offline.cmd`。看到 `PASS` 后双击 `Make-Config.cmd`，生成适合这台电脑的配置。
4. 在 Codex 中，将 `config/codex.local.toml` 里的服务段合并到 `%USERPROFILE%\.codex\config.toml`，然后重载客户端。已有同名服务时只更新该段。使用其他支持 `mcpServers` 的客户端时，请参照 `config/mcp.local.json`。
5. 启动支持 Windows COM 的 Photoshop，等待主界面就绪。无需手动加载 JSX。
6. 运行 `Test-Connection.cmd`。收到 Photoshop 版本号就表示已连接。文档数可以为 0。

桌面操作需要已安装并授权的 Photoshop。更换目录后请重新生成配置。[安装指南](docs/安装指南.md) 还介绍了故障排查与卸载步骤。

## 在客户端试用

**检查连接**

> 调用 photoshop_status 检查连接。如果有活动文档，用 photoshop_document 读取尺寸和图层数量，不修改画面。

**制作新作品**

> 新建一张 1080 × 1440 像素的海报。用独立图层绘制底色、标题和装饰线，保留可编辑文字，先给我预览。

## 运行示例

双击 `Demo-Sail.cmd`，可离线生成《归帆》的分层 PSD 和 PNG 预览。也可以查看 [10 种画笔的试笔图](examples/画笔预设一览.png)。

示例输出位于 `server/renders/`。本机配置、个人素材、预览和通信文件已列入忽略规则。完整工具说明和调用参数见 [使用指南](docs/使用指南.md) 及 [tools.json](docs/tools.json)。
