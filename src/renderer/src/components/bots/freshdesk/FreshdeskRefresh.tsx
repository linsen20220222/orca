import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import {
  freshdeskCategories,
  type FreshdeskCategory,
  type FreshdeskSnapshot
} from '../../../../../shared/bots/freshdesk-snapshot'

type Props = { refresh: () => Promise<FreshdeskSnapshot> }

export function FreshdeskRefresh({ refresh }: Props): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [result, setResult] = useState<FreshdeskSnapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const label = t('bots.freshdesk.refresh', 'Refresh tickets')

  async function check(): Promise<void> {
    if (loading) {
      return
    }
    setLoading(true)
    try {
      setResult(await refresh())
    } catch {
      setResult({ ok: false, reason: 'failed' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          void check()
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="xs"
          aria-label={label}
          className="mx-1 my-auto h-pill shrink-0 gap-1.5"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <RefreshCw aria-hidden className={loading ? 'size-3.5 animate-spin' : 'size-3.5'} />
          <span className="@max-[320px]/tab-strip:sr-only">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        tone="panel"
        wheelScroll
        style={{ maxHeight: 'min(76dvh, var(--radix-popover-content-available-height))' }}
        align="end"
        side="bottom"
        sideOffset={6}
        aria-busy={loading}
        aria-label="Freshdesk · Finance + Confirmed"
        className="flex w-[min(36rem,calc(100vw-2rem))] flex-col"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-medium">Finance + Confirmed</h3>
            <div className="text-xs text-muted-foreground" role="status">
              {loading
                ? t('bots.freshdesk.checking', 'Checking Freshdesk…')
                : result?.ok
                  ? t('bots.freshdesk.count', '{{total}} tickets · {{time}}', {
                      total: result.tickets.length,
                      time: new Date(result.checkedAt).toLocaleTimeString(locale)
                    })
                  : null}
            </div>
          </div>
          <Button size="xs" variant="outline" disabled={loading} onClick={() => void check()}>
            <RefreshCw aria-hidden className={loading ? 'animate-spin' : undefined} />
            {t('bots.freshdesk.again', 'Refresh now')}
          </Button>
        </div>
        {result ? <TicketList result={result} /> : null}
      </PopoverContent>
    </Popover>
  )
}

function TicketList({ result }: { result: FreshdeskSnapshot }): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [filter, setFilter] = useState<FreshdeskCategory | 'all'>('all')
  const labels = {
    all: t('bots.freshdesk.all', 'All'),
    refund: t('bots.freshdesk.refund', 'Stripe refund'),
    bonus: t('bots.freshdesk.bonus', 'Review reward'),
    account: t('bots.freshdesk.account', 'Account lookup'),
    invoice: t('bots.freshdesk.invoice', 'Invoice request'),
    payment: t('bots.freshdesk.payment', 'Update payment link'),
    other: t('bots.freshdesk.other', 'Other')
  }
  if (!result.ok) {
    const messages = {
      setup: t('bots.freshdesk.setup', 'Connect the Freshdesk bot on this Mac first.'),
      auth: t('bots.freshdesk.auth', 'Reconnect Freshdesk and check ticket permissions.'),
      limit: t('bots.freshdesk.limit', 'Freshdesk rate limit reached. Try again later.'),
      failed: t('bots.freshdesk.failed', 'Could not refresh tickets. Try again.')
    }
    return (
      <p role="alert" className="p-4 text-sm text-destructive">
        {messages[result.reason]}
      </p>
    )
  }
  const tickets =
    filter === 'all'
      ? result.tickets
      : result.tickets.filter((ticket) => ticket.category === filter)
  const status: Record<number, string> = {
    2: t('bots.freshdesk.open', 'Open'),
    3: t('bots.freshdesk.pending', 'Pending'),
    4: t('bots.freshdesk.resolved', 'Resolved'),
    5: t('bots.freshdesk.closed', 'Closed')
  }
  const priority: Record<number, string> = {
    1: t('bots.freshdesk.low', 'Low'),
    2: t('bots.freshdesk.medium', 'Medium'),
    3: t('bots.freshdesk.high', 'High'),
    4: t('bots.freshdesk.urgent', 'Urgent')
  }
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
  return (
    <>
      <div className="flex flex-wrap gap-1 border-b px-3 py-2">
        {(['all', ...freshdeskCategories] as const).map((category) => (
          <Button
            key={category}
            size="xs"
            variant={filter === category ? 'secondary' : 'ghost'}
            aria-pressed={filter === category}
            onClick={() => setFilter(category)}
          >
            {labels[category]}
            <span className="text-muted-foreground tabular-nums">
              {category === 'all'
                ? result.tickets.length
                : result.tickets.filter((ticket) => ticket.category === category).length}
            </span>
          </Button>
        ))}
      </div>
      <div key={filter} className="min-h-0 overflow-y-auto overscroll-contain scrollbar-sleek">
        {result.partial ? (
          <p className="px-4 pt-3 text-xs text-muted-foreground">
            {t('bots.freshdesk.partial', 'More than 300 results. Only the first 300 were checked.')}
          </p>
        ) : null}
        {!tickets.length ? (
          <p className="p-4 text-sm text-muted-foreground">
            {result.tickets.length
              ? t('bots.freshdesk.emptyCategory', 'No tickets in this category.')
              : t('bots.freshdesk.empty', 'No tickets match both tags.')}
          </p>
        ) : null}
        <ul className="divide-y">
          {tickets.map((ticket) => (
            <li key={ticket.id}>
              <a
                href={ticket.url}
                onClick={(event) => {
                  event.preventDefault()
                  void window.api.shell.openUrl(ticket.url)
                }}
                className="block px-4 py-2.5 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              >
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="shrink-0 font-medium tabular-nums">#{ticket.id}</span>
                  <span className="truncate">
                    {ticket.subject || t('bots.freshdesk.untitled', 'No subject')}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{labels[ticket.category]}</span>
                  {ticket.needsReview ? (
                    <span>{t('bots.freshdesk.unverified', 'Needs review')}</span>
                  ) : null}
                  <span
                    className={ticket.priority === 4 ? 'font-medium text-destructive' : undefined}
                  >
                    {priority[ticket.priority] ?? ticket.priority}
                  </span>
                  <span>{status[ticket.status] ?? ticket.status}</span>
                  <span className="ml-auto tabular-nums">{date.format(ticket.updatedAt)}</span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
