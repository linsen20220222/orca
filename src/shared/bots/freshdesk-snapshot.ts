export const freshdeskCategories = [
  'refund',
  'bonus',
  'account',
  'invoice',
  'payment',
  'other'
] as const
export type FreshdeskCategory = (typeof freshdeskCategories)[number]

export type FreshdeskTicket = {
  category: FreshdeskCategory
  needsReview: boolean
  id: number
  subject: string
  status: number
  priority: number
  updatedAt: number
  url: string
}

export type FreshdeskSnapshot =
  | { ok: true; checkedAt: number; partial: boolean; tickets: FreshdeskTicket[] }
  | { ok: false; reason: 'setup' | 'auth' | 'limit' | 'failed' }
