import { BIG_SCRUB_SPECIES } from "../data/bigScrubSpecies";
import type {
  BigScrubSpecies,
  ConsolidatedNurseryItem,
  DensityPreset,
  ProjectSummary,
  RegenProject,
  RegenZone,
  SpeciesAllocation,
  StrataSpacingRow,
  Stratum,
  ZonePlan,
} from "../types";

export const DENSITY_GRID_M: Record<DensityPreset, { spacingM: number; label: string; stemsPerHa: number; desc: string }> = {
  high_1_5m: {
    spacingM: 1.5,
    label: "High Density (1.5 m grid)",
    stemsPerHa: 4444,
    desc: "Fastest canopy closure (2–3 yrs) — Big Scrub Landcare gold standard for suppressing kikuyu & weeds.",
  },
  standard_1_8m: {
    spacingM: 1.8,
    label: "Standard Big Scrub (1.8 m grid)",
    stemsPerHa: 3086,
    desc: "Balanced commercial & grant reconstruction density across Northern Rivers NSW.",
  },
  broadacre_2_2m: {
    spacingM: 2.2,
    label: "Broadacre / Corridor (2.2 m grid)",
    stemsPerHa: 2066,
    desc: "Cost-effective wildlife corridors & broadacre paddocks with follow-up maintenance.",
  },
  enrichment_3_0m: {
    spacingM: 3.0,
    label: "Understorey Enrichment (3.0 m grid)",
    stemsPerHa: 1111,
    desc: "Infill planting beneath Camphor Laurel assisted regen or existing remnant canopy.",
  },
};

export const STRATUM_META: Record<
  Stratum,
  { label: string; role: string; defaultCentreM: string; color: string; order: number }
> = {
  emergent: {
    label: "Emergent Giants (28–45 m)",
    role: "Skyline structure, keystone figs & long-term microclimate anchors",
    defaultCentreM: "9.0 – 14.0 m",
    color: "#15281f",
    order: 1,
  },
  canopy: {
    label: "Upper Canopy (20–35 m)",
    role: "Primary closed rainforest ceiling & frugivore/nectar food web",
    defaultCentreM: "4.5 – 7.5 m",
    color: "#1f3a2e",
    order: 2,
  },
  subcanopy: {
    label: "Subcanopy & Mid-Storey (10–20 m)",
    role: "Mid-layer shade density, endemic Proteaceae & threatened species",
    defaultCentreM: "3.0 – 4.5 m",
    color: "#2f5d47",
    order: 3,
  },
  pioneer: {
    label: "Fast Pioneers & Nurse Trees (6–16 m)",
    role: "Rapid canopy closure, frost/wind shelter, nitrogen fixation & weed suppression",
    defaultCentreM: "1.5 – 2.5 m",
    color: "#6b8e5a",
    order: 4,
  },
  shrub: {
    label: "Understorey Shrubs (2–6 m)",
    role: "Small-bird refuge, native bush foods & lower light capture",
    defaultCentreM: "1.5 – 2.2 m",
    color: "#c8892f",
    order: 5,
  },
  palm_fern: {
    label: "Palms & Tree Ferns (3–20 m)",
    role: "Moist gully architecture, frog shelter & pigeon berry crops",
    defaultCentreM: "2.0 – 3.5 m",
    color: "#4d7c6f",
    order: 6,
  },
  groundcover_sedge: {
    label: "Groundcovers & Bank Sedges (0.3–1.5 m)",
    role: "Creek bank erosion binding, runoff filtration & grass suppression",
    defaultCentreM: "0.6 – 1.0 m",
    color: "#9a7b4f",
    order: 7,
  },
  vine: {
    label: "Rainforest Vines & Climbers",
    role: "Vertical connectivity & Richmond Birdwing Butterfly host plants",
    defaultCentreM: "4.0 – 8.0 m (at host trees)",
    color: "#7c5877",
    order: 8,
  },
};

export const LANDFORM_LABELS: Record<RegenZone["landform"], string> = {
  riparian: "Riparian / Creek Bank",
  floodplain: "Floodplain / Alluvial Flat",
  sheltered_gully: "Sheltered Gully / Footslope",
  mid_slope: "Mid-Slope",
  exposed_ridge: "Exposed Ridge / Hilltop",
  waterlogged: "Waterlogged / Seep / Swamp",
  forest_edge: "Forest Edge / Remnant Buffer",
};

