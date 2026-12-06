'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, GraduationCap, XCircle } from 'lucide-react';
import type { ControllerLoginMonitorInfo } from '@/lib/loginMonitor/controllerStatus';

const UNAVAILABLE_TEXT: Record<'disabled' | 'unavailable', string> = {
  disabled: 'Login-Monitor ist nicht konfiguriert.',
  unavailable: 'Login-Monitor ist gerade nicht erreichbar.',
};

function Unavailable({ status }: { status: 'disabled' | 'unavailable' }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <AlertCircle className="w-4 h-4" />
      {UNAVAILABLE_TEXT[status]}
    </p>
  );
}

function YesNo({ value, yes, no }: { value: boolean; yes: string; no: string }) {
  return value ? (
    <span className="flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400">
      <CheckCircle2 className="w-4 h-4" />
      {yes}
    </span>
  ) : (
    <span className="flex items-center gap-1.5 text-sm text-destructive">
      <XCircle className="w-4 h-4" />
      {no}
    </span>
  );
}

/**
 * Roster, S1-Theory-Roster und Moodle-Tests aus dem VATGER Login-Monitor.
 * Lädt für sich, damit ein langsamer Login-Monitor die übrige Seite nicht aufhält.
 */
export function LoginMonitorCard({ cid, rating }: { cid: string; rating: string | null }) {
  const [info, setInfo] = useState<ControllerLoginMonitorInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [showOpen, setShowOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setInfo(null);
    setFailed(false);
    setShowOpen(false);
    fetch(`/api/admin/userinfo/${cid}/login-monitor`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: ControllerLoginMonitorInfo) => !cancelled && setInfo(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [cid]);

  const stations = info?.courses.status === 'live' ? info.courses.stations : [];
  const open = stations.filter((s) => !s.met);
  const passed = stations.filter((s) => s.met);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4" />
          Roster &amp; Moodle-Tests
          {info?.courses.status === 'live' && (
            <Badge variant="secondary">
              {passed.length} bestanden
              {open.length > 0 ? ` · ${open.length} offen` : ''}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>Aus dem VATGER Login-Monitor (canistaffit)</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {failed && <Unavailable status="unavailable" />}

        {!info && !failed && (
          <div className="space-y-2">
            <Skeleton className="h-5 w-64" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}

        {info && (
          <>
            {/* Roster */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Roster</p>
              {info.roster.status === 'live' ? (
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  <YesNo value={info.roster.onRoster} yes="Im Roster" no="Nicht im Roster" />
                  {info.roster.onS1TheoryRoster ? (
                    <span className="flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-400">
                      <AlertCircle className="w-4 h-4" />
                      Theory-only Roster
                      {rating === 'S1'
                        ? ' – nur Stationen mit S1-Theory-Freigabe'
                        : ' (greift nur mit S1-Rating)'}
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">Nicht im Theory-only Roster</span>
                  )}
                </div>
              ) : (
                <Unavailable status={info.roster.status} />
              )}
            </div>

            {/* Moodle-Tests */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Moodle-Tests je Station
              </p>
              {info.courses.status !== 'live' ? (
                <Unavailable status={info.courses.status} />
              ) : stations.length === 0 ? (
                <p className="text-sm text-muted-foreground">Keine Stationen mit Pflichtkursen.</p>
              ) : (
                <>
                  {passed.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {passed.map((s) => (
                        <Badge
                          key={s.station}
                          variant="outline"
                          title={s.courses.join(', ')}
                          className="border-green-300 bg-green-50 text-green-800 dark:border-green-700 dark:bg-green-900 dark:text-green-100"
                        >
                          <CheckCircle2 className="w-3 h-3 mr-1" />
                          {s.station}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Noch keine Station mit bestandenen Pflichtkursen.</p>
                  )}

                  {open.length > 0 && (
                    <div className="space-y-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="px-2 text-muted-foreground"
                        onClick={() => setShowOpen((v) => !v)}
                      >
                        {showOpen ? <ChevronUp className="w-4 h-4 mr-1" /> : <ChevronDown className="w-4 h-4 mr-1" />}
                        Offen ({open.length})
                      </Button>
                      {showOpen && (
                        <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
                          {open.map((s) => (
                            <div
                              key={s.station}
                              className="p-2 rounded border text-sm border-destructive/30 bg-destructive/10 dark:border-destructive/50 dark:bg-destructive/20"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-medium">{s.station}</span>
                                <Badge variant="destructive" className="text-xs">Offen</Badge>
                              </div>
                              {s.courses.length > 0 && (
                                <p className="mt-1 text-xs text-muted-foreground">{s.courses.join(', ')}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
