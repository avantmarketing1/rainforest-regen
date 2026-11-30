export type Stratum =
  | "emergent"
  | "canopy"
  | "subcanopy"
  | "pioneer"
  | "shrub"
  | "palm_fern"
  | "groundcover_sedge"
  | "vine";

export interface UserEntitlement {
  allowed: boolean;
  tier: "big_scrub_free" | "grandfathered_free" | "admin_override" | "active_sub" | "trial" | "expired";
  label: string;
  emailVerified: boolean;
  onboardingComplete: boolean;
  isBigScrubFree: boolean;
  distanceKm: number | null;
  trialDaysLeft: number | null;
  trialEndsAt: string | null;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  canManageBilling: boolean;
}

export interface LandownerPropertySeed {
  address: string;
  lat: number | null;
  lng: number | null;
  lotDp: string;
}

export type SuccessionStage = "pioneer" | "secondary" | "climax";

export type Landform =
  | "riparian"
  | "floodplain"
  | "sheltered_gully"
  | "mid_slope"
  | "exposed_ridge"
  | "waterlogged"
  | "forest_edge";

export type Aspect = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW" | "flat";

export type SoilType =
  | "krasnozem_basalt"
  | "chocolate_basalt"
  | "alluvial_loam"
  | "duplex_clay"
  | "sandy_coastal"
  | "waterlogged_gley";

export type CanopyCondition =
  | "open_pasture"
  | "camphor_assisted"
  | "scattered_trees"
  | "weedy_edge"
  | "remnant_enrichment";

export type ProjectGoal =
  | "big_scrub_reconstruction"
  | "riparian_stabilisation"
  | "wildlife_corridor"
  | "grant_biodiversity"
  | "bush_food_agroforestry"
  | "fast_weed_suppression";

export type DensityPreset = "high_1_5m" | "standard_1_8m" | "broadacre_2_2m" | "enrichment_3_0m";

export type ConservationStatus = "Least Concern" | "Vulnerable (NSW/EPBC)" | "Endangered (NSW/EPBC)";

export interface BigScrubSpecies {
  id: string;
  botanicalName: string;
  commonName: string;
  family: string;
  stratum: Stratum;
  succession: SuccessionStage;
  landforms: Landform[];
  soils: SoilType[];
  aspects: Aspect[];
  elevationMinM: number;
  elevationMaxM: number;
  waterlogging: "none" | "seasonal" | "high";
  frost: "sensitive" | "moderate" | "hardy";
  wind: "sheltered" | "moderate" | "exposed";
  matureHeightM: number;
  matureWidthM: number;
  spacingMinM: number;
  spacingMaxM: number;
  growthRate: "fast" | "moderate" | "slow";
  conservationStatus: ConservationStatus;
  myrtleRustRisk: "none" | "low" | "moderate" | "high";
  bushFood?: string;
  wildlifeValue: string;
  plantingNotes: string;
  nurseryPotSize: string;
  estCostAud: number;
}

export interface RegenZone {
  id: string;
  name: string;
  color: string;
  /** [lat, lng] polygon ring */
  coords: Array<[number, number]>;
  areaM2: number;
  perimeterM: number;
  centroid: [number, number];
  elevationM: number;
  landform: Landform;
  aspect: Aspect;
  soil: SoilType;
  canopyCondition: CanopyCondition;
  goal: ProjectGoal;
  densityPreset: DensityPreset;
  frostProne: boolean;
  excludeHighMyrtleRust: boolean;
  notes: string;
  /** Optional user adjustments */
  excludedSpeciesIds?: string[];
  lockedSpeciesIds?: string[];
  qtyOverrides?: Record<string, number>;
}

export interface RegenProject {
  id: string;
  name: string;
  lotDp: string;
  lga: string;
  address: string;
  ownerName: string;
  centerLat: number;
  centerLng: number;
  zones: RegenZone[];
  notes: string;
  updatedAt: string;
}

export interface SpeciesAllocation {
  species: BigScrubSpecies;
  score: number;
  reasons: string[];
  quantity: number;
  recommendedSpacingM: string;
  stratumSharePct: number;
  estSubtotalAud: number;
}

export interface StrataSpacingRow {
  stratum: Stratum;
  label: string;
  targetPct: number;
  stems: number;
  centreSpacingM: string;
  role: string;
}

export interface ZonePlan {
  zone: RegenZone;
  totalStems: number;
  gridSpacingM: number;
  stemsPerHa: number;
  strataBreakdown: StrataSpacingRow[];
  allocations: SpeciesAllocation[];
  estTubestockAud: number;
  estGuardsStakesAud: number;
  estTotalAud: number;
  threatenedCount: number;
  ecologicalSummary: string;
}

export interface ConsolidatedNurseryItem {
  species: BigScrubSpecies;
  totalQuantity: number;
  zonesUsed: string[];
  estSubtotalAud: number;
}

export interface ProjectSummary {
  totalAreaM2: number;
  totalAreaHa: number;
  totalStems: number;
  uniqueSpeciesCount: number;
  threatenedSpeciesCount: number;
  threatenedStemCount: number;
  estTubestockAud: number;
  estGuardsStakesAud: number;
  estTotalAud: number;
  zonePlans: ZonePlan[];
  nurseryOrder: ConsolidatedNurseryItem[];
}

export interface LandownerUser {
  id: string;
  email: string;
  name: string;
}
