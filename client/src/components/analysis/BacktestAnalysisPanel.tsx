import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { api } from '@/services/api'

type AnalysisType = 'backtest' | 'drawdown' | 'trades'

interface Props {
  backtestId: number | null
  hasResults: boolean
}

const ANALYSIS_OPTIONS: { type: AnalysisType; label: string; description: string }[] = [
  { type: 'backtest', label: 'Full Analysis', description: 'Performance, strengths, weaknesses, recommendations' },
  { type: 'drawdown', label: 'Drawdown Analysis', description: 'Root causes of losses and mitigation strategies' },
  { type: 'trades', label: 'Trade Patterns', description: 'Winning vs losing trade characteristics' },
]

export default function BacktestAnalysisPanel({ backtestId, hasResults }: Props) {
  const [analysis, setAnalysis] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeType, setActiveType] = useState<AnalysisType | null>(null)

  async function runAnalysis(type: AnalysisType) {
    if (!backtestId) return
    setLoading(true)
    setError(null)
    setActiveType(type)

    const endpoint =
      type === 'backtest' ? '/ai/analyze-backtest' :
      type === 'drawdown' ? '/ai/analyze-drawdown' :
      '/ai/analyze-trades'

    try {
      const res = await api.post<{ analysis: string }>(endpoint, { backtestId })
      if (res.success && res.data) {
        setAnalysis(res.data.analysis)
      } else {
        setError(res.error?.message ?? 'Analysis failed')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error')
    } finally {
      setLoading(false)
    }
  }

  if (!backtestId || !hasResults) {
    return null
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">AI Analysis</CardTitle>
          <div className="flex gap-1.5">
            {ANALYSIS_OPTIONS.map(opt => (
              <Button
                key={opt.type}
                variant={activeType === opt.type ? 'default' : 'outline'}
                size="sm"
                className="text-xs h-7"
                disabled={loading}
                onClick={() => runAnalysis(opt.type)}
                title={opt.description}
              >
                {loading && activeType === opt.type ? 'Analyzing...' : opt.label}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading && (
          <div className="py-8 text-center">
            <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent mb-2" />
            <p className="text-sm text-muted-foreground">Claude is analyzing your backtest results...</p>
            <p className="text-xs text-muted-foreground mt-1">This may take 15-30 seconds</p>
          </div>
        )}

        {error && !loading && (
          <div className="py-4 text-center">
            <p className="text-sm text-red-500">{error}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Make sure CLAUDE_CLI_PATH is set in .env and the Claude CLI is installed.
            </p>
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
              Click an analysis button above to get AI-powered insights on this backtest.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}


/** Simple markdown renderer — handles headings, bold, lists, code blocks */
function MarkdownRenderer({ content }: { content: string }) {
  const lines = content.split('\n')
  const elements: JSX.Element[] = []
  let inCodeBlock = false
  let codeLines: string[] = []
  let codeKey = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Code block toggle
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

    if (inCodeBlock) {
      codeLines.push(line)
      continue
    }

    // Headings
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

    // List items
    if (line.match(/^[-*] /)) {
      elements.push(
        <div key={i} className="flex gap-2 text-sm text-muted-foreground ml-2">
          <span className="text-primary shrink-0">-</span>
          <span dangerouslySetInnerHTML={{ __html: inlineFormat(line.slice(2)) }} />
        </div>
      )
      continue
    }

    // Numbered list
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

    // Empty line
    if (line.trim() === '') {
      elements.push(<div key={i} className="h-2" />)
      continue
    }

    // Regular paragraph
    elements.push(
      <p key={i} className="text-sm text-muted-foreground leading-relaxed" dangerouslySetInnerHTML={{ __html: inlineFormat(line) }} />
    )
  }

  return <>{elements}</>
}

/** Format inline markdown: **bold**, `code`, *italic* */
function inlineFormat(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-foreground font-semibold">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code class="bg-muted px-1 py-0.5 rounded text-xs text-primary">$1</code>')
}
