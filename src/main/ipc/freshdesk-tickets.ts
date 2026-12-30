import { lstat, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { runProcess } from '@orca/process-host'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import { z } from 'zod'
import {
  freshdeskCategories,
  type FreshdeskSnapshot,
  type FreshdeskTicket
} from '#shared/bots/freshdesk-snapshot'

const directory = join(homedir(), '.local', 'share', 'orca-freshdesk-triage')
const client = join(directory, 'freshdesk-summary')
const binding = lazyZodSchema(() =>
  z.object({
    botId: z.string().min(1),
    host: z.string().regex(/^[a-z0-9-]+\.freshdesk\.com$/)
  })
)
const stripeDashboard =
  /^https:\/\/dashboard\.stripe\.com\/(?:acct_[A-Za-z0-9]{5,64}\/)?(?:test\/)?(?:customers\/cus_|payments\/(?:pi|ch)_|subscriptions\/sub_|invoices\/in_|disputes\/dp_|refunds\/re_)[A-Za-z0-9]{5,80}$/
const details = lazyZodSchema(() =>
  z.object({
    request: z.string().min(1).max(240),
    advice: z.string().min(1).max(240),
    source: z.enum(['note', 'reply', 'none']),
    stripe: z.string().regex(stripeDashboard).nullable().catch(null)
  })
)
const page = lazyZodSchema(() =>
  z.object({
    cacheHits: z.number().int().nonnegative().default(0),
    total: z.number().int().nonnegative(),
    results: z
      .array(
        z.object({
          id: z.number().int().positive(),
          subject: z.string().nullish(),
          details: details.nullable().catch(null),
          category: z.enum(freshdeskCategories).default('other'),
          basis: z.string().default('verify'),
          tags: z.array(z.string()),
          updated_at: z.string().datetime({ offset: true }),
          priority: z.number().int(),
          status: z.number().int()
        })
      )
      .max(300)
  })
)

function cleanSubject(value: string): string {
  return value
    .slice(0, 500)
    .replace(/\s+/g, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|(?:\+?\d[\s().-]*){7,}|[a-z0-9_-]{24,}/gi, '•••')
    .trim()
    .slice(0, 110)
}

let inFlight: Promise<FreshdeskSnapshot> | undefined
let retryAt = 0

async function search(host: string): Promise<FreshdeskSnapshot> {
  try {
    // A full read leaves the scheduled poller's cursor and pending receipts untouched.
    const result = await runProcess({
      program: client,
      args: ['search'],
      timeoutMs: 145_000,
      maxOutputBytes: 2_000_000,
      killOnOutputLimit: true
    })
    if (
      result.timedOut ||
      result.outputTruncated ||
      result.stdoutTruncated ||
      result.stderrTruncated
    ) {
      return { ok: false, reason: 'failed' }
    }
    if (result.code === 5) {
      const seconds = Number(/^RATE_LIMIT (\d{1,5})\s*$/.exec(result.stderr)?.[1]) || 300
      retryAt = Date.now() + seconds * 1000
      return { ok: false, reason: 'limit' }
    }
    if (result.code !== 0) {
      return { ok: false, reason: result.code === 4 ? 'auth' : 'failed' }
    }
    const response = page.parse(JSON.parse(result.stdout))
    const tickets = new Map<number, FreshdeskTicket>()
    for (const row of response.results) {
      if (!row.tags.includes('Finance') || !row.tags.includes('Confirmed')) {
        continue
      }
      const updatedAt = Date.parse(row.updated_at)
      if ((tickets.get(row.id)?.updatedAt ?? -1) >= updatedAt) {
        continue
      }
      tickets.set(row.id, {
        id: row.id,
        category: row.category,
        details: row.details,
        needsReview: row.basis === 'verify',
        url: `https://${host}/a/tickets/${row.id}`,
        subject: cleanSubject(row.subject ?? ''),
        status: row.status,
        priority: row.priority,
        updatedAt
      })
    }
    return {
      ok: true,
      checkedAt: Date.now(),
      partial: response.total > 300,
      cacheHits: Math.min(tickets.size, response.cacheHits),
      tickets: [...tickets.values()].sort(
        (a, b) => b.priority - a.priority || b.updatedAt - a.updatedAt
      )
    }
  } catch {
    // Never forward subprocess errors or raw ticket data over IPC.
    return { ok: false, reason: 'failed' }
  }
}

export async function refreshFreshdesk(botId: string): Promise<FreshdeskSnapshot> {
  try {
    const [folder, binary, gate] = await Promise.all([
      lstat(directory),
      lstat(client),
      lstat(join(directory, '.authorized'))
    ])
    if (
      !folder.isDirectory() ||
      !binary.isFile() ||
      !gate.isFile() ||
      [folder, binary].some((file) => file.uid !== process.getuid?.() || (file.mode & 0o022) !== 0)
    ) {
      return { ok: false, reason: 'setup' }
    }
    const settings = binding.parse(
      JSON.parse(await readFile(join(directory, 'refresh.json'), 'utf8'))
    )
    if (settings.botId !== botId) {
      return { ok: false, reason: 'setup' }
    }
    if (Date.now() < retryAt) {
      return { ok: false, reason: 'limit' }
    }
    inFlight ??= search(settings.host).finally(() => {
      inFlight = undefined
    })
    return await inFlight
  } catch {
    return { ok: false, reason: 'setup' }
  }
}