export const SOIL_LABELS: Record<RegenZone["soil"], string> = {
  krasnozem_basalt: "Krasnozem (Red Basalt Volcanic)",
  chocolate_basalt: "Chocolate Basalt / Clay Loam",
  alluvial_loam: "Alluvial Loam (Creek Flats)",
  duplex_clay: "Podzolic / Duplex Clay",
  sandy_coastal: "Sandy / Coastal Loam",
  waterlogged_gley: "Heavy Waterlogged Clay / Gley",
};

export const CANOPY_LABELS: Record<RegenZone["canopyCondition"], string> = {
  open_pasture: "Open Pasture / Paddock (0% canopy)",
  camphor_assisted: "Camphor Laurel / Privet Assisted Regen",
  scattered_trees: "Scattered Paddock Trees (10–30%)",
  weedy_edge: "Weedy Edge / Lantana Buffer",
  remnant_enrichment: "Remnant Understorey Enrichment",
};

export const GOAL_LABELS: Record<RegenZone["goal"], string> = {
  big_scrub_reconstruction: "Big Scrub Rainforest Reconstruction",
  riparian_stabilisation: "Riparian Bank Stabilisation & Water Quality",
  wildlife_corridor: "Wildlife & Koala / Birdwing Corridor",
  grant_biodiversity: "Grant / Threatened TEC Biodiversity",
  bush_food_agroforestry: "Native Bush Food + Rainforest Mix",
  fast_weed_suppression: "Rapid Canopy Closure (Weed Suppression)",
};

/** Compute spherical polygon area (m²) and perimeter (m) from [lat, lng] coordinates. */
export function computePolygonMetrics(coords: Array<[number, number]>): {
  areaM2: number;
  perimeterM: number;
  centroid: [number, number];
} {
  if (coords.length < 3) {
    const c = coords[0] ?? [-28.765, 153.285];
    return { areaM2: 0, perimeterM: 0, centroid: c };
  }
  const R = 6378137;
  const toRad = (d: number) => (d * Math.PI) / 180;
  let area = 0;
  let perimeter = 0;
  let sumLat = 0;
  let sumLng = 0;

  for (let i = 0; i < coords.length; i++) {
    const [lat1, lng1] = coords[i];
    const [lat2, lng2] = coords[(i + 1) % coords.length];
    sumLat += lat1;
    sumLng += lng1;

    // Spherical excess approximation for polygon area
    area += toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));

    // Haversine segment length
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    perimeter += 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  return {
    areaM2: Math.max(10, Math.round(Math.abs((area * R * R) / 2))),
    perimeterM: Math.round(perimeter),
    centroid: [
      Number((sumLat / coords.length).toFixed(6)),
      Number((sumLng / coords.length).toFixed(6)),
    ],
  };
}

/** Determine programmatic strata percentage mix from landform, canopy condition, and project goal. */
function computeStrataTargets(zone: RegenZone): Record<Stratum, number> {
  // Base Big Scrub reconstruction mix (Open Pasture = pioneer heavy for rapid shade)
  const mix: Record<Stratum, number> = {
    emergent: 5,
    canopy: 20,
    subcanopy: 20,
    pioneer: 38,
    shrub: 10,
    palm_fern: 3,
    groundcover_sedge: 3,
    vine: 1,
  };

  // Adjust for existing canopy cover
  if (zone.canopyCondition === "camphor_assisted" || zone.canopyCondition === "remnant_enrichment") {
    mix.pioneer = 10;
    mix.canopy = 26;
    mix.subcanopy = 30;
    mix.shrub = 16;
    mix.palm_fern = 8;
    mix.groundcover_sedge = 5;
    mix.emergent = 3;
    mix.vine = 2;
  } else if (zone.canopyCondition === "scattered_trees") {
    mix.pioneer = 30;
    mix.canopy = 22;
    mix.subcanopy = 22;
    mix.shrub = 12;
    mix.palm_fern = 5;
    mix.groundcover_sedge = 4;
    mix.emergent = 4;
    mix.vine = 1;
  }

  // Adjust for landform
  if (zone.landform === "riparian") {
    mix.groundcover_sedge = Math.max(mix.groundcover_sedge, 22);
    mix.pioneer = Math.min(mix.pioneer, 25);
    mix.canopy = 20;
    mix.subcanopy = 16;
    mix.palm_fern = 7;
    mix.shrub = 6;
    mix.emergent = 3;
    mix.vine = 1;
  } else if (zone.landform === "waterlogged") {
    mix.groundcover_sedge = 28;
    mix.canopy = 22;
    mix.pioneer = 24;
    mix.palm_fern = 12;
    mix.subcanopy = 8;
    mix.shrub = 6;
    mix.emergent = 0;
    mix.vine = 0;
  } else if (zone.landform === "exposed_ridge") {
    mix.pioneer = Math.max(mix.pioneer, 42);
    mix.emergent = 8;
    mix.canopy = 20;
    mix.subcanopy = 14;
    mix.shrub = 10;
    mix.groundcover_sedge = 5;
    mix.palm_fern = 0;
    mix.vine = 1;
  } else if (zone.landform === "sheltered_gully") {
    mix.palm_fern = Math.max(mix.palm_fern, 9);
    mix.subcanopy = Math.max(mix.subcanopy, 24);
    mix.shrub = Math.max(mix.shrub, 13);
    mix.vine = 2;
  }

  // Adjust for project goal
  if (zone.goal === "fast_weed_suppression") {
    mix.pioneer += 14;
    mix.emergent = Math.max(2, mix.emergent - 2);
    mix.shrub = Math.max(6, mix.shrub - 4);
  } else if (zone.goal === "riparian_stabilisation") {
    mix.groundcover_sedge += 12;
    mix.pioneer += 4;
  } else if (zone.goal === "bush_food_agroforestry") {
    mix.subcanopy += 10;
    mix.shrub += 8;
    mix.pioneer = Math.max(15, mix.pioneer - 10);
  } else if (zone.goal === "grant_biodiversity" || zone.goal === "wildlife_corridor") {
    mix.subcanopy += 5;
    mix.canopy += 4;
    mix.vine = Math.max(mix.vine, 2);
  }

  // Normalize cleanly to 100%
  const total = Object.values(mix).reduce((a, b) => a + b, 0);
  const out = { ...mix };
  (Object.keys(out) as Stratum[]).forEach((k) => {
    out[k] = Math.round((out[k] / total) * 100);
  });
  return out;
}

