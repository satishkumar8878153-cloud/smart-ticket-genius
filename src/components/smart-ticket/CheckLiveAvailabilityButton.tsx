import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Official IRCTC train search — no undocumented query params. */
export const IRCTC_TRAIN_SEARCH_URL = "https://www.irctc.co.in/nget/train-search";

export type LiveAvailabilityJourney = {
  trainNumber?: string | null;
  trainName?: string | null;
  fromCode?: string | null;
  toCode?: string | null;
  journeyDate?: string | null;
  quota?: string;
  travelClass?: string | null;
};

/** Build clipboard text from available fields only — never invent values. */
export function buildJourneyClipboardText(j: LiveAvailabilityJourney): string {
  const parts: string[] = [];
  const tn = (j.trainNumber || "").trim();
  if (tn) parts.push(tn);

  const name = (j.trainName || "").trim();
  if (name) parts.push(name);

  const from = (j.fromCode || "").trim().toUpperCase();
  const to = (j.toCode || "").trim().toUpperCase();
  if (from && to) parts.push(`${from} → ${to}`);
  else if (from) parts.push(from);
  else if (to) parts.push(to);

  const date = (j.journeyDate || "").trim().slice(0, 10);
  if (date) parts.push(date);

  const cls = (j.travelClass || "").trim().toUpperCase();
  if (cls) parts.push(cls);

  if (j.quota) parts.push("Quota " + j.quota);
  return parts.join(" | ");
}

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function CheckLiveAvailabilityButton({ journey, className, compact = false }: {
  journey: LiveAvailabilityJourney;
  className?: string;
  compact?: boolean;
}) {
  const [quota, setQuota] = useState("GN");
  const [selected, setSelected] = useState("");
  const cls = selected || journey.travelClass || "";
  const text = buildJourneyClipboardText({ ...journey, travelClass: cls, quota });
  const fields = [
    ["Train", journey.trainNumber?.trim()],
    ["Date", journey.journeyDate?.trim().slice(0, 10)],
    ["Boarding", journey.fromCode?.trim().toUpperCase()],
    ["Destination", journey.toCode?.trim().toUpperCase()],
    ["Class", cls],
    ["Quota", quota],
  ] as const;
  const missing = fields.filter(([, value]) => !value || value === "?").map(([label]) => label);
  return (
    <details className={cn("w-full min-w-0 text-sm", compact && "text-xs", className)}>
      <summary className="cursor-pointer py-3 font-semibold underline">Seat check · Indian Railways</summary>
      <p>Official site par details khud bharein. Yahan live seats nahi dikhayi jaati.</p>
      <div className="my-2 flex flex-wrap gap-2">
        <label>Class <select className="min-h-11 rounded border bg-background p-1"
          value={cls} onChange={e => setSelected(e.target.value)}>
          <option value="" disabled>Chunein</option>
          {[...new Set([journey.travelClass, "SL","3A","2A","1A","3E","2S","CC","EC"])].map(c =>
            c && <option key={c} value={c}>{c}</option>)}
        </select></label>
        <label>Quota <select className="min-h-11 rounded border bg-background p-1"
          value={quota} onChange={e => setQuota(e.target.value)}>
          <option value="GN">General</option><option value="TQ">Tatkal</option>
          <option value="LD">Ladies</option><option value="SS">Lower berth</option>
        </select></label>
      </div>
      <p className="mb-1 text-xs">Ek detail copy karne ke liye us par tap karein.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {fields.map(([label, value]) => (
          <button key={label} type="button" disabled={!value || value === "?"}
            aria-label={label + " copy karein " + (value || "")}
            className="min-h-12 min-w-0 rounded-lg border p-2 text-left disabled:opacity-60"
            onClick={async () => {
              if (value && await copyText(value)) toast.success(label + " copy ho gaya");
              else toast.message("Neeche ka text select karke copy karein.");
            }}>
            <span className="block text-xs text-muted-foreground">{label}</span>
            <span className="block break-words font-semibold">{value && value !== "?" ? value : "—"}</span>
          </button>
        ))}
      </div>
      {missing.length > 0 && <p role="status" className="my-2 text-sm">
        {missing.join(", ")} ki detail missing hai. Enquiry se pehle verify karein.
      </p>}
      <p className="mt-2 select-text break-words rounded-lg bg-muted p-2">{text}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={missing.length > 0}
          onClick={async () => {
            if (await copyText(text)) toast.success("Journey details copy ho gayi");
            else toast.message("Upar ka text select karke copy karein.");
          }}>Details copy karein</Button>
        <a href="https://www.indianrail.gov.in/enquiry/SEAT/SeatAvailability.html"
          target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-3 text-white">
          Railway enquiry kholein <ExternalLink className="h-4 w-4" />
        </a>
      </div>
    </details>
  );
}
