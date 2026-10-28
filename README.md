# awaq 内容基线项目

本项目用于归档并校验原始 Markdown 内容资产，同时提供分层目录结构与可运行的基线校验 CLI。自 0.2.0 起，内容处理被拆分为独立的 `loader`、`parser`、`normalizer`、`renderer` 模块，并通过 `src/public-api/` 暴露稳定公共接口与默认配置，不再直接耦合单一 Markdown 文件。

## 目录结构

```
.
├── config/
│   └── defaults.json                     # 默认配置（内容目录、归档文件名、大小上限、流水线参数）
├── docs/
│   └── content/
│       └── 2026科普围观：020系统彩票app-36氪港股.md  # 原始 Markdown 内容（保持字节不变）
├── src/
│   ├── core/
│   │   ├── config.mjs                    # 配置加载、校验与默认值快照
│   │   ├── errors.mjs                    # 统一错误码与 ContentError
│   │   ├── archive.mjs                   # 兼容入口：内容清单、SHA-256 与归档完整性校验
│   │   ├── loader/index.mjs              # 内容读取、路径边界、UTF-8 与大小校验
│   │   ├── parser/index.mjs              # frontmatter、标题、链接与元数据解析
│   │   ├── normalizer/index.mjs          # 正文规范化（HTML、全角、空行、长度上限）
│   │   └── renderer/index.mjs            # text / json / markdown 输出生成
│   ├── public-api/
│   │   └── index.mjs                     # 稳定公共接口、createContentPipeline / processContent
│   └── cli/
│       └── index.mjs                     # 命令行入口
└── tests/
    ├── archive.test.mjs                  # 核心兼容逻辑与边界校验测试
    ├── pipeline.test.mjs                 # 四阶段模块与公共接口测试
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

# 打印合并后的有效默认配置（JSON）
node src/cli/index.mjs defaults

# 使用自定义配置文件
node src/cli/index.mjs verify --config config/defaults.json
```

失败时命令向 stderr 输出 `Error: ...` 并以退出码 `1` 结束。

## 运行测试

```bash
node --test tests/*.test.mjs
```

## 配置说明

`config/defaults.json` 字段：

| 字段 | 说明 |
| --- | --- |
| `projectName` | 项目名称 |
| `version` | 基线版本 |
| `contentDir` | 内容目录（相对项目根目录解析） |
| `archiveFileName` | 归档基线文件名 |
| `markdownExtension` | 纳入清单的 Markdown 扩展名 |
| `maxContentBytes` | 读取与 `verify` 允许的最大文件字节数 |
| `pipeline.defaultFormat` | 渲染默认格式：`text`、`json` 或 `markdown` |
| `pipeline.maxTitleLength` | 解析标题的最大长度（超出截断） |
| `pipeline.maxBodyChars` | 规范化正文的最大字符数（超出截断并标记 `truncated`） |
| `pipeline.stripHtml` | 规范化时是否移除 HTML 标签 |
| `pipeline.normalizeFullWidth` | 规范化时是否将全角 ASCII 转为半角 |
| `pipeline.collapseBlankLines` | 规范化时是否压缩连续空行 |
| `cli.defaultCommand` | CLI 无参数时的默认命令 |

`--config` 支持绝对路径或相对当前工作目录的路径；所有必需字段类型错误或 JSON 语法错误都会明确抛出。

## 公共 API

所有稳定入口由 `src/public-api/index.mjs` 导出；模块错误统一为 `ContentError`，可通过 `err.code` 判断（见 `ERROR_CODES`）。

```js
import {
  createContentPipeline,
  processContent,
  getDefaultConfig,
  loadSource,
  parseDocument,
  normalizeDocument,
  renderDocument,
} from './src/public-api/index.mjs';

// 端到端：读取 -> 解析 -> 规范化 -> 渲染
const pipeline = await createContentPipeline({
  contentDir: 'docs/content',
  pipeline: { defaultFormat: 'json' },
});
const result = await pipeline.process('2026科普围观：020系统彩票app-36氪港股.md', {
  includeMetadata: true,
});
console.log(result.loaded.sha256, result.document.metadata.title, result.normalized.text);
console.log(result.output);

// 单文件便捷入口，也可直接调用单阶段函数
const oneShot = await processContent('docs/content/example.md', { format: 'markdown' });
const parsed = parseDocument(loadSource ? '# 标题\n正文' : '');
const normalized = normalizeDocument(parsed, { maxBodyChars: 500 });
console.log(renderDocument(normalized, { format: 'text' }));
```

主要接口：

| 接口 | 说明 |
| --- | --- |
| `createContentPipeline(options?)` | 创建绑定配置的流水线，提供 `load`、`parse`、`normalize`、`render`、`process`、`processAll` |
| `processContent(source, options?)` | 单次执行完整流水线 |
| `getDefaultConfig()` / `resolveConfig(overrides?)` / `validateConfig(raw)` / `loadConfig(path?)` | 默认配置与配置校验入口 |
| `loadSource(source, config?, options?)` / `loadSources(config)` / `listSources(config)` | 内容读取阶段 |
| `parseDocument(source, options?)` / `parseMetadata(source, options?)` | 元数据解析阶段 |
| `normalizeDocument(document, options?)` / `normalizeText(text, options?)` | 正文规范化阶段 |
| `renderDocument(result, options?)` / `renderDocuments(results, options?)` | 输出生成阶段 |
| `ContentError`, `ERROR_CODES`, `SUPPORTED_FORMATS` | 稳定错误类型、错误码与输出格式常量 |

`src/core/archive.mjs` 保留 `sha256`、`listContentFiles`、`inspectArchive`，内部委托至 `loader`，以保证既有 CLI 和测试兼容。

## 变更记录

详见 [CHANGELOG.md](CHANGELOG.md)。
