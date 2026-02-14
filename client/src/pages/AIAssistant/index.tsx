import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAiStore, type AiMessage } from '@/stores/aiStore'

interface DisplayMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
}

const SYSTEM_MSG: DisplayMessage = {
  id: 'sys',
  role: 'system',
  content: 'AI Assistant powered by Claude. Ask me about trading strategies, market analysis, or get help with the platform.',
  timestamp: '',
}

export default function AIAssistant() {
  const { conversations, current, sending, fetchAll, select, create, sendMessage } = useAiStore()
  const [input, setInput] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => { fetchAll() }, [])

  const displayMessages: DisplayMessage[] = [SYSTEM_MSG]
  if (current?.messages) {
    for (const msg of current.messages as AiMessage[]) {
      displayMessages.push({
        id: msg.timestamp,
        role: msg.role,
        content: msg.content,
        timestamp: new Date(msg.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }),
      })
    }
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [displayMessages.length])

  async function handleSend() {
    if (!input.trim()) return
    const text = input
    setInput('')

    if (!current) {
      const convo = await create(text.slice(0, 50))
      if (convo) {
        await sendMessage(convo.id, text)
      }
    } else {
      await sendMessage(current.id, text)
    }
  }

  async function handleNewChat() {
    const convo = await create()
    if (convo) await select(convo.id)
  }

  return (
    <div className="flex h-full">
      {/* Conversation list */}
      <div className="w-56 border-r border-border flex-shrink-0 flex flex-col">
        <div className="p-3 border-b border-border">
          <Button size="sm" className="w-full text-xs h-8" onClick={handleNewChat}>New Chat</Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 && (
            <p className="text-xs text-muted-foreground text-center p-4">No conversations yet</p>
          )}
          {conversations.map(c => (
            <button
              key={c.id}
              onClick={() => select(c.id)}
              className={`w-full text-left px-3 py-2.5 text-xs border-b border-border/30 ${
                current?.id === c.id ? 'bg-accent' : 'hover:bg-accent/50'
              }`}
            >
              <p className="font-medium truncate">{c.title ?? 'Untitled'}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {new Date(c.updatedAt).toLocaleDateString()}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {displayMessages.map(msg => (
            <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : msg.role === 'system' ? 'justify-center' : 'justify-start'}`}>
              {msg.role === 'system' ? (
                <p className="text-xs text-muted-foreground text-center max-w-md">{msg.content}</p>
              ) : (
                <div className={`max-w-[70%] ${msg.role === 'user' ? 'order-1' : ''}`}>
                  <div className={`rounded-lg px-4 py-3 text-sm ${
                    msg.role === 'user'
                      ? 'bg-zinc-700 text-zinc-100 ml-auto'
                      : 'bg-zinc-800 text-zinc-200'
                  }`}>
                    {msg.role === 'assistant' ? (
                      <div className="prose prose-sm prose-invert max-w-none">
                        {msg.content.split('\n').map((line, i) => {
                          if (line.startsWith('```')) return <pre key={i} className="bg-zinc-900 rounded p-2 text-xs overflow-x-auto my-2">{line.replace(/```\w*/g, '')}</pre>
                          if (line.startsWith('**') && line.endsWith('**')) return <p key={i} className="font-bold my-1">{line.replace(/\*\*/g, '')}</p>
                          if (line.startsWith('- ')) return <p key={i} className="ml-2 my-0.5">• {line.slice(2)}</p>
                          return <p key={i} className="my-0.5">{line}</p>
                        })}
                      </div>
                    ) : (
                      <p>{msg.content}</p>
                    )}
                  </div>
                  {msg.timestamp && <p className="text-[10px] text-muted-foreground mt-1 px-1">{msg.timestamp}</p>}
                </div>
              )}
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="bg-zinc-800 text-zinc-400 rounded-lg px-4 py-3 text-sm">
                Thinking...
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Context bar */}
        <div className="px-4 py-1 border-t border-border flex items-center gap-2">
          <span className="text-[10px] text-muted-foreground">Context:</span>
          <Badge variant="outline" className="text-[10px] py-0 h-5 cursor-pointer">Portfolio</Badge>
          <Badge variant="outline" className="text-[10px] py-0 h-5 cursor-pointer">Strategies</Badge>
          <Badge variant="outline" className="text-[10px] py-0 h-5 cursor-pointer">Market Data</Badge>
        </div>

        {/* Input */}
        <div className="p-3 border-t border-border">
          <div className="flex gap-2">
            <input
              className="flex-1 h-10 rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Ask about strategies, analysis, or the platform..."
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !sending && handleSend()}
              disabled={sending}
            />
            <Button onClick={handleSend} disabled={!input.trim() || sending}>
              {sending ? '...' : 'Send'}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1 px-1">Powered by Claude · Ctrl+/ to toggle sidebar mode</p>
        </div>
      </div>
    </div>
  )
}
