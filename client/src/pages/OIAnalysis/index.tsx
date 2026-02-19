import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

export default function OIAnalysis() {
  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-4">
        <h1 className="text-xl font-semibold">OI Analysis</h1>
        <Badge variant="outline" className="text-yellow-500 border-yellow-500/30">Coming Soon</Badge>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Option Chain OI Analysis</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              Option chain OI data requires NSE data feed integration
            </p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              The Zerodha enctoken API does not provide option chain open interest data.
              This feature will be available once an NSE data feed is integrated.
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Badge variant="outline" className="text-[10px]">Put-Call Ratio</Badge>
              <Badge variant="outline" className="text-[10px]">Max Pain</Badge>
              <Badge variant="outline" className="text-[10px]">OI Change by Strike</Badge>
              <Badge variant="outline" className="text-[10px]">Buildup Analysis</Badge>
              <Badge variant="outline" className="text-[10px]">Support / Resistance</Badge>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
