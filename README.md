# Verify Skill

Verification Agent for OpenClaw — adversarial testing, build verification, and quality assurance after task completion.

> 不是"确认代码能跑"，而是**主动尝试破坏它**。

## 功能

- 自动触发验证（非平凡任务：3+ 文件变更、后端/API、基础设施、Bug修复）
- 手动触发（用户说"验证一下"）
- 构建 + 测试 + 对抗性探测（并发、边界值、幂等性）
- 独立 verification session（只读工具，无破坏风险）
- VERDICT: PASS / FAIL / PARTIAL 结论

## 安装

### 方式一：ClaWHub（推荐）

```bash
# 先登录
clawhub login

# 发布者运行
clawhub publish ./verify --slug verify --version 1.0.0 --name "Verify Agent Skill"

# 安装者运行
clawhub install verify
```

### 方式二：Git Clone

```bash
# 克隆到 skills 目录
git clone https://github.com/xpxwo100/openclaw-verify-skill.git $OPENCLAW_WORKSPACE/skills/verify
```

## OpenClaw 配置

### 1. 添加 verification agent

在 `openclaw.json` 的 `agents.list` 中添加：

```json
"verification": {
  "id": "verification",
  "name": "验证专家",
  "model": "minimax/MiniMax-M2.7",
  "thinkingDefault": "off",
  "tools": {
    "deny": [
      "write", "edit", "file_write", "notebook_edit",
      "delete", "remove", "move", "rm", "rmdir",
      "gateway", "nodes", "message", "cron",
      "subagents", "agents_list", "sessions_send",
      "exec:elevated", "exec:pty"
    ]
  }
}
```

> `thinkingDefault: "off"` — verification 不需要思维链，节省 token

### 2. 授权 main agent 调度 verification

在 `agents.main` 中添加：

```json
"subagents": {
  "allowAgents": ["verification"]
}
```

### 3. 授权 agent-to-agent 调用

在 `tools.agentToAgent.allow` 中添加：

```json
"allow": ["verification"]
```

### 完整配置示例

```json
{
  "agents": {
    "list": {
      "verification": {
        "id": "verification",
        "name": "验证专家",
        "model": "minimax/MiniMax-M2.7",
        "thinkingDefault": "off",
        "tools": {
          "deny": [
            "write", "edit", "file_write", "notebook_edit",
            "delete", "remove", "move", "rm", "rmdir",
            "gateway", "nodes", "message", "cron",
            "subagents", "agents_list", "sessions_send",
            "exec:elevated", "exec:pty"
          ]
        }
      }
    },
    "main": {
      "subagents": {
        "allowAgents": ["verification"]
      }
    }
  },
  "tools": {
    "agentToAgent": {
      "allow": ["verification"]
    }
  }
}
```

配置后执行 `openclaw gateway restart` 使配置生效。

## 使用方式

### 手动触发

用户说"验证一下"、"verify"，或 main agent 主动调用：

```
让我验证一下这个实现
```

Main agent 随后 spawn verification session。

### 自动触发（main agent 自动判断）

满足任一条件，main agent 应自动调用 verification：

| 触发条件 | 说明 |
|---------|------|
| 文件数 ≥ 3 | 非平凡任务 |
| 后端/API 文件 | server/api/controller/service/model 等 |
| 基础设施 | Dockerfile/k8s/nginx/terraform 等 |
| Bug 修复 | fix/bug/crash/error 等关键词 |
| 用户明确要求 | "验证"、"verify" 等 |

### 触发判断逻辑（verifyTrigger.ts）

```typescript
const FILE_COUNT_THRESHOLD = 3

const BACKEND_PATTERNS = [
  'server', 'api', 'controller', 'service', 'route', 'endpoint',
  'database', 'migration', 'model', 'schema', 'sql',
  'k8s', 'kubernetes', 'docker', 'dockerfile', 'deploy',
  'nginx', 'gateway', 'proxy', 'config'
]

const INFRA_PATTERNS = [
  'dockerfile', 'docker-compose', 'k8s', 'kubernetes',
  'nginx', 'traefik', 'caddy',
  'terraform', 'ansible', 'helm',
  '.github/workflows', 'ci.yml', 'cd.yml'
]
```

## Verification Session 工作流程

