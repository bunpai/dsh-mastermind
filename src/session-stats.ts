/**
 * session-stats —— 会话顾问活动聚合（设置卡片之外的活动页数据源）。
 *
 * 读 ~/.dsh/advisor/<session>.jsonl 尾部事件，汇总调用次数与 token 消耗。
 * 文件由 audit.ts 写，本模块只读；损坏行跳过；文件缺失 → 空统计。
 */

import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface SessionEvent {
  time: string
  kind: string
  advisor?: string
  verdict?: string
  severity?: string
  delivered?: boolean
  suppressedReason?: string
  errorMessage?: string
  inputTokens?: number
  outputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  detail?: string
}

export interface KindTotal { calls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }

export interface SessionStats {
  session: string
  events: SessionEvent[]
  /** 计数互斥（dsh-llm 语义）：inputTokens 仅是未缓存输入，计费输入 = input + cacheRead + cacheWrite */
  totals: { calls: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; byKind: Record<string, KindTotal> }
}

const TAIL_LINES = 200

export function sessionStatsPath(sessionId: string): string {
  return join(homedir(), '.dsh', 'advisor', sessionId + '.jsonl')
}

export function readSessionStats(sessionId: string, tail = 50): SessionStats {
  const totals: SessionStats['totals'] = { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, byKind: {} }
  const events: SessionEvent[] = []
  const file = sessionStatsPath(sessionId)
  if (existsSync(file)) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.trim() !== '')
    for (const line of lines.slice(-TAIL_LINES)) {
      try {
        const e = JSON.parse(line) as SessionEvent
        if (typeof e !== 'object' || e === null || typeof e.kind !== 'string') continue
        events.push(e)
        const num = (v: unknown): number => typeof v === 'number' ? v : 0
        totals.calls += 1
        totals.inputTokens += num(e.inputTokens)
        totals.outputTokens += num(e.outputTokens)
        totals.cacheReadTokens += num(e.cacheReadTokens)
        totals.cacheWriteTokens += num(e.cacheWriteTokens)
        const k = (totals.byKind[e.kind] ??= { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
        k.calls += 1
        k.inputTokens += num(e.inputTokens)
        k.outputTokens += num(e.outputTokens)
        k.cacheReadTokens += num(e.cacheReadTokens)
        k.cacheWriteTokens += num(e.cacheWriteTokens)
      } catch { /* 坏行跳过 */ }
    }
  }
  return { session: sessionId, events: events.slice(-tail), totals }
}
