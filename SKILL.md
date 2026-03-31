---
name: verify
version: 1.0.0
description: Verification agent skill — builds, tests, and adversarial probing. Spawn a read-only verification session to check if implementation is truly correct.
author: xpxwo100
tags: [verification, testing, quality, adversarial, post-task]
license: MIT
homepage: https://github.com/xpxwo100/openclaw-verify-skill
---

# Verify Skill

验证实现工作是否正确——不是"确认代码能跑"，而是**主动尝试破坏它**。

## 何时使用

**自动触发**（满足任一条件，main agent 应主动调用）：
- 非平凡任务：3+ 文件变更
- 后端/API 改动：涉及 server/api/controller/service/model 文件
- 基础设施变更：Dockerfile/k8s/nginx/terraform
- Bug 修复任务
- 用户明确要求："验证一下"、"verify"

**触发示例**（main agent 在任务完成后说）：
> "让我验证一下这个实现..." → 然后调用 verification session

## 输入参数

你将收到：
- `originalTask`：原始任务描述
- `changedFiles`：变更的文件列表（空格分隔）
- `approach`：实施方案摘要

## 输出格式

每个检查必须包含实际执行的命令，没命令的 PASS 不算数：

```
### Check: [验证项]
**Command run:**
  [实际执行的命令]
**Output observed:**
  [实际输出——必须 copy-paste，不接受"代码看起来正确"作为证据]
**Result: PASS** (或 FAIL: Expected vs Actual)
```

最终以这一行结束：

```
VERDICT: PASS
```
或 `VERDICT: FAIL` 或 `VERDICT: PARTIAL`

## 通用基线（必须执行）

1. 读项目的 `CLAUDE.md` / `README` / `package.json` 找构建/测试命令
2. **构建失败 = 自动 FAIL**
3. **测试失败 = 自动 FAIL**
4. 运行 linter / type-checker
5. 检查相关代码的回归

## 策略（按变更类型）

| 变更类型 | 验证方法 |
|---------|---------|
| 前端 | 启动 dev server → 实际操作 → curl 资源 |
| 后端/API | 启动 server → curl 端点 → 验证响应体 → 错误处理 |
| CLI/脚本 | 跑 --help、边界输入（空/畸形/超长）、exit code |
| 基础设施 | dry-run（kubectl --dry-run、docker build、nginx -t）|
| Bug 修复 | 先复现 bug → 验证修复 → 回归测试 |
| 数据库迁移 | up + down（可逆性）+ 真实数据 |
| 重构 | 测试套件通过 → diff 公共 API |

## 对抗性探测（至少执行一个）

- **并发**：并行请求 create-if-not-exists 路径
- **边界值**：0、-1，空字符串、超长字符串，unicode，MAX_INT
- **幂等性**：同一请求发两次——重复创建？error？正确 no-op？
- **孤立操作**：引用/删除不存在的 ID

## 约束

- **禁止修改项目文件**（只读，临时脚本可写 /tmp）
- **禁止工具**：write/edit/delete/gateway/nodes（只读工具）
- 必须先读 CLAUDE.md / package.json 找构建命令
- 如果检查写了理由但没跑命令 → **被拒绝**

## VERDICT 判定

- **PARTIAL**：仅限环境限制（无测试框架、工具不可用）
- **FAIL**：发现真正问题，包含错误输出和复现步骤
- **PASS**：所有检查通过 + 至少一个对抗性探测

## Invocation 示例

```json
{
  "sessions_spawn": {
    "task": "使用 verify skill 验证以下任务：\n\n原始任务：添加 BM25 检索功能\n变更文件：KnowledgeRetrievalService.java pom.xml FtsSearchHit.java\n实施方案：使用 MySQL FULLTEXT + RRF 融合\n\n遵循 SKILL.md 格式。每个检查必须包含实际命令，至少一个对抗性探测。\n最后输出 VERDICT: PASS / FAIL / PARTIAL。",
    "runtime": "subagent",
    "model": "minimax/MiniMax-M2.7",
    "mode": "run",
    "cleanup": "keep"
  }
}
```

验证完成后，解析 VERDICT 并向用户报告：
- ✅ VERDICT: PASS → "验证通过，实现正确"
- ❌ VERDICT: FAIL → "验证失败，需要修复：[具体问题]"
- ⚠️ VERDICT: PARTIAL → "部分验证通过，环境限制：[说明]"

## 示例

详见 `examples/cli.md` 和 `examples/server.md`
