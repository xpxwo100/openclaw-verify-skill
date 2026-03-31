/**
 * verifyTrigger.ts
 * 
 * 验证触发逻辑：判断任务是否需要验证，注入验证阶段，解析 VERDICT
 * 
 * 基于 Claude Code 的 Verification Agent 设计，适配 OpenClaw
 */

/** 自动触发条件：文件数阈值 */
const FILE_COUNT_THRESHOLD = 3

/** 自动触发关键词：后端/API 相关 */
const BACKEND_PATTERNS = [
  'server', 'api', 'controller', 'service', 'route', 'endpoint',
  'database', 'migration', 'model', 'schema', 'sql',
  'k8s', 'kubernetes', 'docker', 'dockerfile', 'deploy',
  'nginx', 'gateway', 'proxy', 'config'
]

/** 自动触发关键词：基础设施 */
const INFRA_PATTERNS = [
  'dockerfile', 'docker-compose', 'k8s', 'kubernetes',
  'nginx', 'traefik', 'caddy',
  'terraform', 'ansible', 'helm',
  '.github/workflows', 'ci.yml', 'cd.yml'
]

/** 自动触发关键词：Bug 修复 */
const BUG_FIX_PATTERNS = [
  'fix', 'bug', 'crash', 'error', 'fail', 'broken'
]

export interface VerificationContext {
  originalTask: string
  changedFiles: string[]
  approach: string
  planFile?: string
}

export interface VerificationTrigger {
  shouldVerify: boolean
  reason: string
  trigger: 'auto' | 'manual'
}

/**
 * 判断任务是否应该触发验证
 */
export function shouldVerify(
  task: string,
  changedFiles: string[],
  recentOutputs?: string[]
): VerificationTrigger {
  const fileCount = changedFiles.length
  const taskLower = task.toLowerCase()
  
  // 手动触发关键词
  const manualTriggers = ['verify', '验证', 'check this', '检查一下', '确认一下']
  if (manualTriggers.some(t => taskLower.includes(t))) {
    return { shouldVerify: true, reason: '手动触发', trigger: 'manual' }
  }
  
  // 文件数触发
  if (fileCount >= FILE_COUNT_THRESHOLD) {
    return {
      shouldVerify: true,
      reason: `文件数触发: ${fileCount} 个文件变更`,
      trigger: 'auto'
    }
  }
  
  // 后端/API 模式触发
  if (changedFiles.some(f => BACKEND_PATTERNS.some(p => f.toLowerCase().includes(p)))) {
    return { shouldVerify: true, reason: '后端/API 变更检测', trigger: 'auto' }
  }
  
  // 基础设施模式触发
  if (changedFiles.some(f => INFRA_PATTERNS.some(p => f.toLowerCase().includes(p)))) {
    return { shouldVerify: true, reason: '基础设施变更检测', trigger: 'auto' }
  }
  
  // Bug 修复模式触发
  if (BUG_FIX_PATTERNS.some(p => taskLower.includes(p)) && fileCount >= 1) {
    return { shouldVerify: true, reason: 'Bug 修复任务', trigger: 'auto' }
  }
  
  return { shouldVerify: false, reason: '平凡任务，跳过验证', trigger: 'auto' }
}

/**
 * 构建验证 prompt（注入给 verification session）
 */
export function buildVerificationPrompt(ctx: VerificationContext): string {
  const parts: string[] = []
  
  parts.push(`## 原始任务\n\n${ctx.originalTask}`)
  parts.push(`## 变更文件\n\n${ctx.changedFiles.map(f => `- ${f}`).join('\n')}`)
  parts.push(`## 实施方案\n\n${ctx.approach}`)
  
  if (ctx.planFile) {
    parts.push(`## Plan 文件\n\n${ctx.planFile}`)
  }
  
  parts.push(`\n请执行验证，遵循 SKILL.md 中的格式和策略。`)
  parts.push(`每个检查必须包含实际执行的命令，不能只读代码。`)
  parts.push(`至少执行一个对抗性探测（并发/边界值/幂等性/孤立操作）。`)
  
  return parts.join('\n\n')
}

/**
 * 解析 verification session 的输出，提取 VERDICT
 */
export interface VerdictResult {
  verdict: 'PASS' | 'FAIL' | 'PARTIAL'
  summary: string
  checks: VerificationCheck[]
}

export interface VerificationCheck {
  name: string
  command: string
  output: string
  result: 'PASS' | 'FAIL'
}

export function parseVerdict(response: string): VerdictResult | null {
  // 提取最终 VERDICT
  const verdictMatch = response.match(/VERDICT:\s*(PASS|FAIL|PARTIAL)/i)
  if (!verdictMatch) {
    return null
  }
  const verdict = verdictMatch[1].toUpperCase() as 'PASS' | 'FAIL' | 'PARTIAL'
  
  // 提取所有检查
  const checkPattern = /### Check: (.+?)\n\*\*Command run:\*\*\n(?:  (.+?)\n)?\*\*Output observed:\*\*\n(?:  (.+?)\n)?\*\*Result: (PASS|FAIL)/gi
  const checks: VerificationCheck[] = []
  let match
  
  while ((match = checkPattern.exec(response)) !== null) {
    checks.push({
      name: match[1].trim(),
      command: match[2]?.trim() || '',
      output: match[3]?.trim() || '',
      result: match[4].toUpperCase() as 'PASS' | 'FAIL'
    })
  }
  
  // 提取摘要（VERDICT 之前的总结段落）
  const summaryMatch = response.split(/VERDICT:/i)[0].match(/### (总结|-summary|Summary).*?\n([\s\S]+)$/i)
  const summary = summaryMatch ? summaryMatch[2].trim() : response.split(/VERDICT:/i)[0].slice(-500).trim()
  
  return { verdict, summary, checks }
}

/**
 * 生成验证报告（用户友好格式）
 */
export function formatVerdictReport(result: VerdictResult): string {
  const icon = result.verdict === 'PASS' ? '✅' : result.verdict === 'FAIL' ? '❌' : '⚠️'
  const lines = [`\n${icon} **Verification: ${result.verdict}**\n`]
  
  if (result.checks.length > 0) {
    lines.push('### 检查结果')
    for (const check of result.checks) {
      const checkIcon = check.result === 'PASS' ? '✅' : '❌'
      lines.push(`${checkIcon} ${check.name}`)
      if (check.command) {
        lines.push(`   Command: \`${check.command}\``)
      }
    }
    lines.push('')
  }
  
  if (result.verdict === 'FAIL') {
    lines.push('**需要修复**，请根据上述检查结果处理。')
  } else if (result.verdict === 'PASS') {
    lines.push('验证通过，无需修复。')
  } else {
    lines.push('部分验证，环境限制导致部分检查无法执行。')
  }
  
  return lines.join('\n')
}
