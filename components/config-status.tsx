import { CheckCircle2, CircleDashed } from 'lucide-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

type Status = { botToken: boolean; chatId: boolean; apiKey: boolean }

const ITEMS: { key: keyof Status; name: string; purpose: string }[] = [
  { key: 'botToken', name: 'TELEGRAM_BOT_TOKEN', purpose: 'Authenticates with the Telegram Bot API' },
  { key: 'chatId', name: 'TELEGRAM_CHAT_ID', purpose: 'Where alerts are delivered' },
  { key: 'apiKey', name: 'DEAL_ALERT_API_KEY', purpose: 'Protects the alerts endpoint' },
]

export function ConfigStatus({ status }: { status: Status }) {
  const ready = ITEMS.every((item) => status[item.key])

  return (
    <Card>
      <CardHeader>
        <CardTitle>Configuration</CardTitle>
        <CardDescription>
          {ready
            ? 'All private variables are set. Values never leave the server.'
            : 'Some private variables are missing. Add them under Settings → Vars.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-3">
          {ITEMS.map((item) => {
            const set = status[item.key]
            return (
              <li key={item.key} className="flex items-start gap-3">
                {set ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <CircleDashed className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="break-all font-mono text-sm font-medium">{item.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {item.purpose} · <span className={set ? 'text-primary' : ''}>{set ? 'Set' : 'Missing'}</span>
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
