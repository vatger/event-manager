import { create } from "zustand";
import { toast } from "sonner";

type State = {
  airports: string[] | null; // null = noch nicht geladen
  suggestions: string[];
  loading: boolean;
  load: () => Promise<void>;
  save: (airports: string[]) => Promise<boolean>;
  toggle: (icao: string) => Promise<boolean>;
};

/** Gemeinsamer Stand für Benachrichtigungs-Menü und Event-Seite. */
export const useAirportSubscriptions = create<State>((set, get) => ({
  airports: null,
  suggestions: [],
  loading: false,
  load: async () => {
    if (get().loading) return;
    set({ loading: true });
    try {
      const res = await fetch("/api/user/airport-subscriptions");
      if (!res.ok) throw new Error();
      const data = await res.json();
      set({ airports: data.airports ?? [], suggestions: data.suggestions ?? [] });
    } catch {
      toast.error("Flughafen-Abos konnten nicht geladen werden");
    } finally {
      set({ loading: false });
    }
  },
  save: async (airports) => {
    const previous = get().airports;
    set({ airports, suggestions: get().suggestions.filter((s) => !airports.includes(s)) });
    try {
      const res = await fetch("/api/user/airport-subscriptions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ airports }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error);
      set({ airports: data.airports });
      return true;
    } catch (e) {
      set({ airports: previous });
      toast.error(e instanceof Error && e.message ? e.message : "Speichern fehlgeschlagen");
      return false;
    }
  },
  toggle: async (icao) => {
    const current = get().airports ?? [];
    const next = current.includes(icao) ? current.filter((a) => a !== icao) : [...current, icao].sort();
    return get().save(next);
  },
}));