/** Deterministic ecological suitability score (0-100) + transparent reasons for each species in a zone. */
export function scoreSpeciesForZone(
  sp: BigScrubSpecies,
  zone: RegenZone,
): { score: number; reasons: string[]; disqualified: boolean } {
  const reasons: string[] = [];
  let score = 40;

  // Hard ecological disqualifiers so impossible recommendations never appear
  if (zone.excludeHighMyrtleRust && sp.myrtleRustRisk === "high") {
    return { score: 0, reasons: ["Excluded (High Myrtle Rust risk)"], disqualified: true };
  }
  if (zone.landform === "waterlogged" && sp.waterlogging === "none") {
    return { score: 0, reasons: ["Does not tolerate waterlogging"], disqualified: true };
  }
  if (zone.soil === "waterlogged_gley" && sp.waterlogging === "none") {
    return { score: 0, reasons: ["Requires free-draining soil"], disqualified: true };
  }
  if (zone.elevationM > sp.elevationMaxM + 120 || zone.elevationM < sp.elevationMinM - 80) {
    return { score: 0, reasons: ["Outside natural Big Scrub elevation band"], disqualified: true };
  }

  // 1. Landform match (+24)
  if (sp.landforms.includes(zone.landform)) {
    score += 24;
    reasons.push(`Suited to ${LANDFORM_LABELS[zone.landform]}`);
  } else {
    score -= 14;
  }

  // 2. Soil match (+16)
  if (sp.soils.includes(zone.soil)) {
    score += 16;
    reasons.push(`Thrives in ${SOIL_LABELS[zone.soil].split(" (")[0]}`);
  } else {
    score -= 10;
  }

  // 3. Aspect & Exposure match (+10)
  const hotAspect = zone.aspect === "N" || zone.aspect === "NW" || zone.aspect === "W";
  if (sp.aspects.includes(zone.aspect)) {
    score += 8;
  } else if (hotAspect && sp.wind === "sheltered") {
    score -= 12;
  }
  if (zone.landform === "exposed_ridge") {
    if (sp.wind === "exposed") {
      score += 10;
      reasons.push("Wind-firm on exposed ridges");
    } else if (sp.wind === "sheltered") {
      score -= 18;
    }
  }

  // 4. Elevation band precision (+6)
  if (zone.elevationM >= sp.elevationMinM && zone.elevationM <= sp.elevationMaxM) {
    score += 6;
  }

  // 5. Frost & Canopy condition matching
  if (zone.frostProne || (zone.canopyCondition === "open_pasture" && (zone.landform === "floodplain" || zone.landform === "riparian"))) {
    if (sp.frost === "hardy") {
      score += 10;
      reasons.push("Frost-hardy in open flats");
    } else if (sp.frost === "sensitive" && zone.canopyCondition === "open_pasture") {
      score -= 15;
    }
  }
  if (zone.canopyCondition === "camphor_assisted" || zone.canopyCondition === "remnant_enrichment") {
    if (sp.succession === "climax") {
      score += 12;
      reasons.push("Shade-tolerant climax species for understorey enrichment");
    }
  } else if (zone.canopyCondition === "open_pasture") {
    if (sp.succession === "pioneer") {
      score += 10;
      reasons.push("Fast open-sun pioneer");
    }
  }

  // 6. Project goal bonuses
  if (zone.goal === "grant_biodiversity" && sp.conservationStatus !== "Least Concern") {
    score += 18;
    reasons.push(`${sp.conservationStatus} — high grant value`);
  }
  if (zone.goal === "bush_food_agroforestry" && sp.bushFood) {
    score += 22;
    reasons.push(`Native bush food: ${sp.bushFood}`);
  }
  if (zone.goal === "riparian_stabilisation" && sp.waterlogging === "high") {
    score += 14;
    reasons.push("Strong wet-soil / bank-binding root system");
  }
  if (zone.goal === "wildlife_corridor" && /koala|birdwing|fruit-dove|flying-fox|glossy/i.test(sp.wildlifeValue)) {
    score += 12;
    reasons.push("Keystone Northern Rivers wildlife species");
  }
  if (zone.goal === "fast_weed_suppression" && sp.growthRate === "fast") {
    score += 12;
    reasons.push("Rapid canopy closure for weed suppression");
  }

  // Small penalty for moderate Myrtle Rust risk when cleaner alternatives exist
  if (sp.myrtleRustRisk === "moderate") score -= 4;

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    reasons: reasons.slice(0, 3),
    disqualified: score < 38,
  };
}

