import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { api } from '@/services/api'

interface Props {
  strategyId: number | null
  backtestId?: number | null
  onApplyCode?: (code: string) => void
}

export default function StrategyRefinementPanel({ strategyId, backtestId, onApplyCode }: Props) {
  const [analysis, setAnalysis] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleRefine() {
    if (!strategyId) return
    setLoading(true)
    setError(null)

    try {
      const res = await api.post<{ analysis: string }>('/ai/refine-strategy', {
        strategyId,
        backtestId: backtestId ?? undefined,
      })
      if (res.success && res.data) {
        setAnalysis(res.data.analysis)
      } else {
        setError(res.error?.message ?? 'Refinement failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error')
    } finally {
      setLoading(false)
    }
  }

  // Extract code block from analysis if present
  function extractCode(): string | null {
    if (!analysis) return null
    const match = analysis.match(/```(?:javascript|js)?\n([\s\S]*?)```/)
    return match ? match[1].trim() : null
  }

  const suggestedCode = extractCode()

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">AI Strategy Refinement</CardTitle>
          <div className="flex gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="text-xs h-7"
              disabled={loading || !strategyId}
              onClick={handleRefine}
            >
              {loading ? 'Analyzing...' : 'Get AI Suggestions'}
            </Button>
            {suggestedCode && onApplyCode && (
              <Button
                variant="default"
                size="sm"
                className="text-xs h-7"
                onClick={() => onApplyCode(suggestedCode)}
              >
                Apply Suggested Code
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading && (
          <div className="py-8 text-center">
            <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent mb-2" />
            <p className="text-sm text-muted-foreground">Claude is reviewing your strategy code...</p>
            <p className="text-xs text-muted-foreground mt-1">This may take 15-30 seconds</p>
          </div>
        )}

        {error && !loading && (
          <div className="py-4 text-center">
            <p className="text-sm text-red-500">{error}</p>
          </div>
        )}

        {analysis && !loading && (
          <div className="prose prose-sm prose-invert max-w-none">
            <MarkdownRenderer content={analysis} />
          </div>
        )}

        {!analysis && !loading && !error && (
          <div className="py-6 text-center">
            <p className="text-sm text-muted-foreground">
              {strategyId
                ? 'Click "Get AI Suggestions" to have Claude review your strategy and suggest improvements.'
                : 'Save your strategy first, then use AI to get improvement suggestions.'}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}


/** Simple markdown renderer (shared with BacktestAnalysisPanel) */
function MarkdownRenderer({ content }: { content: string }) {
  const lines = content.split('\n')
  const elements: JSX.Element[] = []
  let inCodeBlock = false
  let codeLines: string[] = []
  let codeKey = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    if (line.startsWith('```')) {
      if (inCodeBlock) {
        elements.push(
          <pre key={`code-${codeKey++}`} className="bg-muted rounded-md p-3 text-xs overflow-x-auto my-2">
            <code>{codeLines.join('\n')}</code>
          </pre>
        )
        codeLines = []
        inCodeBlock = false
      } else {
        inCodeBlock = true
      }
      continue
    }

    if (inCodeBlock) { codeLines.push(line); continue }

    if (line.startsWith('## ')) {
      elements.push(<h3 key={i} className="text-sm font-semibold mt-4 mb-2 text-foreground">{line.slice(3)}</h3>)
      continue
    }
    if (line.startsWith('# ')) {
      elements.push(<h2 key={i} className="text-base font-bold mt-4 mb-2 text-foreground">{line.slice(2)}</h2>)
      continue
    }
    if (line.startsWith('### ')) {
      elements.push(<h4 key={i} className="text-sm font-medium mt-3 mb-1 text-foreground">{line.slice(4)}</h4>)
      continue
    }
    if (line.match(/^[-*] /)) {
      elements.push(
        <div key={i} className="flex gap-2 text-sm text-muted-foreground ml-2">
          <span className="text-primary shrink-0">-</span>
          <span dangerouslySetInnerHTML={{ __html: inlineFormat(line.slice(2)) }} />
        </div>
      )
      continue
    }
    if (line.match(/^\d+\. /)) {
      const match = line.match(/^(\d+)\. (.*)/)
      if (match) {
        elements.push(
          <div key={i} className="flex gap-2 text-sm text-muted-foreground ml-2">
            <span className="text-primary shrink-0 w-4 text-right">{match[1]}.</span>
            <span dangerouslySetInnerHTML={{ __html: inlineFormat(match[2]) }} />
          </div>
        )
        continue
      }
    }
    if (line.trim() === '') { elements.push(<div key={i} className="h-2" />); continue }
    elements.push(
      <p key={i} className="text-sm text-muted-foreground leading-relaxed" dangerouslySetInnerHTML={{ __html: inlineFormat(line) }} />
    )
  }
  return <>{elements}</>
}

function inlineFormat(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-foreground font-semibold">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code class="bg-muted px-1 py-0.5 rounded text-xs text-primary">$1</code>')
}
