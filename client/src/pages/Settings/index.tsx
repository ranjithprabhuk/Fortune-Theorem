import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { api } from '@/services/api'

const SECTIONS = [
  { id: 'broker-zerodha', label: 'Zerodha', icon: '📊' },
  { id: 'broker-flattrade', label: 'Flattrade', icon: '💹' },
  { id: 'broker-fyers', label: 'Fyers', icon: '📈' },
  { id: 'risk', label: 'Risk Management', icon: '🛡' },
  { id: 'trading', label: 'Trading Preferences', icon: '⚙' },
  { id: 'data', label: 'Data Management', icon: '💾' },
  { id: 'system', label: 'System', icon: '🖥' },
  { id: 'appearance', label: 'Appearance', icon: '🎨' },
]

export default function Settings() {
  const [activeSection, setActiveSection] = useState('broker-zerodha')
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadSettings()
  }, [])

  async function loadSettings() {
    try {
      const res = await api.get<Record<string, string>>('/settings')
      if (res.data && typeof res.data === 'object') {
        const map: Record<string, string> = {}
        for (const [key, value] of Object.entries(res.data)) {
          map[key] = typeof value === 'string' ? value : JSON.stringify(value)
        }
        setSettings(map)
      }
    } catch {}
  }

  function updateSetting(key: string, value: string) {
    setSettings(prev => ({ ...prev, [key]: value }))
  }

  async function saveSetting(key: string, value: string) {
    setSaving(true)
    try {
      await api.put(`/settings/${key}`, { value })
    } catch {}
    setSaving(false)
  }

  return (
    <div className="flex h-full">
      {/* Sidebar */}
      <nav className="w-60 border-r border-border flex-shrink-0 p-2">
        <h2 className="text-sm font-semibold text-muted-foreground px-3 py-2">Settings</h2>
        {SECTIONS.map(s => (
          <button
            key={s.id}
            onClick={() => setActiveSection(s.id)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 transition-colors ${
              activeSection === s.id
                ? 'bg-accent text-accent-foreground border-l-2 border-primary'
                : 'text-muted-foreground hover:bg-accent/50'
            }`}
          >
            <span>{s.icon}</span>
            {s.label}
          </button>
        ))}
      </nav>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6 max-w-3xl">
        {activeSection === 'broker-zerodha' && (
          <ZerodhaSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
        {activeSection === 'broker-flattrade' && (
          <FlattradeSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
        {activeSection === 'broker-fyers' && (
          <FyersSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
        {activeSection === 'risk' && (
          <RiskSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
        {activeSection === 'trading' && (
          <TradingSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
        {activeSection === 'data' && (
          <DataSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
        {activeSection === 'system' && (
          <SystemSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
        {activeSection === 'appearance' && (
          <AppearanceSettings settings={settings} onUpdate={updateSetting} onSave={saveSetting} saving={saving} />
        )}
      </div>
    </div>
  )
}

interface SectionProps {
  settings: Record<string, string>
  onUpdate: (key: string, value: string) => void
  onSave: (key: string, value: string) => void
  saving: boolean
}

function ZerodhaSettings({ settings, onUpdate, onSave, saving }: SectionProps) {
  const [connStatus, setConnStatus] = useState<{ authenticated: boolean; expiresAt: string | null; userId: string | null } | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [connMessage, setConnMessage] = useState<string | null>(null)
  // Local-only state for sensitive fields — never populated from API
  const [password, setPassword] = useState('')
  const [totpSecret, setTotpSecret] = useState('')

  useEffect(() => {
    checkStatus()
  }, [])

  async function checkStatus() {
    try {
      const res = await api.get<{ authenticated: boolean; expiresAt: string | null; userId: string | null }>('/broker/zerodha/status')
      setConnStatus(res.data ?? null)
    } catch {
      setConnStatus(null)
    }
  }

  async function handleConnect() {
    setConnecting(true)
    setConnMessage(null)
    try {
      const res = await api.post<{ message: string }>('/broker/zerodha/connect', {})
      if (res.success) {
        setConnMessage(res.data?.message ?? 'Connected')
        await checkStatus()
      } else {
        setConnMessage(res.error?.message ?? 'Connection failed')
      }
    } catch {
      setConnMessage('Failed to connect')
    }
    setConnecting(false)
  }

  async function handleDisconnect() {
    try {
      await api.post('/broker/zerodha/disconnect', {})
      setConnMessage('Disconnected')
      await checkStatus()
    } catch {
      setConnMessage('Failed to disconnect')
    }
  }

  const isConnected = connStatus?.authenticated ?? false
  // Connect is available if user_id exists — backend reads password/totp from DB
  const canConnect = !!settings['zerodha.user_id']

  async function handleSaveCredentials() {
    // Always save user_id from settings state
    await onSave('zerodha.user_id', settings['zerodha.user_id'] ?? '')
    // Only save password/totp if user entered new values (not the masked placeholder)
    if (password) await onSave('zerodha.password', password)
    if (totpSecret) await onSave('zerodha.totp_secret', totpSecret)
    setPassword('')
    setTotpSecret('')
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Zerodha Configuration</h1>
        <p className="text-sm text-muted-foreground mt-1">Market data source via enctoken authentication. Not used for order execution.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Connection Status</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3">
            {isConnected ? (
              <>
                <Badge variant="outline" className="border-green-500 text-green-500">Connected</Badge>
                <span className="text-sm text-muted-foreground">
                  as {connStatus?.userId}{connStatus?.expiresAt ? ` · expires ${new Date(connStatus.expiresAt).toLocaleTimeString()}` : ''}
                </span>
              </>
            ) : (
              <>
                <Badge variant="outline" className="border-yellow-500 text-yellow-500">Not Connected</Badge>
                <span className="text-sm text-muted-foreground">
                  {canConnect ? 'Ready — click Connect' : 'Save credentials first'}
                </span>
              </>
            )}
          </div>
          {connMessage && (
            <p className={`text-xs ${connMessage.includes('fail') || connMessage.includes('Failed') || connMessage.includes('error') ? 'text-red-500' : 'text-green-500'}`}>
              {connMessage}
            </p>
          )}
          <div className="flex gap-2">
            {isConnected ? (
              <Button variant="outline" size="sm" onClick={handleDisconnect}>Disconnect</Button>
            ) : (
              <Button size="sm" onClick={handleConnect} disabled={connecting || !canConnect}>
                {connecting ? 'Connecting...' : 'Connect'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Credentials</CardTitle>
          <CardDescription>Your Zerodha Kite login credentials for market data access. Passwords and secrets are never sent back to the browser.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="zerodha-user-id">User ID</Label>
            <Input
              id="zerodha-user-id"
              placeholder="e.g., AB1234"
              value={settings['zerodha.user_id'] ?? ''}
              onChange={e => onUpdate('zerodha.user_id', e.target.value.toUpperCase())}
            />
            <p className="text-xs text-muted-foreground">Your Zerodha Kite login user ID</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="zerodha-password">Password</Label>
            <Input
              id="zerodha-password"
              type="password"
              placeholder={settings['zerodha.password'] ? 'Saved — enter new value to change' : 'Enter password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="zerodha-totp">TOTP Secret</Label>
            <Input
              id="zerodha-totp"
              type="password"
              placeholder={settings['zerodha.totp_secret'] ? 'Saved — enter new value to change' : 'Base32 encoded TOTP secret'}
              value={totpSecret}
              onChange={e => setTotpSecret(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">The base32 seed from Kite's external TOTP setup (permanent, not the 6-digit code)</p>
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={handleSaveCredentials} disabled={saving}>
              {saving ? 'Saving...' : 'Save Credentials'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function FlattradeSettings({ settings, onUpdate, onSave, saving }: SectionProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Flattrade Configuration</h1>
        <p className="text-sm text-muted-foreground mt-1">Order execution broker via PiConnect API. Free API access.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Connection Status</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="border-yellow-500 text-yellow-500">Not Connected</Badge>
            <span className="text-sm text-muted-foreground">Daily OAuth login required</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">API Configuration</CardTitle>
          <CardDescription>PiConnect API credentials from your Flattrade developer account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ft-client-id">Client ID</Label>
            <Input
              id="ft-client-id"
              placeholder="e.g., FZ00066"
              value={settings['flattrade.client_id'] ?? ''}
              onChange={e => onUpdate('flattrade.client_id', e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="ft-api-key">API Key</Label>
            <Input
              id="ft-api-key"
              placeholder="Your PiConnect API key"
              value={settings['flattrade.api_key'] ?? ''}
              onChange={e => onUpdate('flattrade.api_key', e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="ft-api-secret">API Secret</Label>
            <Input
              id="ft-api-secret"
              type="password"
              placeholder="Your PiConnect API secret"
              value={settings['flattrade.api_secret'] ?? ''}
              onChange={e => onUpdate('flattrade.api_secret', e.target.value)}
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={() => {
              onSave('flattrade.client_id', settings['flattrade.client_id'] ?? '')
              onSave('flattrade.api_key', settings['flattrade.api_key'] ?? '')
              onSave('flattrade.api_secret', settings['flattrade.api_secret'] ?? '')
            }} disabled={saving}>
              {saving ? 'Saving...' : 'Save Configuration'}
            </Button>
            <Button variant="outline">Connect Flattrade</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function FyersSettings({ settings, onSave, saving }: SectionProps) {
  const [token, setToken] = useState('')
  const [validating, setValidating] = useState(false)
  const [validationResult, setValidationResult] = useState<{ ok: boolean; message: string } | null>(null)

  async function handleSave() {
    if (token) await onSave('fyers.token', token)
    setToken('')
    setValidationResult(null)
  }

  async function handleValidate() {
    setValidating(true)
    setValidationResult(null)
    try {
      const res = await api.post<{ message: string; candles?: number }>('/settings/validate-fyers', {})
      if (res.success) {
        setValidationResult({ ok: true, message: res.data?.message || 'Token is valid.' })
      } else {
        setValidationResult({ ok: false, message: res.error?.message || 'Validation failed.' })
      }
    } catch {
      setValidationResult({ ok: false, message: 'Request failed.' })
    } finally {
      setValidating(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Fyers Configuration</h1>
        <p className="text-sm text-muted-foreground mt-1">Alternate historical data source with volume for indices (NIFTY50, BANKNIFTY).</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">API Token</CardTitle>
          <CardDescription>Paste your Fyers JWT token here. Used only for fetching historical data with volume.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fyers-token">Token</Label>
            <Input
              id="fyers-token"
              type="password"
              placeholder={settings['fyers.token'] ? 'Saved — enter new value to change' : 'Paste Fyers JWT token'}
              value={token}
              onChange={e => setToken(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">JWT token from Fyers web session. Copy from browser DevTools network tab.</p>
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={handleSave} disabled={saving || !token}>
              {saving ? 'Saving...' : 'Save Token'}
            </Button>
            <Button variant="outline" onClick={handleValidate} disabled={validating || !settings['fyers.token']}>
              {validating ? 'Validating...' : 'Validate Token'}
            </Button>
          </div>

          {validationResult && (
            <p className={`text-sm ${validationResult.ok ? 'text-green-500' : 'text-red-500'}`}>
              {validationResult.message}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function RiskSettings({ settings, onUpdate, onSave, saving }: SectionProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Risk Management</h1>
        <p className="text-sm text-muted-foreground mt-1">Position sizing, max exposure, and daily loss limits</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Position Limits</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Max Position Size (₹)</Label>
              <Input
                type="number"
                value={settings['risk.max_position_size'] ?? '100000'}
                onChange={e => onUpdate('risk.max_position_size', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Max Open Positions</Label>
              <Input
                type="number"
                value={settings['risk.max_open_positions'] ?? '5'}
                onChange={e => onUpdate('risk.max_open_positions', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Max Daily Loss (₹)</Label>
              <Input
                type="number"
                value={settings['risk.max_daily_loss'] ?? '10000'}
                onChange={e => onUpdate('risk.max_daily_loss', e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Max Per-Trade Risk (%)</Label>
              <Input
                type="number"
                step="0.1"
                value={settings['risk.max_per_trade_risk'] ?? '2'}
                onChange={e => onUpdate('risk.max_per_trade_risk', e.target.value)}
              />
            </div>
          </div>
          <Button onClick={() => {
            onSave('risk.max_position_size', settings['risk.max_position_size'] ?? '100000')
            onSave('risk.max_open_positions', settings['risk.max_open_positions'] ?? '5')
            onSave('risk.max_daily_loss', settings['risk.max_daily_loss'] ?? '10000')
            onSave('risk.max_per_trade_risk', settings['risk.max_per_trade_risk'] ?? '2')
          }} disabled={saving}>
            {saving ? 'Saving...' : 'Save Risk Settings'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

function TradingSettings({ settings, onUpdate, onSave, saving }: SectionProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Trading Preferences</h1>
        <p className="text-sm text-muted-foreground mt-1">Default order parameters and execution settings</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Order Defaults</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Default Product Type</Label>
              <select
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={settings['trading.default_product'] ?? 'MIS'}
                onChange={e => onUpdate('trading.default_product', e.target.value)}
              >
                <option value="MIS">MIS (Intraday)</option>
                <option value="CNC">CNC (Delivery)</option>
                <option value="NRML">NRML (F&O)</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Default Order Type</Label>
              <select
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={settings['trading.default_order_type'] ?? 'MARKET'}
                onChange={e => onUpdate('trading.default_order_type', e.target.value)}
              >
                <option value="MARKET">Market</option>
                <option value="LIMIT">Limit</option>
              </select>
            </div>
          </div>
          <Button onClick={() => {
            onSave('trading.default_product', settings['trading.default_product'] ?? 'MIS')
            onSave('trading.default_order_type', settings['trading.default_order_type'] ?? 'MARKET')
          }} disabled={saving}>
            {saving ? 'Saving...' : 'Save Preferences'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

function DataSettings({ settings, onUpdate, onSave, saving }: SectionProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Data Management</h1>
        <p className="text-sm text-muted-foreground mt-1">Historical data storage and retention settings</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Historical Data</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Auto-fetch daily data</p>
              <p className="text-xs text-muted-foreground">Download new candles after market close</p>
            </div>
            <Switch checked={settings['data.auto_fetch'] === 'true'} onCheckedChange={v => onUpdate('data.auto_fetch', v.toString())} />
          </div>
          <Separator />
          <div className="space-y-2">
            <Label>Data Retention (days)</Label>
            <Input
              type="number"
              value={settings['data.retention_days'] ?? '365'}
              onChange={e => onUpdate('data.retention_days', e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Candle data older than this will be compressed</p>
          </div>
          <Button onClick={() => {
            onSave('data.auto_fetch', settings['data.auto_fetch'] ?? 'true')
            onSave('data.retention_days', settings['data.retention_days'] ?? '365')
          }} disabled={saving}>
            {saving ? 'Saving...' : 'Save Data Settings'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

function SystemSettings({ settings, onUpdate, onSave, saving }: SectionProps) {
  const [migrating, setMigrating] = useState(false)
  const [migrationResult, setMigrationResult] = useState<{ applied: string[]; skipped: string[]; error?: string } | null>(null)

  async function handleRunMigrations() {
    setMigrating(true)
    setMigrationResult(null)
    try {
      const res = await api.post<{ applied: string[]; skipped: string[]; error?: string }>('/settings/run-migrations', {})
      if (res.data) setMigrationResult(res.data)
    } catch (err) {
      setMigrationResult({ applied: [], skipped: [], error: err instanceof Error ? err.message : 'Failed to run migrations' })
    }
    setMigrating(false)
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">System Configuration</h1>
        <p className="text-sm text-muted-foreground mt-1">Server ports, logging, and WebSocket settings</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Database Migrations</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Run pending database schema migrations. Safe to run multiple times — already-applied migrations are skipped.</p>
          <Button onClick={handleRunMigrations} disabled={migrating}>
            {migrating ? 'Running Migrations...' : 'Run Migrations'}
          </Button>
          {migrationResult && (
            <div className="space-y-2 text-sm">
              {migrationResult.error && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded text-red-500">
                  {migrationResult.error}
                </div>
              )}
              {migrationResult.applied.length > 0 && (
                <div className="p-3 bg-green-500/10 border border-green-500/20 rounded text-green-500">
                  <p className="font-medium">Applied {migrationResult.applied.length} migration{migrationResult.applied.length > 1 ? 's' : ''}:</p>
                  <ul className="mt-1 text-xs list-disc list-inside">
                    {migrationResult.applied.map(m => <li key={m}>{m}</li>)}
                  </ul>
                </div>
              )}
              {migrationResult.applied.length === 0 && !migrationResult.error && (
                <div className="p-3 bg-accent/30 rounded text-muted-foreground">
                  All {migrationResult.skipped.length} migrations already applied. Nothing to do.
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Logging</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Log Level</Label>
            <select
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={settings['system.log_level'] ?? 'info'}
              onChange={e => onUpdate('system.log_level', e.target.value)}
            >
              <option value="debug">Debug</option>
              <option value="info">Info</option>
              <option value="warn">Warning</option>
              <option value="error">Error</option>
            </select>
          </div>
          <Button onClick={() => onSave('system.log_level', settings['system.log_level'] ?? 'info')} disabled={saving}>
            {saving ? 'Saving...' : 'Save System Settings'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

function AppearanceSettings({ settings, onUpdate, onSave, saving }: SectionProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Appearance</h1>
        <p className="text-sm text-muted-foreground mt-1">Theme and display preferences</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Theme</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Dark Mode</p>
              <p className="text-xs text-muted-foreground">Use dark theme (recommended for trading)</p>
            </div>
            <Switch checked={(settings['appearance.theme'] ?? 'dark') === 'dark'} onCheckedChange={v => onUpdate('appearance.theme', v ? 'dark' : 'light')} />
          </div>
          <Separator />
          <div className="space-y-2">
            <Label>Number Format</Label>
            <select
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={settings['appearance.number_format'] ?? 'indian'}
              onChange={e => onUpdate('appearance.number_format', e.target.value)}
            >
              <option value="indian">Indian (1,23,456.78)</option>
              <option value="international">International (123,456.78)</option>
            </select>
          </div>
          <Button onClick={() => {
            onSave('appearance.theme', settings['appearance.theme'] ?? 'dark')
            onSave('appearance.number_format', settings['appearance.number_format'] ?? 'indian')
          }} disabled={saving}>
            {saving ? 'Saving...' : 'Save Appearance'}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