/** Generate complete programmatic planting plan, exact stem counts, and strata spacing guide for one zone. */
export function buildZonePlan(zone: RegenZone): ZonePlan {
  const preset = DENSITY_GRID_M[zone.densityPreset] || DENSITY_GRID_M.standard_1_8m;
  const areaPerStem = preset.spacingM * preset.spacingM;
  const rawStems = Math.max(12, Math.round(zone.areaM2 / areaPerStem));
  const strataTargets = computeStrataTargets(zone);
  const excluded = new Set(zone.excludedSpeciesIds ?? []);
  const locked = new Set(zone.lockedSpeciesIds ?? []);
  const overrides = zone.qtyOverrides ?? {};

  // Score all species
  const scoredByStratum = new Map<Stratum, Array<{ species: BigScrubSpecies; score: number; reasons: string[] }>>();
  (Object.keys(STRATUM_META) as Stratum[]).forEach((st) => scoredByStratum.set(st, []));

  for (const sp of BIG_SCRUB_SPECIES) {
    if (excluded.has(sp.id)) continue;
    const res = scoreSpeciesForZone(sp, zone);
    if (!res.disqualified || locked.has(sp.id)) {
      scoredByStratum.get(sp.stratum)!.push({
        species: sp,
        score: locked.has(sp.id) ? Math.max(res.score, 85) : res.score,
        reasons: locked.has(sp.id) && res.reasons.length === 0 ? ["Locked by landowner"] : res.reasons,
      });
    }
  }

  for (const list of scoredByStratum.values()) {
    list.sort((a, b) => b.score - a.score || a.species.botanicalName.localeCompare(b.species.botanicalName));
  }

  // Allocate exact stem counts across strata & top-scoring species (higher diversity for larger zones!)
  const diversityFactor = zone.areaM2 >= 10000 ? 1.5 : zone.areaM2 >= 2500 ? 1.2 : 1.0;
  const allocations: SpeciesAllocation[] = [];
  const strataBreakdown: StrataSpacingRow[] = [];

  const strataOrder = (Object.keys(STRATUM_META) as Stratum[]).sort(
    (a, b) => STRATUM_META[a].order - STRATUM_META[b].order,
  );

  for (const st of strataOrder) {
    const pct = strataTargets[st] || 0;
    const candidates = scoredByStratum.get(st) || [];
    const stratumStems = pct > 0 && candidates.length > 0 ? Math.max(1, Math.round((rawStems * pct) / 100)) : 0;

    if (stratumStems === 0 || candidates.length === 0) continue;

    // Pick appropriate number of species per stratum (avoid 1-stem fragmentation on tiny zones, maximize Big Scrub diversity on big zones!)
    const baseMax =
      st === "pioneer"
        ? 7
        : st === "canopy"
          ? 7
          : st === "subcanopy"
            ? 7
            : st === "shrub"
              ? 5
              : st === "emergent"
                ? 4
                : st === "groundcover_sedge"
                  ? 4
                  : 3;
    const maxSpecies = Math.max(1, Math.min(candidates.length, Math.round(baseMax * diversityFactor), Math.max(2, Math.floor(stratumStems / 2))));

    // Always include locked species in this stratum first
    const lockedInStratum = candidates.filter((c) => locked.has(c.species.id));
    const others = candidates.filter((c) => !locked.has(c.species.id));
    const chosen = [...lockedInStratum, ...others].slice(0, maxSpecies);

    // Weighted stem distribution proportional to ecological suitability score
    const scoreSum = chosen.reduce((a, c) => a + Math.max(10, c.score), 0);
    let assigned = 0;
    const stratumAllocs: SpeciesAllocation[] = [];

    chosen.forEach((c, idx) => {
      const share = Math.max(10, c.score) / scoreSum;
      const defaultQty =
        idx === chosen.length - 1 ? Math.max(1, stratumStems - assigned) : Math.max(1, Math.round(stratumStems * share));
      assigned += defaultQty;
      const qty = overrides[c.species.id] != null ? Math.max(0, Math.round(overrides[c.species.id])) : defaultQty;
      if (qty > 0) {
        stratumAllocs.push({
          species: c.species,
          score: c.score,
          reasons: c.reasons,
          quantity: qty,
          recommendedSpacingM: `${c.species.spacingMinM}–${c.species.spacingMaxM} m`,
          stratumSharePct: pct,
          estSubtotalAud: Number((qty * c.species.estCostAud).toFixed(2)),
        });
      }
    });

    const actualStratumStems = stratumAllocs.reduce((a, x) => a + x.quantity, 0);
    if (actualStratumStems > 0) {
      // Effective spacing within this stratum = sqrt(zoneArea / actualStratumStems)
      const effSpacing = Math.sqrt(zone.areaM2 / actualStratumStems);
      strataBreakdown.push({
        stratum: st,
        label: STRATUM_META[st].label,
        targetPct: pct,
        stems: actualStratumStems,
        centreSpacingM: `${Math.max(0.5, Number(effSpacing.toFixed(1)))} m centres (spec: ${STRATUM_META[st].defaultCentreM})`,
        role: STRATUM_META[st].role,
      });
      allocations.push(...stratumAllocs);
    }
  }

  const totalStems = allocations.reduce((a, x) => a + x.quantity, 0);
  const estTubestockAud = Number(allocations.reduce((a, x) => a + x.estSubtotalAud, 0).toFixed(2));
  // Estimate bamboo stakes + biodegradable tree guards (~$2.40 per tree/shrub, excluding groundcovers/sedges)
  const guardedStems = allocations
    .filter((a) => a.species.stratum !== "groundcover_sedge")
    .reduce((acc, a) => acc + a.quantity, 0);
  const estGuardsStakesAud = Number((guardedStems * 2.4).toFixed(2));
  const threatenedCount = allocations.filter((a) => a.species.conservationStatus !== "Least Concern").length;

  const ecologicalSummary =
    `${(zone.areaM2 / 10000).toFixed(2)} ha (${zone.areaM2.toLocaleString()} m²) ${LANDFORM_LABELS[zone.landform]} ` +
    `at ${zone.elevationM} m ASL (${zone.aspect} aspect, ${SOIL_LABELS[zone.soil]}). ` +
    `Prescribed ${totalStems.toLocaleString()} native Big Scrub stems across ${allocations.length} locally indigenous species ` +
    `at ${preset.spacingM} m average matrix spacing (${preset.stemsPerHa.toLocaleString()} stems/ha) for ${GOAL_LABELS[zone.goal]}.`;

  return {
    zone,
    totalStems,
    gridSpacingM: preset.spacingM,
    stemsPerHa: preset.stemsPerHa,
    strataBreakdown,
    allocations,
    estTubestockAud,
    estGuardsStakesAud,
    estTotalAud: Number((estTubestockAud + estGuardsStakesAud).toFixed(2)),
    threatenedCount,
    ecologicalSummary,
  };
}

