## MODIFIED — S13 分层验收的开启与自检测试（layered-status-enable） > 自动化与证据要求

- 全部用例自动执行，不带 `[manual]` 标记。
- **平台**：UT-S13-354 依赖目录权限使写入失败；以 root 身份运行或文件系统不支持该权限语义时写平台跳过（`reason_code: "platform-unavailable"` 加非空 `detail`）。其余用例不限平台。
- **验收环境**：不新增环境要求；只需要 node、git 与本仓已构建的 CLI。
- **不模拟被测对象**：ST-S13-65～74 执行真实的 `openlogos verify`、`openlogos sync` 与 `openlogos layered`；ST-S13-73 中的旧版 guard 替身只用来复现升级前的项目状态，sync 之后被调用的是随包部署的真实 guard；测试入口是用例自建的小程序，只用来决定上报哪些用例的结果，不是被测对象。历史记录在场景测试中由 verify 写出，不手工伪造；只有单元测试使用历史夹具。
- **判定依据**：结论读 `--format json` 的字段，不从文本输出推断（UT-S13-366 专门核对文本措辞）；「没有写文件」读文件的 SHA-256 与修改时间。
- 命令不经 guard：除 ST-S13-73 直接调用项目内的 guard 入口外，用例直接执行 CLI，受限命令的判定由 S09 的用例覆盖。
- 一次性目录在用例结束时删除；用例不读写本仓的配置文件、验收历史、结果文件与活跃提案。
- 每条用例经 OpenLogos reporter 写入 `logos/resources/verify/test-results.jsonl`。
- EX 编号说明（default-deploy-env-and-spec-debt，功能规格 §2.125.5）：本节（含章节导语）引用的 EX-9.x 均指 `core-S09-change-management.md`「S09 分层验收开关命令受限（layered-status-enable）」；S09 的 EX 编号在两份场景文档中曾各取一组，引用时以此为准。（ST-S13-73 的 EX-9.45 为「全局 CLI 已升级，项目内的 guard 还是旧版本」）
