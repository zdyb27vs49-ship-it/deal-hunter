import { CodeBlock } from '@/components/code-block'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const STEPS = [
  {
    title: 'Create your bot',
    body: (
      <>
        Open Telegram, message <strong>@BotFather</strong>, send <code className="font-mono">/newbot</code>, and follow
        the prompts. Copy the token it returns — this is your <code className="font-mono">TELEGRAM_BOT_TOKEN</code>.
        Treat it like a password.
      </>
    ),
  },
  {
    title: 'Start a chat with the bot',
    body: (
      <>
        Open your new bot and tap <strong>Start</strong> (or add it to a group). Bots can only message chats that have
        talked to them first.
      </>
    ),
  },
  {
    title: 'Find your chat ID',
    body: (
      <>
        Send any message to the bot, then open the URL below on your own device (replace the token). Look for{' '}
        <code className="font-mono">{'"chat":{"id": ...}'}</code>. Group IDs start with a minus sign.
      </>
    ),
    code: 'https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates',
  },
  {
    title: 'Generate an API key',
    body: (
      <>
        Create a long random secret for <code className="font-mono">DEAL_ALERT_API_KEY</code>. Your Deal Hunter scraper
        sends it with every alert.
      </>
    ),
    code: 'openssl rand -hex 32',
  },
  {
    title: 'Add server-side secrets',
    body: (
      <>
        Add <code className="font-mono">DATABASE_URL</code>, <code className="font-mono">TELEGRAM_BOT_TOKEN</code>, and{' '}
        <code className="font-mono">TELEGRAM_CHAT_ID</code> to the GitHub Actions secrets and Cloudflare Worker secrets.
        Add <code className="font-mono">DEAL_ALERT_API_KEY</code> to the Worker. Never put secret values in source
        control or browser variables.
      </>
    ),
  },
  {
    title: 'Send a test alert',
    body: <>Use the test form on this page or call the API from your scraper. You should see the message in Telegram.</>,
  },
]

export function SetupSteps() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Setup instructions</CardTitle>
        <CardDescription>About five minutes from zero to your first alert.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-6">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h3 className="font-medium leading-7">{step.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                {step.code && <CodeBlock>{step.code}</CodeBlock>}
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