/** Aggregate all zones in a project into a grant-ready summary & consolidated alphabetical nursery order. */
export function buildProjectSummary(project: RegenProject): ProjectSummary {
  const zonePlans = project.zones.map(buildZonePlan);
  const orderMap = new Map<string, ConsolidatedNurseryItem>();

  for (const zp of zonePlans) {
    for (const alloc of zp.allocations) {
      const prev = orderMap.get(alloc.species.id);
      if (prev) {
        prev.totalQuantity += alloc.quantity;
        prev.estSubtotalAud = Number((prev.estSubtotalAud + alloc.estSubtotalAud).toFixed(2));
        if (!prev.zonesUsed.includes(zp.zone.name)) prev.zonesUsed.push(zp.zone.name);
      } else {
        orderMap.set(alloc.species.id, {
          species: alloc.species,
          totalQuantity: alloc.quantity,
          zonesUsed: [zp.zone.name],
          estSubtotalAud: alloc.estSubtotalAud,
        });
      }
    }
  }

  const nurseryOrder = Array.from(orderMap.values()).sort((a, b) =>
    a.species.botanicalName.localeCompare(b.species.botanicalName),
  );

  const totalAreaM2 = project.zones.reduce((a, z) => a + z.areaM2, 0);
  const totalStems = zonePlans.reduce((a, z) => a + z.totalStems, 0);
  const estTubestockAud = Number(zonePlans.reduce((a, z) => a + z.estTubestockAud, 0).toFixed(2));
  const estGuardsStakesAud = Number(zonePlans.reduce((a, z) => a + z.estGuardsStakesAud, 0).toFixed(2));
  const threatenedItems = nurseryOrder.filter((n) => n.species.conservationStatus !== "Least Concern");

  return {
    totalAreaM2,
    totalAreaHa: Number((totalAreaM2 / 10000).toFixed(3)),
    totalStems,
    uniqueSpeciesCount: nurseryOrder.length,
    threatenedSpeciesCount: threatenedItems.length,
    threatenedStemCount: threatenedItems.reduce((a, n) => a + n.totalQuantity, 0),
    estTubestockAud,
    estGuardsStakesAud,
    estTotalAud: Number((estTubestockAud + estGuardsStakesAud).toFixed(2)),
    zonePlans,
    nurseryOrder,
  };
}

