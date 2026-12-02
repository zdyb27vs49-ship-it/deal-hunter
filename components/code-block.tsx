export function CodeBlock({ children, label }: { children: string; label?: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border bg-muted/50">
      {label && (
        <figcaption className="border-b px-3 py-1.5 font-mono text-xs text-muted-foreground">{label}</figcaption>
      )}
      <pre className="overflow-x-auto p-3 text-xs leading-relaxed sm:text-sm">
        <code className="font-mono">{children}</code>
      </pre>
    </figure>
  )
}
