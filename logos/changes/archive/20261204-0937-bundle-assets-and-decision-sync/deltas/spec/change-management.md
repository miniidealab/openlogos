## ADDED — 合并后的规格提交：按规格提交清单入库（bundle-assets-and-decision-sync）

> 来源：Team 需求池 openlogos #32；功能规格 §2.127.2。本节细化「变更工作流」第 6 步「合并完成后，AI 自动 commit 规格文档变更」与「已合并后发现 delta 有误」中「merge 完成后照常由 AI 自动 commit 规格文档」的做法；提交时机与 commit message 格式不变。

- **为什么要按清单入库**：项目可能以 `.gitignore` 排除 `logos/resources/` 等规格目录。此时合并新写出的文件不会被 `git add -u` 或 `git add .` 带上，提交后远端看不到新的决策记录与场景文档。
- **清单从哪里来**：`openlogos merge` 成功后给出本次的规格提交清单（JSON `commit_paths`）与一条 `git add -f -- <清单>` 提示（`spec/cli-json-output.md`「openlogos merge 规格提交清单」）。清单包括：
  - 合并写出的目标；
  - 撤回时写回原状的目标；
  - 采用或写回的漂移目标；
  - 实际变化的 `logos/logos-project.yaml`（资源索引或决策计数器）；
  - 已落盘的原型产物。
- **怎么提交**：
  1. AI 只按该清单执行 `git add -f -- <清单>`；
  2. 确需一并提交的其他已跟踪文件（如提案目录内的记录），逐一以 `git add -u -- <path>` 指定；
  3. 提交规格文档。

  不执行无路径参数的 `git add -u` / `git add .`：它们会把工作区里与本次合并无关的修改或删除一起带进规格提交。不改 `.gitignore`，也不把清单之外被忽略的文件强制入库。
- **中断后重试**：合并已落盘、尚未暂存时中断，重新执行 `openlogos merge <slug>` 会返回 `already-merged`，并取回同一份清单；按清单暂存即可。清单中有文件在合并后被编辑过时，CLI 逐项提示「请核对合并版本」，AI 应先核对再提交。
- **生成的指令文件**：`openlogos init` / `sync` 生成的 AGENTS.md / CLAUDE.md 变更流程第 5 步，与本节同口径写明「merge 完成后按 `openlogos merge` 给出的规格提交清单强制入库并提交规格文档」（中英文各一套措辞）。
