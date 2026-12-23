/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from "@/integrations/supabase/client";

/* Solo per l'account demo pubblico.
   1) Una sola volta: toglie i dati di prova creati prima del 24/12/2026.
   2) Riempie ogni sezione con persone inventate e date calcolate da oggi.
   3) Quando l'agenda si svuota, aggiunge nuovi appuntamenti. */
const DEMO_EMAIL = "mariannaolivierodesigner+demo@gmail.com";
const CUTOFF = "2026-12-24T00:00:00+01:00";
const db = supabase as any;

// nome, cognome
const PEOPLE: [string, string][] = [
  ["Giulia", "Ferri"], ["Marco", "Riva"], ["Sara", "Conti"], ["Luca", "Benedetti"],
  ["Elena", "Greco"], ["Paolo", "Villa"], ["Chiara", "Fontana"], ["Davide", "Serra"],
];
// [giorni lavorativi da oggi, ora, minuti]
const UPCOMING: [number, number, number][] = [
  [0, 10, 0], [0, 15, 30], [1, 9, 30], [1, 12, 0], [2, 11, 0], [3, 16, 0], [4, 10, 30], [5, 14, 0],
];
const PAST: [number, number, number][] = [
  [-1, 10, 0], [-2, 15, 0], [-4, 11, 30], [-7, 9, 0], [-12, 16, 30], [-20, 12, 0],
];

const fullName = (i: number) => PEOPLE[i % 8]!.join(" ");
const mail = (i: number) => `${PEOPLE[i % 8]!.join(".").toLowerCase()}@demo.example.com`;
const phone = (i: number) => `+39 000 000 00${String(i + 1).padStart(2, "0")}`;

