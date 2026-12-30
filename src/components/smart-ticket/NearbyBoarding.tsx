import { CheckLiveAvailabilityButton } from "./CheckLiveAvailabilityButton";
import { useRef, useState } from "react";
import { resolveStations, smartSearch, type RouteTrain } from "@/lib/api";

// Approximate rail km from PNBE, https://erail.in/train-enquiry/53201
const stops = [
  ["PNBE", "Patna", 0], ["DNR", "Danapur", 10], ["BTA", "Bihta", 27],
  ["ARA", "Ara", 49], ["BEA", "Bihiya", 71], ["DURE", "Dumraon", 101],
  ["BXR", "Buxar", 118],
] as const;

// Boarding choices only. These groups do not imply proximity or train service.
const cities = [
  ["Bengaluru", { SBC: "Bengaluru City", BNC: "Bengaluru Cantt", YPR: "Yesvantpur" }],
  ["Chennai", { MAS: "Chennai Central", MS: "Chennai Egmore" }],
  ["Delhi", { NDLS: "New Delhi", DLI: "Delhi Junction", NZM: "Hazrat Nizamuddin", ANVT: "Anand Vihar Terminal" }],
  ["Hyderabad", { HYB: "Hyderabad Deccan", SC: "Secunderabad Junction", KCG: "Kacheguda" }],
  ["Kolkata", { HWH: "Howrah Junction", SDAH: "Sealdah", KOAA: "Kolkata", SHM: "Shalimar" }],
  ["Lucknow", { LKO: "Lucknow", LJN: "Lucknow Junction" }],
  ["Mumbai", { CSMT: "Mumbai CSMT", LTT: "Lokmanya Tilak Terminus", BDTS: "Bandra Terminus", MMCT: "Mumbai Central" }],
] as const;
const cityNames = new Map<string, string>(cities.flatMap(([, stations]) => Object.entries(stations)));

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
  const namedCityStation = [...cityNames].find(([, label]) =>
    label.toUpperCase() === to.trim().toUpperCase());
  const destinationCode = namedCityStation?.[0] ?? code(to);
  function updateCodes(value: string) {
    setManual(value);
    setRows([]);
    setMessage("");
  }
  const presets = cities.map(([city, stations]) => ({
    city, codes: Object.keys(stations).filter(id => id !== destinationCode),
  }));
  const options = ids.length ? ids.filter(id => id !== destinationCode).slice(0, 6)
    .map(id => ({ id, distance: 0, name: cityNames.get(id) ?? id })) : candidates(from, to, limit);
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
      const query = destinationCode;
      let target = query;
      if (!stops.some(([id]) => id === target) && !cityNames.has(target)) {
        const matches = await resolveStations(to.trim());
        const exact = matches.find(s => s.code === query);
        const named = matches.filter(s => s.name?.trim().toUpperCase() === to.trim().toUpperCase());
        target = exact?.code ?? (named.length === 1 ? named[0].code : "");
      }
      if (!target) {
        setMessage("To mein list se exact station chunein, jaise New Delhi (NDLS).");
        return;
      }
      const origins = options.filter(s => s.id !== target);
      if (ids.includes(target)) {
        setMessage(target + " destination hai. Isko boarding list se hata diya hai.");
        if (origins.length) setManual(ids.filter(id => id !== target).join(", "));
      }
      if (!origins.length) {
        setMessage("Boarding aur destination alag chunein.");
        return;
      }
      const lookup = async ({ id }: { id: string }) => {
        const key = [id, target, date, cls].join(":");
        const saved = previous.current.get(key);
        if (saved) return saved;
        try {
          if (ids.length && !cityNames.has(id) && !stops.some(([key]) => key === id)) {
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
      for (let offset = 0; offset < origins.length; offset += 2) {
        found.push(...await Promise.all(origins.slice(offset, offset + 2).map(lookup)));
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
      <label className="mb-2 block text-sm font-semibold">Boarding city se codes bharein
        <select disabled={busy} value={!manual || presets.some(p => p.codes.join(", ") === manual) ? manual : "custom"}
          className="mt-1 block min-h-12 w-full rounded-lg border bg-background px-3 text-base"
          onChange={e => updateCodes(e.target.value)}>
          <option value="">City chunein / codes hataayein</option>
          {presets.map(({ city, codes }) => {
            return <option key={city} value={codes.join(", ")}>{city} ({codes.length})</option>;
          })}
          {manual && <option hidden disabled value="custom">Apne codes</option>}
        </select>
      </label>
      <p className="mb-2 text-sm">City chunne se neeche ke codes badlenge. Search sirf inhi boarding stations se hogi. List edit kar sakte hain.</p>
      <label className="block text-sm font-semibold">Apne boarding station codes se compare karein
        <input value={manual} disabled={busy} maxLength={48} placeholder="Jaise PNBE, DNR, ARA"
          className="my-2 block w-full rounded-lg border bg-background p-3 uppercase"
          onChange={e => updateCodes(e.target.value)} />
      </label>
      <p className="text-sm">Kisi bhi route ke 1–6 codes daalein. Sirf wahi stations chunein jahan aap pahunch sakte hain. In par distance filter nahi lagta.</p>
      <a className="my-2 block rounded-xl border p-3 text-center font-semibold underline" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Live seats IRCTC par check karein ↗</a>
      <p className="mb-3 text-sm">IRCTC par boarding code, destination, date, class aur quota chunein. Har match ke neeche seat check kholein.</p>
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
                <strong>{s.distance ? s.name + " (" + s.id + ") · " + s.distance + " km" : cityNames.has(s.id) ? s.name + " (" + s.id + ")" : s.id}</strong>
                {row && (!row.trains ? <p>Station code ya timetable verify nahi hua. Thodi der baad dobara try karein.</p> :
                  !row.trains.length ? <p>Schedule mein matching train nahi mili.</p> :
                  row.trains.map((t, i) => <div key={[t.train_number,s.id,t.alight.code,i].join("-")} className="mt-1 border-t pt-1">
                    {t.train_number} {t.train_name} · {s.id} → {t.alight.code}
                    <CheckLiveAvailabilityButton journey={{
                      trainNumber: t.train_number, trainName: t.train_name,
                      fromCode: t.board.code, toCode: t.alight.code, journeyDate: date, travelClass: cls,
                    }} />
                  </div>))}
              </section>;
            })}
          </div>
        </>}
    </details>
  );
}
