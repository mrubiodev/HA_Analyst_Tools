import { releases, appVersion } from '@/lib/release'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
export function ReleaseTab() {
  return <section className="max-w-3xl mx-auto space-y-4" aria-label="Historial de versiones">
    <h1 className="text-2xl font-bold">Historial de versiones</h1>
    <p className="text-sm text-muted-foreground">HA Analyst Tools · versión {appVersion}. Independiente de Home Assistant Core.</p>
    {releases.map(entry => <Card key={entry.version}><CardHeader><CardTitle>{entry.version} · {entry.date}</CardTitle></CardHeader><CardContent><ul className="list-disc pl-5 space-y-2">{entry.items.map(item => <li key={item}>{item}</li>)}</ul></CardContent></Card>)}
  </section>
}
