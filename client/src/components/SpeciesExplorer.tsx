import React, { useMemo, useState } from "react";
import { Plus, Search, ShieldAlert, Sprout } from "lucide-react";
import { BIG_SCRUB_SPECIES } from "../data/bigScrubSpecies";
import { LANDFORM_LABELS, STRATUM_META } from "../engine/recommendationEngine";
import type { Landform, Stratum } from "../types";

interface Props {
  activeZoneName?: string;
  onPinToZone?: (speciesId: string) => void;
}

export function SpeciesExplorer({ activeZoneName, onPinToZone }: Props) {
  const [query, setQuery] = useState("");
  const [stratum, setStratum] = useState<string>("all");
  const [landform, setLandform] = useState<string>("all");
  const [onlyThreatened, setOnlyThreatened] = useState(false);
  const [onlyBushFood, setOnlyBushFood] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BIG_SCRUB_SPECIES.filter((sp) => {
      if (stratum !== "all" && sp.stratum !== stratum) return false;
      if (landform !== "all" && !sp.landforms.includes(landform as Landform)) return false;
      if (onlyThreatened && sp.conservationStatus === "Least Concern") return false;
      if (onlyBushFood && !sp.bushFood) return false;
      if (
        q &&
        !`${sp.botanicalName} ${sp.commonName} ${sp.family} ${sp.wildlifeValue} ${sp.plantingNotes} ${sp.bushFood || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [query, stratum, landform, onlyThreatened, onlyBushFood]);

  return (
    <div className="space-y-5">
      <div className="ftf-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Big Scrub Native Flora Database</h2>
            <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
              {BIG_SCRUB_SPECIES.length} authentic Northeast NSW Lowland Subtropical Rainforest species with spacing, aspect, soil, elevation, and conservation profiles.
            </p>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#f5efe3] dark:bg-[#1e3128] text-[#1f3a2e] dark:text-[#a8d8ba]">
            Showing {filtered.length} species
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#7c7669] dark:text-[#84998b] absolute left-3 top-2.5" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search botanical name, common name, koala, fruit-dove…"
              className="ftf-input !pl-9"
            />
          </div>
          <select className="ftf-input" value={stratum} onChange={(e) => setStratum(e.target.value)}>
            <option value="all">All Ecological Strata</option>
            {(Object.keys(STRATUM_META) as Stratum[]).map((k) => (
              <option key={k} value={k}>
                {STRATUM_META[k].label}
              </option>
            ))}
          </select>
          <select className="ftf-input" value={landform} onChange={(e) => setLandform(e.target.value)}>
            <option value="all">All Landforms &amp; Microsites</option>
            {Object.entries(LANDFORM_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-4 text-xs font-medium text-[#1f3a2e] dark:text-[#d5e1d7]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={onlyThreatened} onChange={(e) => setOnlyThreatened(e.target.checked)} className="accent-[#1f3a2e] dark:accent-[#5ea981]" />
            NSW / EPBC Threatened Species Only (High Grant Priority)
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={onlyBushFood} onChange={(e) => setOnlyBushFood(e.target.checked)} className="accent-[#1f3a2e] dark:accent-[#5ea981]" />
            Native Bush Food Species Only
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((sp) => (
          <div key={sp.id} className="ftf-card p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold italic text-[#1f3a2e] dark:text-[#a8d8ba] text-base leading-snug">{sp.botanicalName}</h3>
                  <div className="text-sm font-medium text-[#4c4840] dark:text-[#eef3ec]">
                    {sp.commonName} <span className="text-xs text-[#8a8376] dark:text-[#8fa395]">({sp.family})</span>
                  </div>
                </div>
                {sp.conservationStatus !== "Least Concern" ? (
                  <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-950 dark:text-amber-300 inline-flex items-center gap-0.5">
                    <ShieldAlert className="w-3 h-3" /> {sp.conservationStatus.split(" ")[0]}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded-full text-white font-semibold" style={{ backgroundColor: STRATUM_META[sp.stratum].color }}>
                  {STRATUM_META[sp.stratum].label.split(" (")[0]}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#f5efe3] dark:bg-[#1d2e26] text-[#1f3a2e] dark:text-[#d5e1d7] font-medium">
                  Space: {sp.spacingMinM}–{sp.spacingMaxM} m
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#f5efe3] dark:bg-[#1d2e26] text-[#1f3a2e] dark:text-[#d5e1d7]">
                  {sp.matureHeightM}m H × {sp.matureWidthM}m W
                </span>
              </div>

              <p className="text-xs text-[#4f4b43] dark:text-[#c4cfc5] leading-relaxed">{sp.wildlifeValue}</p>
              {sp.bushFood ? (
                <div className="text-xs font-semibold text-[#ab711f] dark:text-[#e2a94c] flex items-center gap-1">
                  <Sprout className="w-3.5 h-3.5" /> Bush food: {sp.bushFood}
                </div>
              ) : null}
              <p className="text-[11px] text-[#6e6a60] dark:text-[#a6b8ac] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-lg p-2 border border-[#efe7d8] dark:border-[#2a3e34]">{sp.plantingNotes}</p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#f1eadc] dark:border-[#24362d] text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">
              <span>
                Elev: {sp.elevationMinM}–{sp.elevationMaxM}m · Frost: {sp.frost}
              </span>
              {activeZoneName && onPinToZone ? (
                <button
                  type="button"
                  onClick={() => onPinToZone(sp.id)}
                  className="inline-flex items-center gap-1 font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:text-[#c8892f] dark:hover:text-[#e2a94c]"
                >
                  <Plus className="w-3.5 h-3.5" /> Pin to {activeZoneName.slice(0, 14)}
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
