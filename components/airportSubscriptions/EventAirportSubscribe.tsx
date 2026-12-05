"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAirportSubscriptions } from "@/lib/stores/airportSubscriptionStore";
import AirportSubscriptionsDialog from "./AirportSubscriptionsDialog";

/** Heller Tooltip: der Standard ist so dunkel wie das Banner und ginge darin unter. */
const TOOLTIP_CLASS = "border bg-popover text-popover-foreground shadow-md [&_svg]:!hidden";

/**
 * Dezente Glocke im Event-Banner: die Flughäfen des Events abonnieren, um
 * künftige Events dort nicht zu verpassen. Bei einem Flughafen schaltet ein
 * Klick direkt um, bei mehreren öffnet sich eine kleine Liste – so bleibt es
 * auch bei großen Events mit vielen Flughäfen ein einzelnes Icon.
 */
export default function EventAirportSubscribe({
  airports,
  className,
}: {
  airports: string[];
  className?: string;
}) {
  const { airports: subscribed, load, toggle } = useAirportSubscriptions();
  const [busy, setBusy] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);

  useEffect(() => {
    if (subscribed === null) load();
  }, [subscribed, load]);

  if (airports.length === 0 || subscribed === null) return null;

  const active = airports.filter((a) => subscribed.includes(a));
  const anyActive = active.length > 0;
  const single = airports.length === 1 ? airports[0] : null;

  const run = async (icao: string) => {
    setBusy(icao);
    await toggle(icao);
    setBusy(null);
  };

  const tooltip = single
    ? anyActive
      ? `${single} abonniert – du wirst über neue Events dort benachrichtigt`
      : `Über neue Events an ${single} benachrichtigen`
    : anyActive
      ? `${active.join(", ")} abonniert`
      : "Über neue Events an diesen Flughäfen benachrichtigen";

  const buttonClass = cn(
    "rounded-md bg-secondary-50/15 p-2 text-secondary-50 backdrop-blur-sm transition-colors hover:bg-secondary-50/25 disabled:opacity-60",
    className,
  );
  const icon = anyActive ? <BellRing className="h-4 w-4 fill-current" /> : <Bell className="h-4 w-4" />;

  if (single) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className={buttonClass}
            disabled={busy !== null}
            aria-pressed={anyActive}
            aria-label={tooltip}
            onClick={() => run(single)}
          >
            {icon}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" sideOffset={6} className={TOOLTIP_CLASS}>{tooltip}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <button type="button" className={buttonClass} aria-label={tooltip}>
                {icon}
              </button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom" align="end" sideOffset={6} className={TOOLTIP_CLASS}>{tooltip}</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" className="w-64 p-3">
          <p className="mb-2 text-xs text-muted-foreground">
            Benachrichtigen, wenn hier ein Event in die Anmeldung geht:
          </p>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {airports.map((icao) => (
              <li key={icao} className="flex items-center justify-between rounded-md px-1 py-1">
                <span className="font-mono text-sm font-semibold">{icao}</span>
                <Switch
                  checked={subscribed.includes(icao)}
                  disabled={busy !== null}
                  onCheckedChange={() => run(icao)}
                  aria-label={`${icao} abonnieren`}
                />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-2 w-full text-left text-xs text-muted-foreground underline-offset-2 hover:underline"
            onClick={() => {
              setPopoverOpen(false);
              setDialogOpen(true);
            }}
          >
            Alle meine Flughäfen verwalten …
          </button>
        </PopoverContent>
      </Popover>
      <AirportSubscriptionsDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  );
}
