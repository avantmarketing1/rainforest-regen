import React, { useState } from "react";
import { AlertTriangle, RotateCcw, ShieldAlert, Sprout, Trash2, X } from "lucide-react";
import {
  CANOPY_LABELS,
  DENSITY_GRID_M,
  GOAL_LABELS,
  LANDFORM_LABELS,
  SOIL_LABELS,
  STRATUM_META,
} from "../engine/recommendationEngine";
import type { Aspect, CanopyCondition, DensityPreset, Landform, ProjectGoal, RegenZone, SoilType, ZonePlan } from "../types";

interface Props {
  zone: RegenZone;
  plan: ZonePlan;
  onChange: (updated: RegenZone) => void;
  onDelete: (id: string) => void;
}

const ASPECTS: Aspect[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW", "flat"];

export function ZonePlanPanel({ zone, plan, onChange, onDelete }: Props) {
  const [section, setSection] = useState<"site" | "spacing" | "species">("site");

  const setQty = (speciesId: string, qty: number) => {
    const next = { ...(zone.qtyOverrides ?? {}), [speciesId]: Math.max(0, qty) };
    onChange({ ...zone, qtyOverrides: next });
  };

  const excludeSpecies = (speciesId: string) => {
    const set = new Set(zone.excludedSpeciesIds ?? []);
    set.add(speciesId);
    onChange({ ...zone, excludedSpeciesIds: Array.from(set) });
  };

  const resetCustomisations = () => {
    onChange({ ...zone, excludedSpeciesIds: [], lockedSpeciesIds: [], qtyOverrides: {} });
  };

  const hasCustom =
    (zone.excludedSpeciesIds?.length ?? 0) > 0 ||
    (zone.lockedSpeciesIds?.length ?? 0) > 0 ||
    Object.keys(zone.qtyOverrides ?? {}).length > 0;

  return (
    <div className="ftf-card p-4 md:p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1">
          <input
            value={zone.name}
            onChange={(e) => onChange({ ...zone, name: e.target.value })}
            className="font-display font-semibold text-lg text-[#1f3a2e] dark:text-[#eef3ec] bg-transparent border-b border-transparent hover:border-[#d5cab4] dark:hover:border-[#344d40] focus:border-[#1f3a2e] dark:focus:border-[#5ea981] focus:outline-none w-full"
          />
          <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] mt-0.5 flex flex-wrap gap-x-3">
            <span>
              <strong>{(zone.areaM2 / 10000).toFixed(2)} ha</strong> ({zone.areaM2.toLocaleString()} m²)
            </span>
            <span>
              <strong>{plan.totalStems.toLocaleString()}</strong> stems @ {plan.gridSpacingM} m
            </span>
            <span className="text-[#c8892f] dark:text-[#e2a94c] font-semibold">Est. ${Math.round(plan.estTotalAud).toLocaleString()} AUD</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (confirm(`Remove zone "${zone.name}"?`)) onDelete(zone.id);
          }}
          className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400 p-1.5"
          title="Delete zone"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 gap-1 bg-[#f5efe3] dark:bg-[#1a2821] p-1 rounded-xl text-xs font-semibold">
        {(
          [
            ["site", "Site Ecology"],
            ["spacing", "Strata & Spacing"],
            ["species", `Species (${plan.allocations.length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSection(k)}
            className={`py-1.5 rounded-lg transition ${section === k ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white" : "text-[#4c4840] dark:text-[#9eb0a3]"}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {section === "site" ? (
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Landform / Position</label>
              <select
                className="ftf-input !text-xs"
                value={zone.landform}
                onChange={(e) => onChange({ ...zone, landform: e.target.value as Landform })}
              >
                {Object.entries(LANDFORM_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Soil Type</label>
              <select
                className="ftf-input !text-xs"
                value={zone.soil}
                onChange={(e) => onChange({ ...zone, soil: e.target.value as SoilType })}
              >
                {Object.entries(SOIL_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Aspect</label>
              <select
                className="ftf-input !text-xs"
                value={zone.aspect}
                onChange={(e) => onChange({ ...zone, aspect: e.target.value as Aspect })}
              >
                {ASPECTS.map((a) => (
                  <option key={a} value={a}>
                    {a === "flat" ? "Flat / All-Aspect" : `${a} Facing`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Elevation (m ASL · Auto-fetched)</label>
              <input
                type="number"
                className="ftf-input !text-xs"
                value={zone.elevationM}
                onChange={(e) => onChange({ ...zone, elevationM: Math.max(0, Number(e.target.value || 0)) })}
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Existing Canopy / Weed Condition</label>
            <select
              className="ftf-input !text-xs"
              value={zone.canopyCondition}
              onChange={(e) => onChange({ ...zone, canopyCondition: e.target.value as CanopyCondition })}
            >
              {Object.entries(CANOPY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Regeneration Goal</label>
            <select
              className="ftf-input !text-xs"
              value={zone.goal}
              onChange={(e) => onChange({ ...zone, goal: e.target.value as ProjectGoal })}
            >
              {Object.entries(GOAL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Planting Spacing Density</label>
            <select
              className="ftf-input !text-xs"
              value={zone.densityPreset}
              onChange={(e) => onChange({ ...zone, densityPreset: e.target.value as DensityPreset })}
            >
              {Object.entries(DENSITY_GRID_M).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label} — {v.stemsPerHa.toLocaleString()} stems/ha
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#7c7669] dark:text-[#8fa395] mt-1">{DENSITY_GRID_M[zone.densityPreset].desc}</p>
          </div>

          <div className="flex flex-wrap gap-4 pt-1 text-[#22211d] dark:text-[#d5e1d7]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={zone.frostProne}
                onChange={(e) => onChange({ ...zone, frostProne: e.target.checked })}
                className="accent-[#1f3a2e] dark:accent-[#5ea981]"
              />
              <span>Frost-prone valley / pocket</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={zone.excludeHighMyrtleRust}
                onChange={(e) => onChange({ ...zone, excludeHighMyrtleRust: e.target.checked })}
                className="accent-[#1f3a2e] dark:accent-[#5ea981]"
              />
              <span>Exclude High Myrtle Rust risk</span>
            </label>
          </div>
        </div>
      ) : null}

      {section === "spacing" ? (
        <div className="space-y-3">
          {/* Visual Strata Bar */}
          <div className="w-full h-3.5 rounded-full overflow-hidden flex bg-[#efe7d8] dark:bg-[#1a2821]">
            {plan.strataBreakdown.map((r) => (
              <div
                key={r.stratum}
                style={{ width: `${r.targetPct}%`, backgroundColor: STRATUM_META[r.stratum].color }}
                title={`${r.label}: ${r.targetPct}% (${r.stems} stems)`}
              />
            ))}
          </div>

          <div className="space-y-2">
            {plan.strataBreakdown.map((r) => (
              <div key={r.stratum} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: STRATUM_META[r.stratum].color }} />
                    {r.label}
                  </span>
                  <span className="font-mono-code font-bold text-[#c8892f] dark:text-[#e2a94c]">
                    {r.stems} stems ({r.targetPct}%)
                  </span>
                </div>
                <div className="text-[11px] font-medium text-[#1f3a2e] dark:text-[#b6d6c1]">Spacing: {r.centreSpacingM}</div>
                <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">{r.role}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {section === "species" ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#6e6a60] dark:text-[#9eb0a3]">
              Programmatically ranked for <strong>{LANDFORM_LABELS[zone.landform]}</strong>
            </span>
            {hasCustom ? (
              <button onClick={resetCustomisations} className="text-[#c8892f] dark:text-[#e2a94c] font-semibold inline-flex items-center gap-1 hover:underline">
                <RotateCcw className="w-3 h-3" /> Reset auto mix
              </button>
            ) : null}
          </div>

          <div className="max-h-[420px] overflow-y-auto pr-1 space-y-2">
            {plan.allocations.map((a) => (
              <div key={a.species.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-2.5 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold italic text-[#1f3a2e] dark:text-[#a8d8ba]">{a.species.botanicalName}</span>
                      {a.species.conservationStatus !== "Least Concern" ? (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 inline-flex items-center gap-0.5">
                          <ShieldAlert className="w-2.5 h-2.5" /> {a.species.conservationStatus.split(" ")[0]}
                        </span>
                      ) : null}
                      {a.species.myrtleRustRisk === "moderate" ? (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-orange-100 dark:bg-orange-500/20 text-orange-900 dark:text-orange-300 inline-flex items-center gap-0.5">
                          <AlertTriangle className="w-2.5 h-2.5" /> Myrtle Rust: Mod
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[#5e5a52] dark:text-[#c4cfc5]">
                      {a.species.commonName} · {STRATUM_META[a.species.stratum].label.split(" (")[0]} · Space {a.recommendedSpacingM}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min="0"
                      className="w-16 rounded-lg border border-[#d5cab4] dark:border-[#30473c] bg-white dark:bg-[#141f1a] px-2 py-1 text-right font-bold text-[#1f3a2e] dark:text-[#eef3ec]"
                      value={a.quantity}
                      onChange={(e) => setQty(a.species.id, Number(e.target.value || 0))}
                    />
                    <button
                      type="button"
                      onClick={() => excludeSpecies(a.species.id)}
                      className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400 p-0.5"
                      title="Exclude from this zone"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {a.reasons.length > 0 ? (
                  <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1">
                    <Sprout className="w-3 h-3 text-[#6b8e5a] dark:text-[#7ec39a] shrink-0" />
                    <span>{a.reasons.join(" · ")}</span>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
