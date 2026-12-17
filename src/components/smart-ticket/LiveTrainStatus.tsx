import { Loader2, Radio } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { liveTrainStatus, type LiveTrainStatusResponse } from "@/lib/api";

/**
 * Live running status via the backend /live-status endpoint (RailCore).
 * Honest by design: shows UNAVAILABLE when live data is missing, and always
 * labels the source as independent RailCore data, not official IRCTC.
 */
export function LiveTrainStatus() {
  const [train, setTrain] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LiveTrainStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check() {
    const number = train.trim();
    if (!/^\d{4,6}$/.test(number)) {
      setError("Sahi train number daalo, jaise 12951.");
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setResult(await liveTrainStatus(number));
    } catch {
      setResult(null);
      setError("Live status abhi nahi mil raha. Thodi der baad phir try karo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border/60 bg-card p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <Radio className="h-5 w-5 text-indigo-400" />
        Train abhi kahan hai? Live status dekho
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Train number daalo, hum live running status dikhayenge — source aur samay ke saath.
      </p>

      <div className="mt-4 flex gap-2">
        <Input
          value={train}
          onChange={(e) => setTrain(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
          onKeyDown={(e) => {
            if (e.key === "Enter") void check();
          }}
          inputMode="numeric"
          placeholder="Train number, jaise 12951"
          aria-label="Train number"
        />
        <Button type="button" onClick={() => void check()} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Live dekho"}
        </Button>
      </div>

      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

      {result && result.status !== "OK" && (
        <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm">
          <p className="font-medium">Live status: UNAVAILABLE</p>
          <p className="mt-1 text-muted-foreground">
            {result.note ??
              "Live data is unavailable right now. RailCore is an independent source, not official IRCTC data — verify critical details on IRCTC."}
          </p>
        </div>
      )}

      {result && result.status === "OK" && (
        <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm">
          <p className="font-medium">
            {result.train_number}
            {result.train_name ? ` · ${result.train_name}` : ""}
          </p>
          {result.status_text && <p className="mt-1">{result.status_text}</p>}
          {result.current_station_name && (
            <p className="mt-1 text-muted-foreground">
              Abhi: {result.current_station_name}
              {result.current_station_code ? ` (${result.current_station_code})` : ""}
              {result.next_station_code ? ` · Agla station: ${result.next_station_code}` : ""}
            </p>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            Source: RailCore (independent live data, official IRCTC data nahi hai)
            {result.fetched_at
              ? ` · Liya gaya: ${new Date(result.fetched_at).toLocaleString("en-IN")}`
              : ""}
            . Zaroori jaankari IRCTC/NTES par verify karo.
          </p>
        </div>
      )}
    </section>
  );
}