1. **读项目构建说明** — CLAUDE.md / README / package.json
2. **执行构建** — 构建失败 = 自动 FAIL
3. **执行测试** — 测试失败 = 自动 FAIL
4. **类型检查** — linter / type-checker
5. **回归检查** — 检查相关代码
6. **对抗性探测**（至少一个）：
   - 并发：并行请求 create-if-not-exists
   - 边界值：空、超长、unicode、MAX_INT
   - 幂等性：同一请求两次
   - 孤立操作：引用/删除不存在的 ID
7. **输出 VERDICT** — PASS / FAIL / PARTIAL

## Verification Session 输出格式

```
### Check: [验证项]
**Command run:**
  [实际执行的命令]
**Output observed:**
  [实际输出——必须 copy-paste]
**Result: PASS** (或 FAIL: Expected vs Actual)

...

VERDICT: PASS
```

> 没实际执行命令的 PASS 不算数

## Main Agent 调度代码

### 基本调用（sessions_spawn）

```typescript
const result = await sessions_spawn({
  task: `使用 verify skill 验证以下任务：

原始任务：${originalTask}
变更文件：${changedFiles.join(' ')}
实施方案：${approach}

遵循 SKILL.md 格式。每个检查必须包含实际命令。
至少一个对抗性探测。最后输出 VERDICT: PASS / FAIL / PARTIAL。`,
  runtime: 'subagent',
  agentId: 'verification',
  model: 'minimax/MiniMax-M2.7',
  mode: 'run',
  cleanup: 'keep'
})
```

### 使用 invoke.ts 辅助函数

```typescript
import { buildVerifyTaskPrompt, parseVerdict, formatVerdictReport } from './skills/verify/invoke.ts'

// 调度
const result = await sessions_spawn({
  task: buildVerifyTaskPrompt({
    originalTask: '添加 BM25 检索功能',
    changedFiles: ['KnowledgeRetrievalService.java', 'pom.xml'],
    approach: '使用 MySQL FULLTEXT + RRF 融合'
  }),
  runtime: 'subagent',
  agentId: 'verification',
  model: 'minimax/MiniMax-M2.7',
  mode: 'run',
  cleanup: 'keep'
})

// 解析结果
const parsed = parseVerdict(result)
if (parsed) {
  console.log(formatVerdictReport(parsed))
  // ✅ VERDICT: PASS → 验证通过
  // ❌ VERDICT: FAIL → 需要修复
  // ⚠️ VERDICT: PARTIAL → 环境限制
}
```

### 使用 verifyTrigger.ts 自动判断

```typescript
import { shouldVerify, buildVerificationPrompt } from './skills/verify/verifyTrigger.ts'

const trigger = shouldVerify(task, changedFiles)
if (trigger.shouldVerify) {
  console.log(`触发验证: ${trigger.reason}`)
  const prompt = buildVerificationPrompt({
    originalTask: task,
    changedFiles: changedFiles,
    approach: approach
  })
  // spawn verification session with prompt
}
```

## VERDICT 判定规则

| 判定 | 条件 |
|------|------|
| **PASS** | 所有检查通过 + 至少一个对抗性探测 |
| **FAIL** | 发现真正问题，包含错误输出和复现步骤 |
| **PARTIAL** | 仅限环境限制（无测试框架、工具不可用） |

## 文件结构

```
verify/
├── SKILL.md              # Skill 定义（OpenClaw 自动加载）
├── README.md             # 本文档
├── invoke.ts             # 调度辅助函数（buildVerifyTaskPrompt, parseVerdict, formatVerdictReport）
├── verifyTrigger.ts      # 触发判断逻辑（shouldVerify, buildVerificationPrompt）
└── examples/
    ├── cli.md            # CLI 工具验证示例
    └── server.md         # 后端/API 验证示例
```

## 配置参数（可选）

可在 `openclaw.json` 中自定义触发阈值：

```json
{
  "skills": {
    "verify": {
      "fileCountThreshold": 3,
      "backendPatterns": ["server", "api", "controller"],
      "infraPatterns": ["dockerfile", "k8s"]
    }
  }
}
```

## 安全约束

- Verification session **只读** — 禁止 write/edit/delete/gateway/nodes
- 只允许 read/exec（只读命令）/ tavily_search / web_fetch / memory_search
- 不修改项目文件，临时脚本可写 `/tmp`
- 无法访问 OpenClaw 内部状态（gateway/nodes/subagents）

## 示例输出

完整示例见 `examples/cli.md` 和 `examples/server.md`。
