import { useRef, useState } from "react";
import { API_BASE, resolveStations, smartSearch, type RouteTrain } from "@/lib/api";

// Approximate rail km from PNBE, https://erail.in/train-enquiry/53201
const stops = [
  ["PNBE", "Patna", 0], ["DNR", "Danapur", 10], ["BTA", "Bihta", 27],
  ["ARA", "Ara", 49], ["BEA", "Bihiya", 71], ["DURE", "Dumraon", 101],
  ["BXR", "Buxar", 118],
] as const;

function code(input: string) {
  const name = input.trim().toUpperCase().replace(/\s+(JN\.?|JUNCTION)$/, "");
  return stops.find(([id, label]) => id === name || label.toUpperCase() === name)?.[0]
    ?? (name === "ARRAH" ? "ARA" : name);
}

function candidates(from: string, to: string, limit: number) {
  const start = stops.find(([id]) => id === code(from));
  if (!start) return [];
  return stops.map(([id, name, km]) => ({ id, name, distance: Math.abs(km - start[2]) }))
    .filter(s => s.distance > 0 && s.distance <= limit && s.id !== code(to))
    .sort((a, b) => a.distance - b.distance);
}

type Props = { from: string; to: string; date: string; cls: string };
type Row = { id: string; trains: RouteTrain[] | null };

