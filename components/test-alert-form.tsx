'use client'

import { useActionState } from 'react'
import { Loader2, Send } from 'lucide-react'

import { sendTestAlert, type TestAlertState } from '@/app/actions'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

const INITIAL: TestAlertState = { status: 'idle', message: '' }

export function TestAlertForm() {
  const [state, formAction, pending] = useActionState(sendTestAlert, INITIAL)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Send a test alert</CardTitle>
        <CardDescription>
          Enter your API key to confirm it&apos;s you. The key is checked on the server and never stored.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="apiKey">API key</Label>
            <Input id="apiKey" name="apiKey" type="password" autoComplete="off" required />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="title">Deal title</Label>
            <Input id="title" name="title" defaultValue="Test deal: Wireless Earbuds" maxLength={200} required />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="store">Store</Label>
              <Input id="store" name="store" defaultValue="Example Store" maxLength={100} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="currency">Currency</Label>
              <Input id="currency" name="currency" defaultValue="USD" maxLength={3} autoCapitalize="characters" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="price">Price</Label>
              <Input id="price" name="price" type="number" inputMode="decimal" step="0.01" min="0" defaultValue="49.99" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="originalPrice">Original price</Label>
              <Input
                id="originalPrice"
                name="originalPrice"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                defaultValue="89.99"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="url">Deal URL</Label>
            <Input id="url" name="url" type="url" inputMode="url" placeholder="https://" />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" maxLength={1000} rows={3} defaultValue="This is a test alert from Deal Hunter." />
          </div>

          <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
            {pending ? 'Sending…' : 'Send test alert'}
          </Button>

          <p
            role="status"
            aria-live="polite"
            className={cn(
              'text-sm',
              state.status === 'success' && 'text-primary',
              state.status === 'error' && 'text-destructive',
            )}
          >
            {state.message}
          </p>
        </form>
      </CardContent>
    </Card>
  )
}
