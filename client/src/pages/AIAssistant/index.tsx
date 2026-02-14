import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

interface Message {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: string
}

const MOCK_CONVERSATIONS = [
  { id: '1', title: 'NIFTY options strategy', date: 'Today' },
  { id: '2', title: 'Backtest analysis help', date: 'Yesterday' },
  { id: '3', title: 'Risk management advice', date: '2 days ago' },
]

const MOCK_MESSAGES: Message[] = [
  { id: '1', role: 'system', content: 'AI Assistant powered by Claude. Ask me about trading strategies, market analysis, or get help with the platform.', timestamp: '' },
  { id: '2', role: 'user', content: 'Can you suggest a good iron condor strategy for NIFTY weeklies?', timestamp: '14:30' },
  { id: '3', role: 'assistant', content: `Here's a structured iron condor approach for NIFTY weekly options:

**Setup:**
- Sell OTM Call and OTM Put approximately 200-300 points from the current NIFTY spot
- Buy further OTM options as hedges (50-100 points beyond the sold strikes)
- Time the entry on Monday/Tuesday for maximum theta decay

**Entry Criteria:**
- India VIX > 13 (higher VIX = better premium)
- No major events in the week (RBI policy, US Fed, earnings)
- NIFTY in a defined range for 2+ days

**Risk Management:**
- Max risk per trade: 1-2% of capital
- Exit if any leg reaches 2x the collected premium
- Close position by Thursday if profit > 50% of max profit
- Always close before 3:00 PM on expiry day

**Example (current levels):**
\`\`\`
Sell NIFTY 22700 CE @ ₹32.50
Buy NIFTY 22800 CE @ ₹12.50
Sell NIFTY 22300 PE @ ₹28.75
Buy NIFTY 22200 PE @ ₹10.25
Net Premium: ₹38.50 per lot
Max Profit: ₹38.50 × 50 = ₹1,925
Max Loss: ₹61.50 × 50 = ₹3,075
\`\`\`

Want me to help you set this up as a strategy in the Strategy Builder?`, timestamp: '14:31' },
]

export default function AIAssistant() {
  const [messages, setMessages] = useState<Message[]>(MOCK_MESSAGES)
  const [input, setInput] = useState('')
  const [selectedConvo, setSelectedConvo] = useState('1')

  function handleSend() {
    if (!input.trim()) return
    const newMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }),
    }
    setMessages(prev => [...prev, newMsg])
    setInput('')
  }

  return (
    <div className="flex h-full">
      {/* Conversation list */}
      <div className="w-56 border-r border-border flex-shrink-0 flex flex-col">
        <div className="p-3 border-b border-border">
          <Button size="sm" className="w-full text-xs h-8">New Chat</Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {MOCK_CONVERSATIONS.map(c => (
            <button
              key={c.id}
              onClick={() => setSelectedConvo(c.id)}
              className={`w-full text-left px-3 py-2.5 text-xs border-b border-border/30 ${
                selectedConvo === c.id ? 'bg-accent' : 'hover:bg-accent/50'
              }`}
            >
              <p className="font-medium truncate">{c.title}</p>
              <p className="text-[10px] text-muted-foreground mt-0.5">{c.date}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map(msg => (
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
              onKeyDown={e => e.key === 'Enter' && handleSend()}
            />
            <Button onClick={handleSend} disabled={!input.trim()}>Send</Button>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1 px-1">Powered by Claude · Ctrl+/ to toggle sidebar mode</p>
        </div>
      </div>
    </div>
  )
}