export function NearbyBoarding({ from, to, date, cls }: Props) {
  const [limit, setLimit] = useState(50);
  const [rows, setRows] = useState<Row[]>([]);
  const previous = useRef(new Map<string, Row>());
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState("");
  const ids = [...new Set(manual.toUpperCase().split(/[,\s]+/).filter(Boolean))];
  const invalid = ids.length > 6 || ids.some(id => !/^[A-Z]{1,5}$/.test(id));
  const options = ids.length ? ids.filter(id => id !== code(to)).slice(0, 6)
    .map(id => ({ id, distance: 0, name: id })) : candidates(from, to, limit);
  const supported = stops.some(([id]) => id === code(from));
  const [message, setMessage] = useState("");
  async function search() {
    if (invalid || !date || date < new Date(Date.now() + 19800000).toISOString().slice(0, 10)) {
      setMessage(invalid ? "1 se 6 station codes daalein." : "Aaj ya aage ki date chunein.");
      return;
    }
    setBusy(true);
    setRows([]);
    setMessage("");
    try {
      const query = code(to);
      let target = query === "NEW DELHI" ? "NDLS" : query;
      if (!stops.some(([id]) => id === target) && target !== "NDLS") {
        const matches = await resolveStations(to.trim());
        const exact = matches.find(s => s.code === query);
        const named = matches.filter(s => s.name?.trim().toUpperCase() === to.trim().toUpperCase());
        target = exact?.code ?? (named.length === 1 ? named[0].code : "");
      }
      if (!target) {
        setMessage("To mein list se exact station chunein, jaise New Delhi (NDLS).");
        return;
      }
      if (ids.includes(target)) {
        setMessage("Destination ko boarding list se hatayein.");
        return;
      }
      const lookup = async ({ id }: { id: string }) => {
        const key = [id, target, date, cls].join(":");
        const saved = previous.current.get(key);
        if (saved) return saved;
        try {
          if (ids.length && !stops.some(([key]) => key === id)) {
            const matches = await resolveStations(id);
            if (!matches.some(m => m.code === id)) return { id, trains: null };
          }
          const data = await smartSearch({ from: id, to: target, journey_date: date,
            class_code: cls === "ALL" ? "SL" : cls });
          if (data.search_summary?.error) return { id, trains: null };
          const trains = (data.direct_trains?.length ? data.direct_trains : data.trains)
            .filter(t => t.board?.code === id && t.train_number && t.alight?.code &&
              (t.category ? t.category === "direct" : !t.has_nearby) &&
              t.alight.code === target);
          if (!trains.length && data.search_summary?.note?.includes("Historical DataMeet")) {
            return { id, trains: null };
          }
          if (trains.length) previous.current.set(key, { id, trains });
          return { id, trains };
        } catch {
          return { id, trains: null };
        }
      };
      const found: Row[] = [];
      for (let offset = 0; offset < options.length; offset += 2) {
        found.push(...await Promise.all(options.slice(offset, offset + 2).map(lookup)));
        setRows([...found]);
      }
    } catch {
      setMessage("Station ka data nahi mila. Dobara try karein.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details open className="mt-4 rounded-xl border border-indigo-400/50 p-3">
      <summary className="cursor-pointer font-semibold">Nearby Station Search</summary>
      <p className="my-2 text-sm">Patna–Buxar route ke 7 stations • Rail ki lagbhag doori. Road se doori alag ho sakti hai.</p>
      <label className="block text-sm font-semibold">Apne boarding station codes se compare karein
        <input value={manual} disabled={busy} maxLength={48} placeholder="Jaise PNBE, DNR, ARA"
          className="my-2 block w-full rounded-lg border bg-background p-3 uppercase"
          onChange={e => { setManual(e.target.value); setRows([]); setMessage(""); }} />
      </label>
      <p className="text-sm">Kisi bhi route ke 1–6 codes daalein. Sirf wahi stations chunein jahan aap pahunch sakte hain. In par distance filter nahi lagta.</p>
      <a className="my-2 block rounded-xl border p-3 text-center font-semibold underline" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Live seats IRCTC par check karein ↗</a>
      <p className="mb-3 text-sm">IRCTC par boarding code, destination, date, class aur quota chunein. Seat check ke liye provider access zaroori hai.</p>
      {!supported && !ids.length ? <p>Automatic distance ke liye Patna–Buxar route ka station chunein, ya upar apne codes daalein.</p> :
        <>
          {!ids.length && <div className="flex flex-wrap gap-2">
            {[10, 25, 50, 100, 120].map(km =>
              <button key={km} type="button" disabled={busy} aria-pressed={km === limit}
                className={km === limit ? "rounded-lg bg-indigo-600 p-2 text-white" : "rounded-lg border p-2"}
                onClick={() => { setLimit(km); setRows([]); }}>{km} km</button>)}
          </div>}
          <p className="my-2 text-sm">Station tak ka samay aur kharcha pehle check karein. Timetable purana ho sakta hai. IRCTC par train aur seat verify karein. Confirmation ki guarantee nahi hai.</p>
          <button type="button" className="w-full rounded-xl bg-indigo-600 p-3 font-semibold text-white disabled:opacity-60"
            disabled={busy || !options.length || !date || !to.trim() || (!ids.length && code(from) === code(to))}
            onClick={() => void search()}>
            {busy ? "Dhoondh rahe hain…" : ids.length ? "Stations compare karein" : "Paas ke stations se trains dekhein"}
          </button>
          <div aria-live="polite" className="mt-2 space-y-2 text-sm">
            {message && <p>{message}</p>}
            {rows.length > 0 && <p className="font-semibold">Sirf purane timetable ke matches. Is date par train chalna, station par rukna aur seat milna verify nahi hua. <a className="underline" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">IRCTC par check karein</a></p>}
            {ids.length > 0 && !options.length && "Boarding aur destination alag chunein."}
            {!ids.length && !options.length && "Is range mein doosra boarding station nahi mila. Range badhayein."}
            {options.map(s => {
              const row = rows.find(r => r.id === s.id);
              return <section key={s.id} className="rounded-lg border p-2">
                <strong>{s.distance ? s.name + " (" + s.id + ") · " + s.distance + " km" : s.id}</strong>
                {row && (!row.trains ? <p>Station code ya timetable verify nahi hua. Thodi der baad dobara try karein.</p> :
                  !row.trains.length ? <p>Schedule mein matching train nahi mili.</p> :
                  row.trains.map((t, i) => <div key={[t.train_number,s.id,t.alight.code,i].join("-")} className="mt-1 border-t pt-1">
                    {t.train_number} {t.train_name} · {s.id} → {t.alight.code}
                    <SeatCheck train={t.train_number} from={s.id} to={t.alight.code} date={date} cls={cls} />
                  </div>))}
              </section>;
            })}
          </div>
        </>}
    </details>
  );
}

function SeatCheck({train,from,to,date,cls}: Props & { train: string }) {
  const [quota,setQuota] = useState("GN");
  const [busy,setBusy] = useState(false);
  const [result,setResult] = useState("");
  async function run() {
    setBusy(true);
    setResult("");
    try {
      const response = await fetch(API_BASE + "/seat-check", {
        method:"POST", headers:{"Content-Type":"application/json"}, cache:"no-store",
        signal:AbortSignal.timeout(22000),
        body:JSON.stringify({train_number:train,from,to,date,class:cls,quota}),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data.as_of || data.source !== "RailCore") {
        setResult(data.status === "RETRY" ? "Thodi der baad dobara try karein ya IRCTC par dekhein." :
          "Seat data verify nahi hua. IRCTC par check karein.");
        return;
      }
      const time = new Date(data.as_of).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
      setResult([data.status, data.count ?? "", "· RailCore ·",time,"IST · Booking se pehle verify karein."].join(" "));
    } catch {
      setResult("Seat data nahi mila. IRCTC par check karein.");
    } finally { setBusy(false); }
  }
  return <details className="my-2">
    <summary className="cursor-pointer font-semibold underline">Seat check · {cls}</summary>
    <p className="my-2">{train} · {from} → {to} · {date} · {cls}</p>
    <label>Quota <select className="rounded border bg-background p-2" disabled={busy}
      value={quota} onChange={e=>{setQuota(e.target.value);setResult("");}}>
      <option value="GN">General</option><option value="TQ">Tatkal</option>
      <option value="LD">Ladies</option><option value="SS">Lower berth / Senior citizen</option>
    </select></label>
    <button type="button" disabled={busy} onClick={()=>void run()} className="m-2 rounded-lg bg-indigo-600 p-2 text-white">
      {busy ? "Checking…" : "RailCore par check karein"}
    </button>
    <p role="status">{result}</p>
    <a className="underline" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Official IRCTC par dekhein ↗</a>
  </details>;
}
