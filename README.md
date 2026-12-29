# 小说记忆树工坊（Novel Memory Tree）— Cherry Studio MiniApp 插件

运行在 **Cherry Studio（电脑端 & 安卓 / iOS 手机端）** 内部的原生小程序插件（`.miniapp`），专为**按次计费 API 长篇小说创作**设计。

## 一键安装（Cherry Studio 电脑端 & 手机端通用）

打开 **Cherry Studio → 小程序（Mini Apps）→ 从 URL 安装**，粘贴下方链接即可安装并支持后续自动更新：

```text
https://imk52854-dot.github.io/novel-memory-tree/manifest.json
```

也可以直接访问发布页查看或下载 `.miniapp` 本地包：
https://imk52854-dot.github.io/novel-memory-tree/

## 核心特点

1. **按次省钱 · 全手动触发**：平时发送写作只消耗 **1 次**请求，绝不偷偷后台思考；只有主动点击 **「🧠 深度反思 (1次)」**、**「🌳 AI 扩展 (1次)」** 或 **「📖 AI 扩写世界书 (1次)」** 时，才用单次详尽流式输出完成整套分析。
2. **举一反三（会算 `2+2`）+ 全文自动排查**：只需框选或手机单手点选 1 处毛病，AI 一次输出底层病根抽象、全文同类毛病清单与跨场景迁移新枝芽。
3. **主干正史完全归作者修剪（防污染）**：AI 产出的剧情记忆、枝芽、世界书全部先落入 **「✅ 待确认」**，只有作者点击「确定」才写入（自动存快照可回滚）；被剪掉的方向进入 **「✂️ 剪枝黑名单」**，防止 AI 再次重提。
4. **酒馆式世界书 + 高权重外部参考库**：支持关键词触发 / 常驻世界书，以及粘贴其他 AI 聊天记录、优秀样章与核心指令作为高权重参考。
5. **Cherry Studio 纯白清爽风格 & 手机触屏适配**：支持浅/深色切换，宽屏双栏，手机端自动切换底部 5 栏导航 + 单手「点句批注」模式。

## 请求权限说明

- `ai.chat`：安全调用你在 Cherry Studio 中已配置的默认模型（插件不接触你的 API Key）
- `file.load` / `file.save` / `storage.get` / `storage.set`：在客户端本地沙箱保存你的多本书籍、记忆树、世界书与快照
- `file.export`（可选）：导出整本书记忆树为 JSON 备份

## 反馈与问题

请在 [Issues](https://github.com/imk52854-dot/novel-memory-tree/issues) 提交建议或问题。