const closed = (d: Date) =>
  d.getDay() === 0 ||
  ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26"].includes(
    `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
  );

function at(offset: number, hour = 9, minute = 0) {
  const d = new Date();
  while (closed(d)) d.setDate(d.getDate() + 1);
  for (let left = Math.abs(offset); left > 0; ) {
    d.setDate(d.getDate() + Math.sign(offset));
    if (!closed(d)) left--;
  }
  d.setHours(hour, minute, 0, 0);
  return d;
}
const iso = (offset: number, hour = 9, minute = 0) => at(offset, hour, minute).toISOString();
const day = (offset: number) => at(offset, 12).toISOString().slice(0, 10);
const plus = (value: string, minutes: number) =>
  new Date(new Date(value).getTime() + minutes * 60000).toISOString();

async function put(table: string, rows: object[]): Promise<any[]> {
  if (!rows.length) return [];
  const { data, error } = await db.from(table).insert(rows).select();
  if (error) console.warn("Demo, inserimento non riuscito:", table, error.message);
  return data ?? [];
}

async function read(table: string, columns = "id"): Promise<any[]> {
  const { data } = await db.from(table).select(columns);
  return data ?? [];
}

async function wipe(table: string, keepId?: string) {
  let q = db.from(table).delete().lt("created_at", CUTOFF);
  if (keepId) q = q.neq("id", keepId);
  const { error } = await q;
  if (error) console.warn("Demo, pulizia non riuscita:", table, error.message);
}

async function count(table: string, column: string, value: string) {
  const { count: n, error } = await db
    .from(table)
    .select("id", { count: "exact", head: true })
    .like(column, value);
  if (error) throw error;
  return n ?? 0;
}

async function upcomingCount(table: string) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const { count: n, error } = await db
    .from(table)
    .select("id", { count: "exact", head: true })
    .gte("starts_at", from.toISOString())
    .lt("starts_at", new Date(from.getTime() + 7 * 86400000).toISOString());
  if (error) throw error;
  return (n ?? 0) as number;
}

async function dropHolidays() {
  const { data } = await db.from("appointments").select("id, starts_at").gte("starts_at", new Date().toISOString());
  const ids = ((data ?? []) as any[]).filter((a) => closed(new Date(a.starts_at))).map((a) => a.id);
  if (ids.length) await db.from("appointments").delete().in("id", ids);
}

let running: Promise<boolean> | null = null;

export function seedDemo() {
  running ??= (async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user?.email !== DEMO_EMAIL) return false;
    return seed(data.user.id);
  })()
    .catch((e) => {
      console.warn("Dati demo non aggiunti", e);
      return false;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

async function appointments(patients: any[], slots: [number, number, number][], past: boolean) {
  const [services, doctors] = await Promise.all([read("services", "id, duration_min"), read("doctors")]);
  if (!services.length || !doctors.length || !patients.length) return [];
  return put(
    "appointments",
    slots.map(([d, h, m], i) => ({
      patient_id: patients[i % patients.length].id,
      doctor_id: doctors[i % doctors.length].id,
      service_id: services[i % services.length].id,
      starts_at: iso(d, h, m),
      ends_at: plus(iso(d, h, m), services[i % services.length].duration_min),
      patient_note: "Appuntamento dimostrativo.",
      staff_note: "Controllare la cartella prima della visita.",
      status: past ? "completed" : i % 4 === 3 ? "pending" : "confirmed",
    })),
  );
}

async function demoPatients() {
  const { data } = await db.from("profiles").select("id").like("email", "%@demo.example.com");
  return (data ?? []) as any[];
}

async function seed(me: string) {
  // dati demo già presenti: corregge il nome doppio e toglie gli appuntamenti nei festivi
  await db.from("profiles").update({ full_name: "Luca Benedetti", email: "luca.benedetti@demo.example.com" }).eq("email", "luca.moretti@demo.example.com");
  await dropHolidays();
  if ((await count("profiles", "email", "%@demo.example.com")) > 0) {
    if ((await upcomingCount("appointments")) >= 4) return false;
    await appointments(await demoPatients(), UPCOMING, false);
    return true;
  }
  for (const t of ["notifications", "documents", "appointments", "blocked_slots", "contact_messages"]) await wipe(t);
  const { data: own } = await db.from("profiles").select("id").eq("user_id", me).maybeSingle();
  if (own) await wipe("profiles", own.id);
  const patients = await put(
    "profiles",
    PEOPLE.map((_, i) => ({
      full_name: fullName(i),
      email: mail(i),
      phone: phone(i),
      birth_date: `19${70 + i * 3}-0${(i % 8) + 1}-1${i}`,
      allergies: i % 3 === 0 ? ["Penicillina"] : [],
      conditions: i % 4 === 1 ? ["Ipertensione"] : [],
      notes: "Scheda dimostrativa.",
      privacy_consent: true,
      marketing_consent: i % 2 === 0,
      onboarded: true,
    })),
  );
  if (!patients.length) return false;
  const next = await appointments(patients, UPCOMING, false);
  await appointments(patients, PAST, true);
  const kinds = ["referto", "radiografia", "piano", "preventivo"];
  const titles = ["Referto visita", "Radiografia panoramica", "Piano di cura", "Preventivo"];
  await put(
    "documents",
    patients.slice(0, 4).map((p, i) => ({ patient_id: p.id, kind: kinds[i], title: titles[i], issued_on: day(-i - 1) })),
  );
  const doctors = await read("doctors");
  await put(
    "blocked_slots",
    doctors.slice(0, 2).map((d, i) => ({ doctor_id: d.id, reason: i ? "Permesso" : "Ferie", starts_at: iso(8 + i, 9), ends_at: iso(8 + i, 18) })),
  );
  await put(
    "contact_messages",
    [0, 1, 2].map((i) => ({ name: fullName(i + 3), email: mail(i + 3), phone: phone(i + 3), privacy_consent: true, message: ["Vorrei un preventivo per uno sbiancamento.", "Avete posto questa settimana?", "Fate anche ortodonzia per adulti?"][i] })),
  );
  await put(
    "notifications",
    next.slice(0, 3).map((a) => ({ patient_id: a.patient_id, appointment_id: a.id, title: "Appuntamento confermato", body: "Ti aspettiamo in studio.", type: "appointment" })),
  );
  return true;
}
