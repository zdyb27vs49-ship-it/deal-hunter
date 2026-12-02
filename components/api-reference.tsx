import { CodeBlock } from '@/components/code-block'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const CURL_EXAMPLE = `curl -X POST https://YOUR-DOMAIN/api/alerts \\
  -H "Authorization: Bearer $DEAL_ALERT_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Sony WH-1000XM5 Headphones",
    "store": "Example Store",
    "price": 248,
    "originalPrice": 399.99,
    "currency": "USD",
    "url": "https://example.com/deal",
    "notes": "Lowest price in 90 days"
  }'`

const FIELDS = [
  { name: 'title', type: 'string', required: true, note: 'Max 200 chars' },
  { name: 'url', type: 'string', required: false, note: 'http(s) link to the deal' },
  { name: 'store', type: 'string', required: false, note: 'Max 100 chars' },
  { name: 'price', type: 'number', required: false, note: 'Current price' },
  { name: 'originalPrice', type: 'number', required: false, note: 'Shows discount %' },
  { name: 'currency', type: 'string', required: false, note: 'ISO code, default USD' },
  { name: 'notes', type: 'string', required: false, note: 'Max 1000 chars' },
]

const RESPONSES = [
  { code: '200', meaning: 'Alert delivered' },
  { code: '401', meaning: 'Missing or invalid API key' },
  { code: '413 / 415', meaning: 'Body over 16 KB or not JSON' },
  { code: '422', meaning: 'Validation failed (see details)' },
  { code: '429', meaning: 'Rate limited (20 requests/min per IP)' },
  { code: '502 / 503', meaning: 'Telegram error or service not configured' },
]

export function ApiReference() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>API reference</CardTitle>
        <CardDescription>
          <code className="font-mono">POST /api/alerts</code> with a bearer token. Also accepts an{' '}
          <code className="font-mono">X-API-Key</code> header.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <CodeBlock label="Example request">{CURL_EXAMPLE}</CodeBlock>

        <section aria-labelledby="fields-heading" className="flex flex-col gap-2">
          <h3 id="fields-heading" className="text-sm font-medium">
            Body fields
          </h3>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Field</th>
                  <th scope="col" className="px-3 py-2 font-medium">Type</th>
                  <th scope="col" className="px-3 py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody>
                {FIELDS.map((field) => (
                  <tr key={field.name} className="border-t">
                    <td className="px-3 py-2 font-mono">
                      {field.name}
                      {field.required && <span className="text-destructive"> *</span>}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{field.type}</td>
                    <td className="px-3 py-2 text-muted-foreground">{field.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="responses-heading" className="flex flex-col gap-2">
          <h3 id="responses-heading" className="text-sm font-medium">
            Responses
          </h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {RESPONSES.map((response) => (
              <div key={response.code} className="contents">
                <dt className="font-mono">{response.code}</dt>
                <dd className="text-muted-foreground">{response.meaning}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            Responses never include your bot token, chat ID, or Telegram error details.
          </p>
        </section>
      </CardContent>
    </Card>
  )
}
