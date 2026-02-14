export function StatusBar() {
  return (
    <footer className="h-7 bg-card border-t border-border flex items-center px-4 text-xs text-muted-foreground gap-4">
      <span>Fortune Theorem v0.1.0</span>
      <span className="ml-auto font-mono">
        {new Date().toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })}
      </span>
    </footer>
  )
}
