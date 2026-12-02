import { BellRing, ShieldCheck } from 'lucide-react'

import { ApiReference } from '@/components/api-reference'
import { ConfigStatus } from '@/components/config-status'
import { SetupSteps } from '@/components/setup-steps'
import { TestAlertForm } from '@/components/test-alert-form'
import { getTelegramConfigStatus } from '@/lib/telegram'

export const dynamic = 'force-dynamic'

export default function Page() {
  const status = getTelegramConfigStatus()

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-sm font-medium text-primary">
          <BellRing className="size-4" aria-hidden="true" />
          Deal Hunter
        </div>
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Telegram deal alerts</h1>
        <p className="text-pretty leading-relaxed text-muted-foreground">
          A protected endpoint that forwards deal alerts to your Telegram bot. Notifications only — no purchasing or
          checkout.
        </p>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          Secrets stay server-side. Requests require an API key.
        </p>
      </header>

      <ConfigStatus status={status} />
      <SetupSteps />
      <ApiReference />
      <TestAlertForm />
    </main>
  )
}