/** Standard Big Scrub Landcare / NSW VMP 3-Year Maintenance & Site Prep Schedule for PDF Grant Reports. */
export function getMaintenanceSchedule(): Array<{ phase: string; timing: string; tasks: string }> {
  return [
    {
      phase: "1. Pre-Planting Site Preparation",
      timing: "2–3 months prior",
      tasks:
        "Exclude livestock with stock-proof fencing. Control invasive woody weeds (Camphor Laurel, Privet, Lantana, Madeira Vine, Cat's Claw Creeper, Dutchman's Pipe) and spot-treat dense pasture grasses (Kikuyu/Setaria) along planting rows 4–6 weeks before planting.",
    },
    {
      phase: "2. Planting & Establishment (Optimal: Nov–Apr)",
      timing: "Warm wet season",
      tasks:
        "Pre-soak tubestock thoroughly. Plant pioneers first or concurrently across the matrix grid, spacing emergents & canopy evenly across the zone and riparian sedges tightly (0.6–0.8 m) at creek bank toes. Water in 2–4 L/plant, mulch 100 mm deep (keeping mulch clear of stems), and install stakes + guards on frosty or wallaby/hare-prone sites.",
    },
    {
      phase: "3. Year 1 Intensive Weed Suppression",
      timing: "Every 6–8 weeks",
      tasks:
        "Keep a 1 m weed-free ring around every seedling (hand-weeding inside guards + shielded spot-spraying or brushcutting between rows). Replace any losses (>10% mortality) during the following wet window. Remove vines from guards immediately.",
    },
    {
      phase: "4. Year 2 Canopy Closure & Assisted Regen",
      timing: "Quarterly",
      tasks:
        "Continue vine & woody-weed sweeps (especially Tobacco Bush, Privet, Lantana, Ground Asparagus). Remove tree guards once stems exceed guard height. Begin infill planting shade-loving climax Big Scrub species (Booyongs, Laurels, Davidson's Plum, Richmond Birdwing Vine) beneath pioneer shade.",
    },
    {
      phase: "5. Year 3+ Consolidation & Grant Reporting",
      timing: "Biannually",
      tasks:
        "Monitor canopy closure (target >70% by Year 3 at 1.5–1.8 m spacing). Capture repeat photo-point monitoring from fixed coordinates for NSW Environmental Trust, Local Land Services, Landcare, or Council VMP compliance.",
    },
  ];
}
