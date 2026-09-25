# Changelog

All notable changes to this project are documented here. Dates follow `YYYY-MM-DD` (Asia/Shanghai).

## [0.1.0] - 2026-10-16

### Added
- 建立 `config/`、`src/core/`、`src/cli/`、`tests/`、`docs/` 分层目录结构。
- 新增 `config/defaults.json` 与配置加载校验模块 `src/core/config.mjs`。
- 新增内容清单与 SHA-256 完整性校验模块 `src/core/archive.mjs`。
- 新增 CLI 入口 `src/cli/index.mjs`，支持 `help`、`inventory`、`verify`、`root` 与 `--config`。
- 新增 `tests/archive.test.mjs`、`tests/cli.test.mjs` 单元测试。
- 新增 `.gitignore` 基础忽略规则与 `README.md` 使用入口。

### Changed
- 将根目录原始 Markdown 文件 `2026科普围观：020系统彩票app-36氪港股.md` 原样迁移至 `docs/content/`，内容字节保持不变，清理根目录命名混乱。
