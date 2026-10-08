# awaq 内容基线项目

本项目用于归档并校验原始 Markdown 内容资产，同时提供分层目录结构与可运行的基线校验 CLI。

## 目录结构

```
.
├── config/
│   └── defaults.json                     # 默认配置（内容目录、归档文件名、大小上限）
├── docs/
│   └── content/
│       └── 2026科普围观：020系统彩票app-36氪港股.md  # 原始 Markdown 内容（保持字节不变）
├── src/
│   ├── core/
│   │   ├── config.mjs                    # 配置加载与校验
│   │   └── archive.mjs                   # 内容清单、SHA-256 与归档完整性校验
│   └── cli/
│       └── index.mjs                     # 命令行入口
└── tests/
    ├── archive.test.mjs                  # 核心逻辑与边界校验测试
    └── cli.test.mjs                      # CLI 参数与输出测试
```

> 归档文档属于原始资料留存，仅做内容校验与清单展示；其中提及的外部站点链接不代表项目 endorse 或推荐使用。

## 快速开始

无需安装第三方依赖，直接使用 Node.js 22+ 运行：

```bash
# 显示帮助
node src/cli/index.mjs help

# 列出 docs/content/ 下的 Markdown 文档（文件名、字节数、SHA-256）
node src/cli/index.mjs inventory

# 校验归档基线文档存在、非空且未超过大小上限
node src/cli/index.mjs verify

# 打印解析后的项目根目录
node src/cli/index.mjs root

# 使用自定义配置文件
node src/cli/index.mjs verify --config config/defaults.json
```

失败时命令向 stderr 输出 `Error: ...` 并以退出码 `1` 结束。

## 运行测试

```bash
node --test tests/*.test.mjs
```

