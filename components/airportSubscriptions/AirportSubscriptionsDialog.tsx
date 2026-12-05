"use client";

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useAirportSubscriptions } from "@/lib/stores/airportSubscriptionStore";

/** Flughäfen abonnieren: Benachrichtigung bei Anmeldestart und vor Anmeldeschluss. */
export default function AirportSubscriptionsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { airports, suggestions, load, save } = useAirportSubscriptions();
  const [input, setInput] = useState("");

  useEffect(() => {
    if (open && airports === null) load();
  }, [open, airports, load]);

  const list = airports ?? [];

  const add = async (raw: string) => {
    const icao = raw.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(icao)) {
      toast.error("Bitte einen ICAO-Code mit 4 Buchstaben eingeben");
      return;
    }
    if (list.includes(icao)) {
      setInput("");
      return;
    }
    if (await save([...list, icao].sort())) setInput("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Meine Flughäfen</DialogTitle>
          <DialogDescription>
            Geht an einem dieser Flughäfen ein Event in die Anmeldung, bekommst du eine Nachricht.
            Kurz vor Anmeldeschluss erinnern wir dich noch einmal, falls du dich weder angemeldet
            noch abgesagt hast.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add(input);
          }}
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            placeholder="ICAO, z. B. EDDM"
            maxLength={4}
            aria-label="ICAO-Code"
          />
          <Button type="submit" disabled={input.length !== 4}>
            <Plus className="mr-1 h-4 w-4" /> Hinzufügen
          </Button>
        </form>

        <div className="flex min-h-8 flex-wrap gap-2">
          {airports === null ? (
            <span className="text-sm text-muted-foreground">Lädt …</span>
          ) : list.length === 0 ? (
            <span className="text-sm text-muted-foreground">Noch keine Flughäfen abonniert.</span>
          ) : (
            list.map((icao) => (
              <Badge key={icao} variant="secondary" className="gap-1 pr-1 text-sm">
                {icao}
                <button
                  type="button"
                  onClick={() => save(list.filter((a) => a !== icao))}
                  className="rounded-sm p-0.5 hover:bg-muted"
                  aria-label={`${icao} entfernen`}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))
          )}
        </div>

        {suggestions.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Aus deinen letzten Anmeldungen:</p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((icao) => (
                <Button key={icao} size="sm" variant="outline" onClick={() => add(icao)}>
                  <Plus className="mr-1 h-3 w-3" /> {icao}
                </Button>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
