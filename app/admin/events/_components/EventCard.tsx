"use client";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Trash2, Edit, Eye, Users, Calendar, MapPin } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Event } from "@/types";
import { useUser } from "@/hooks/useUser";
import { useEventCapabilitiesFor } from "@/hooks/useEventCapabilities";
import { RequiresRight } from "@/components/RequiresRight";
import { cn } from "@/lib/utils";
import { getAvatarColor } from "@/utils/getAvatarColor";

interface Props {
  event: Event;
  onEdit: () => void;
  onDelete: () => void;
  onOpenSignup: (event: Event) => void;
  onCloseSignup: (id: string) => void;
  onpublishRoster: (event: Event) => void;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** So viele Avatare stehen nebeneinander, der Rest wird gezählt */
const MAX_VISIBLE_RESPONSIBLES = 4;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function EventCard({ event, onEdit, onDelete, onOpenSignup, onCloseSignup, onpublishRoster }: Props) {
  const { user } = useUser();
  // Rechte an genau diesem Event – FIR des Events und eigene Verantwortung
  const can = useEventCapabilitiesFor(event);

  const responsibles = event.responsibles ?? [];
  const isOwnResponsibility = responsibles.some((r) => r.cid === user?.cid);
  const visibleResponsibles = responsibles.slice(0, MAX_VISIBLE_RESPONSIBLES);
  const overflowResponsibles = responsibles.length - visibleResponsibles.length;

  const formatZuluRange = useMemo(() => {
    const pad = (n: number) => n.toString().padStart(2, "0");
    const start = new Date(event.startTime);
    const end = new Date(event.endTime);

    return `${pad(start.getUTCDate())} ${MONTHS[start.getUTCMonth()]} ${String(start.getUTCFullYear()).slice(2)} | ${pad(start.getUTCHours())}${pad(start.getUTCMinutes())}z - ${pad(end.getUTCHours())}${pad(end.getUTCMinutes())}z`;
  }, [event.startTime, event.endTime]);

  const formattedDeadline = useMemo(() => {
    if (!event.signupDeadline) return "—";
    const deadline = new Date(event.signupDeadline);
    const localTime = deadline.toLocaleTimeString("de-DE", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const localDate = deadline.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    return `${localDate}, ${localTime}lcl`;
  }, [event.signupDeadline]);

  const statusBadgeConfig = {
    PLANNING: { variant: "outline" as const, label: "Geplant" },
    SIGNUP_OPEN: { variant: "default" as const, label: "Signup offen" },
    SIGNUP_CLOSED: { variant: "secondary" as const, label: "Signup geschlossen" },
    ROSTER_PUBLISHED: { variant: "secondary" as const, label: "Roster published" },
    DRAFT: { variant: "outline" as const, label: "Entwurf" },
    CANCELLED: { variant: "destructive" as const, label: "Abgesagt" },
  };

  const statusConfig = statusBadgeConfig[event.status as keyof typeof statusBadgeConfig] || {
    variant: "secondary" as const,
    label: event.status,
  };

  return (
    <Card
      className={cn(
        "relative rounded-xl shadow-sm hover:shadow-lg transition-all duration-300 hover:border-primary/20",
        isOwnResponsibility && "border-primary/50 bg-primary/3 ring-1 ring-primary/20"
      )}
    >
      <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
        <RequiresRight allowed={can.editDetails} capability="editDetails" className="inline-flex cursor-not-allowed">
          <Button
            size="icon"
            variant="outline"
            onClick={onEdit}
            className="h-8 w-8"
            aria-label="Event bearbeiten"
          >
            <Edit className="w-4 h-4" />
          </Button>
        </RequiresRight>
      </div>

      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-semibold line-clamp-1" title={event.name}>
          {event.name}
        </CardTitle>
        <CardDescription className="flex items-center gap-1 flex-wrap">
          <Calendar className="w-4 h-4" />
          <span>{formatZuluRange}</span>
          {event.airports?.length > 0 && (
            <>
              <span className="mx-1">•</span>
              <MapPin className="w-4 h-4" />
              <span>{Array.isArray(event.airports) ? event.airports.join(", ") : event.airports}</span>
            </>
          )}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Users className="w-4 h-4" />
            <span>
              {event.registrations} Anmeldungen
              {event.status === "PLANNING" && (event.absences ?? 0) > 0 && (
                <span className={`${event.absences! >= 10 && "text-destructive"} font-medium`}> / {event.absences} N/A</span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2 text-muted-foreground pb-2">
            <Calendar className="w-4 h-4" />
            <span>Deadline: {formattedDeadline}</span>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex flex-wrap gap-2">
              <Badge variant={"default"} className="capitalize">
                {event.firCode}
              </Badge>
              <Badge variant={statusConfig.variant} className="capitalize">
                {statusConfig.label}
              </Badge>
            </div>

            {responsibles.length > 0 && (
              <div className="flex items-center -space-x-1.5" title="Verantwortliche">
                {visibleResponsibles.map((r) => (
                  <span
                    key={r.cid}
                    title={r.name}
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-background",
                      getAvatarColor(r.name)
                    )}
                  >
                    {initials(r.name)}
                  </span>
                ))}
                {overflowResponsibles > 0 && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold ring-2 ring-background">
                    +{overflowResponsibles}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap gap-2 justify-between pt-3 border-t">
        <div className="flex flex-wrap gap-2">
          {event.status === "SIGNUP_OPEN" ? (
            <RequiresRight allowed={can.signupPhase} capability="signupPhase" className="inline-flex cursor-not-allowed">
              <Button variant="outline" onClick={() => onCloseSignup(event.id)} size="sm">
                Anmeldung schließen
              </Button>
            </RequiresRight>
          ) : event.status === "SIGNUP_CLOSED" ? (
            <RequiresRight allowed={can.publishRoster} capability="publishRoster" className="inline-flex cursor-not-allowed">
              <Button variant="outline" onClick={() => onpublishRoster(event)} size="sm">
                Roster veröffentlichen
              </Button>
            </RequiresRight>
          ) : event.status === "PLANNING" ? (
            <RequiresRight allowed={can.signupPhase} capability="signupPhase" className="inline-flex cursor-not-allowed">
              <Button variant="outline" onClick={() => onOpenSignup(event)} size="sm">
                Anmeldung öffnen
              </Button>
            </RequiresRight>
          ) : (
            <Button variant="outline" size="sm" disabled>
              Anmeldung öffnen
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href={`/admin/events/${event.id}`}>
              <Eye className="w-4 h-4 mr-1" />
              Verwalten
            </Link>
          </Button>
          <RequiresRight allowed={can.delete} capability="delete" className="inline-flex cursor-not-allowed">
            <Button size="sm" variant="destructive" onClick={onDelete} aria-label="Event löschen">
              <Trash2 className="w-4 h-4" />
            </Button>
          </RequiresRight>
        </div>
      </CardFooter>
    </Card>
  );
}