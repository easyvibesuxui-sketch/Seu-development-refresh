"use client";

/*
 * An apartment's plan in 2D for assistant G, drawn from the same plan geometry as the 3D model:
 * for the phone when the device cannot draw the 3D scene, and for the printable floor-plan sheet.
 */

import { CONDITION, OFFICE, ROOM, STATUS, VIEW, blockById, handoverText, unitPlan, bedroomsText, type Lang, type Unit } from "./data";
import s from "./g.module.css";

export function PlanSvg({ u, lang, big = false }: { u: Unit; lang: Lang; big?: boolean }) {
  const b = blockById(u.block)!;
  const pl = unitPlan(u, b.floors);
  const x0 = pl.rect.x0;
  const z0 = Math.min(pl.rect.z0, pl.balcony.z0);
  const w = pl.rect.x1 - x0;
  const h = Math.max(pl.rect.z1, pl.balcony.z1) - z0;
  // Draw north up: the plan's z already grows southwards.
  const pad = 0.6;
  const vb = `${x0 - pad} ${z0 - pad} ${w + pad * 2} ${h + pad * 2}`;
  const m2 = lang === "ka" ? "მ²" : "m²";
  const fs = big ? 0.42 : 0.5;
  return (
    <svg className={big ? s.planBig : s.plan} viewBox={vb} role="img" aria-label={lang === "ka" ? `ბინა ${u.number}-ის გეგმა` : `Plan of apartment ${u.number}`}>
      <rect x={pl.balcony.x0} y={pl.balcony.z0} width={pl.balcony.x1 - pl.balcony.x0} height={pl.balcony.z1 - pl.balcony.z0} fill="#eef3ee" stroke="#9aa49c" strokeWidth={0.06} strokeDasharray="0.2 0.12" />
      {pl.rooms.map((r, i) => (
        <g key={i}>
          <rect x={r.rect.x0} y={r.rect.z0} width={r.rect.x1 - r.rect.x0} height={r.rect.z1 - r.rect.z0} fill={r.kind === "living" || r.kind === "kitchen" ? "#faf6ef" : r.kind === "bedroom" ? "#f4f0ea" : "#eceae6"} stroke="#3a3f3c" strokeWidth={0.08} />
          {r.windows.map((o, j) => {
            const along = o.side === "N" || o.side === "S";
            const fx = o.side === "E" ? r.rect.x1 : o.side === "W" ? r.rect.x0 : 0;
            const fz = o.side === "N" ? r.rect.z0 : o.side === "S" ? r.rect.z1 : 0;
            return along ? (
              <line key={j} x1={o.c - o.w / 2} x2={o.c + o.w / 2} y1={fz} y2={fz} stroke="#7fb3c9" strokeWidth={0.22} />
            ) : (
              <line key={j} x1={fx} x2={fx} y1={o.c - o.w / 2} y2={o.c + o.w / 2} stroke="#7fb3c9" strokeWidth={0.22} />
            );
          })}
          <text x={(r.rect.x0 + r.rect.x1) / 2} y={(r.rect.z0 + r.rect.z1) / 2} fontSize={fs} textAnchor="middle" fill="#1d2321">
            <tspan x={(r.rect.x0 + r.rect.x1) / 2}>{r.rect.x1 - r.rect.x0 > 1.6 ? ROOM[r.kind][lang] : ""}</tspan>
            <tspan x={(r.rect.x0 + r.rect.x1) / 2} dy={fs * 1.2}>
              {r.area.toFixed(1)} {m2}
            </tspan>
          </text>
        </g>
      ))}
      <text x={(pl.balcony.x0 + pl.balcony.x1) / 2} y={(pl.balcony.z0 + pl.balcony.z1) / 2 + fs * 0.35} fontSize={fs * 0.9} textAnchor="middle" fill="#56605a">
        {ROOM.balcony[lang]}
      </text>
      <g transform={`translate(${x0 + w + pad * 0.2} ${z0 + 0.2})`}>
        <text fontSize={fs} textAnchor="end" fill="#56605a" x={0} y={fs}>
          N ↑
        </text>
      </g>
    </svg>
  );
}

/** The printable floor-plan sheet ("Floor plan PDF": the browser saves it as a PDF). */
export function PrintSheet({ u, lang }: { u: Unit; lang: Lang }) {
  const b = blockById(u.block)!;
  const m2 = lang === "ka" ? "მ²" : "m²";
  return (
    <div className={s.print} lang={lang}>
      <header>
        <strong>SEU Development</strong>
        <span>{lang === "ka" ? "SEU ვარკეთილი" : "SEU Varketili"}</span>
      </header>
      <h1>{lang === "ka" ? `ბინა ${u.number}` : `Apartment ${u.number}`}</h1>
      <p>
        {lang === "ka" ? `ბლოკი ${b.n} · სართული ${u.floor} · ${bedroomsText(u.bedrooms, lang)} · ${STATUS[u.status].ka}` : `Block ${b.n} · floor ${u.floor} · ${bedroomsText(u.bedrooms, lang)} · ${STATUS[u.status].en}`}
      </p>
      <PlanSvg u={u} lang={lang} big />
      <table>
        <tbody>
          <tr>
            <th>{lang === "ka" ? "საერთო ფართი" : "Total area"}</th>
            <td>
              {u.totalArea} {m2}
            </td>
          </tr>
          <tr>
            <th>{lang === "ka" ? "საცხოვრებელი" : "Living area"}</th>
            <td>
              {u.livingArea} {m2}
            </td>
          </tr>
          {u.rooms.map((r, i) => (
            <tr key={i}>
              <th>{ROOM[r.kind][lang]}</th>
              <td>
                {r.area.toFixed(1)} {m2}
              </td>
            </tr>
          ))}
          <tr>
            <th>{lang === "ka" ? "ხედები" : "Views"}</th>
            <td>{u.views.map((v) => VIEW[v][lang]).join(", ")}</td>
          </tr>
          <tr>
            <th>{lang === "ka" ? "ჩაბარება" : "Handover"}</th>
            <td>{handoverText(b, lang)}</td>
          </tr>
          <tr>
            <th>{lang === "ka" ? "მდგომარეობა" : "Condition"}</th>
            <td>{CONDITION[lang]}</td>
          </tr>
        </tbody>
      </table>
      <footer>
        {OFFICE.address[lang]} · {OFFICE.phone} · {OFFICE.email}
        <br />
        {lang === "ka" ? "ბინების ნომრები და გეგმები სანიმუშოა; ზუსტ ინფორმაციას კონსულტანტი მოგაწვდით." : "Apartment numbers and layouts are sample data; a consultant will confirm the details."}
      </footer>
    </div>
  );
}
