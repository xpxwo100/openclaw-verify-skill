/**
 * invoke.ts
 * 
 * Verification Agent 调用示例和入口点
 * 用于 OpenClaw main agent 调度 verification session
 * 
 * Usage: 在 main agent 的任务完成后，spawn verification session
 */

import type { SessionOptions } from 'openclaw'

/**
 * 构建 verification session 的 task prompt
 * 对应 SKILL.md 中的 Invocation 格式
 */
export function buildVerifyTaskPrompt(params: {
  originalTask: string
  changedFiles: string[]
  approach: string
  planFile?: string
}): string {
  const parts: string[] = []
  
  parts.push(`使用 verify skill 验证以下任务：\n`)
  parts.push(`原始任务：${params.originalTask}`)
  parts.push(`变更文件：${params.changedFiles.join(' ')}`)
  parts.push(`实施方案：${params.approach}`)
  
  if (params.planFile) {
    parts.push(`Plan 文件：${params.planFile}`)
  }
  
  parts.push(`\n遵循 SKILL.md 格式。每个检查必须包含实际命令。`)
  parts.push(`至少一个对抗性探测。最后输出 VERDICT: PASS / FAIL / PARTIAL。`)
  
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
  const verdictMatch = response.match(/VERDICT:\s*(PASS|FAIL|PARTIAL)/i)
  if (!verdictMatch) return null
  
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
  
  const summary = response.split(/VERDICT:/i)[0].slice(-500).trim()
  
  return { verdict, summary, checks }
}

/**
 * 生成用户友好的验证报告
 */
export function formatVerdictReport(result: VerdictResult): string {
  const icon = result.verdict === 'PASS' ? '✅' : result.verdict === 'FAIL' ? '❌' : '⚠️'
  const lines: string[] = [`\n${icon} Verification: ${result.verdict}\n`]
  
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
    lines.push('需要修复，请根据上述检查结果处理。')
  } else if (result.verdict === 'PASS') {
    lines.push('验证通过，无需修复。')
  } else {
    lines.push('部分验证，环境限制导致部分检查无法执行。')
  }
  
  return lines.join('\n')
}

/**
 * OpenClaw sessions_spawn 参数（参考格式）
 * 
 * 在 main agent 中调用：
 * 
 * const result = await sessions_spawn({
 *   task: buildVerifyTaskPrompt({
 *     originalTask: '添加 BM25 检索功能',
 *     changedFiles: ['KnowledgeRetrievalService.java', 'pom.xml'],
 *     approach: '使用 MySQL FULLTEXT + RRF 融合'
 *   }),
 *   runtime: 'subagent',
 *   agentId: 'verification',  // 需要在 openclaw.json 中配置
 *   model: 'minimax/MiniMax-M2.7',
 *   mode: 'run',
 *   cleanup: 'keep'
 * })
 * 
 * const parsed = parseVerdict(result)
 * if (parsed) {
 *   console.log(formatVerdictReport(parsed))
 * }
 */
