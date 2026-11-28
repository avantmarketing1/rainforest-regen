import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  FileText,
  FolderPlus,
  Leaf,
  Loader2,
  LogOut,
  Map as MapIcon,
  Sprout,
  Trees,
} from "lucide-react";
import { api, saveClientSession } from "./api";
import { AuthGate } from "./components/AuthGate";
import { RegenMap } from "./components/RegenMap";
import { SpeciesExplorer } from "./components/SpeciesExplorer";
import { ZonePlanPanel } from "./components/ZonePlanPanel";
import { BIG_SCRUB_SPECIES } from "./data/bigScrubSpecies";
import {
  buildProjectSummary,
  getMaintenanceSchedule,
  LANDFORM_LABELS,
  STRATUM_META,
} from "./engine/recommendationEngine";
import type { LandownerUser, RegenProject, RegenZone } from "./types";
import { exportNurseryOrderCsv, exportRegenPlanPdf } from "./utils/pdfExport";

const ZONE_COLORS = ["#2f6b4f", "#c8892f", "#3b82f6", "#7c5877", "#15803d", "#b45309", "#0f766e"];
const NR_LGAS = ["Lismore City", "Byron Shire", "Ballina Shire", "Tweed Shire", "Kyogle Council", "Richmond Valley", "Clarence Valley"];

function makeBlankProject(ownerName: string): RegenProject {
  return {
    id: `proj_${crypto.randomUUID().slice(0, 10)}`,
    name: "My Big Scrub Regen Plan",
    lotDp: "",
    lga: "Lismore City",
    address: "Northern Rivers NSW",
    ownerName,
    centerLat: -28.765,
    centerLng: 153.285,
    zones: [],
    notes: "",
    updatedAt: new Date().toISOString(),
  };
}

export default function App() {
  const [user, setUser] = useState<LandownerUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [projects, setProjects] = useState<RegenProject[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [tab, setTab] = useState<"map" | "plan" | "flora">("map");
  const [syncState, setSyncState] = useState<"idle" | "saving" | "saved">("idle");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  const loadProjectsForUser = useCallback(async (u: LandownerUser) => {
    try {
      const res = await api.listProjects();
      if (res.projects.length > 0) {
        setProjects(res.projects);
        setActiveId(res.projects[0].id);
        setSelectedZoneId(res.projects[0].zones[0]?.id ?? null);
      } else {
        const starter = makeBlankProject(u.name);
        setProjects([starter]);
        setActiveId(starter.id);
        await api.saveProject(starter).catch(() => {});
      }
    } catch {
      const starter = makeBlankProject(u.name);
      setProjects([starter]);
      setActiveId(starter.id);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.me();
        if (res.authenticated && res.user) {
          if (res.token) saveClientSession(res.token, res.user);
          setUser(res.user);
          await loadProjectsForUser(res.user);
        }
      } catch {
        /* show auth gate */
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [loadProjectsForUser]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeId) ?? projects[0] ?? null,
    [projects, activeId],
  );

  const summary = useMemo(
    () => (activeProject ? buildProjectSummary(activeProject) : null),
    [activeProject],
  );

  const selectedZone = useMemo(
    () => activeProject?.zones.find((z) => z.id === selectedZoneId) ?? activeProject?.zones[0] ?? null,
    [activeProject, selectedZoneId],
  );

  const selectedZonePlan = useMemo(
    () => summary?.zonePlans.find((zp) => zp.zone.id === selectedZone?.id) ?? null,
    [summary, selectedZone],
  );

  const updateProject = (updater: (p: RegenProject) => RegenProject) => {
    if (!activeProject) return;
    const nextProj = { ...updater(activeProject), updatedAt: new Date().toISOString() };
    setProjects((prev) => prev.map((p) => (p.id === nextProj.id ? nextProj : p)));
    setSyncState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        await api.saveProject(nextProj);
        setSyncState("saved");
      } catch {
        setSyncState("idle");
      }
    }, 800);
  };

  const handleCreateZone = (
    coords: Array<[number, number]>,
    metrics: { areaM2: number; perimeterM: number; centroid: [number, number] },
    elevationM: number,
  ) => {
    if (!activeProject) return;
    const idx = activeProject.zones.length;
    const newZone: RegenZone = {
      id: `zone_${crypto.randomUUID().slice(0, 8)}`,
      name: `Regen Zone ${idx + 1}`,
      color: ZONE_COLORS[idx % ZONE_COLORS.length],
      coords,
      areaM2: metrics.areaM2,
      perimeterM: metrics.perimeterM,
      centroid: metrics.centroid,
      elevationM,
      landform: "mid_slope",
      aspect: "SE",
      soil: "krasnozem_basalt",
      canopyCondition: "open_pasture",
      goal: "big_scrub_reconstruction",
      densityPreset: "standard_1_8m",
      frostProne: false,
      excludeHighMyrtleRust: true,
      notes: "",
    };
    updateProject((p) => ({
      ...p,
      centerLat: metrics.centroid[0],
      centerLng: metrics.centroid[1],
      zones: [...p.zones, newZone],
    }));
    setSelectedZoneId(newZone.id);
    flash(`Added ${newZone.name} (${(metrics.areaM2 / 10000).toFixed(2)} ha · ${elevationM} m ASL)`);
  };

  const handleUpdateZoneGeometry = (
    zoneId: string,
    coords: Array<[number, number]>,
    metrics: { areaM2: number; perimeterM: number; centroid: [number, number] },
  ) => {
    updateProject((p) => ({
      ...p,
      zones: p.zones.map((z) =>
        z.id === zoneId
          ? { ...z, coords, areaM2: metrics.areaM2, perimeterM: metrics.perimeterM, centroid: metrics.centroid }
          : z,
      ),
    }));
  };

  const handleUpdateZone = (updated: RegenZone) => {
    updateProject((p) => ({
      ...p,
      zones: p.zones.map((z) => (z.id === updated.id ? updated : z)),
    }));
  };

  const handleDeleteZone = (zoneId: string) => {
    updateProject((p) => ({
      ...p,
      zones: p.zones.filter((z) => z.id !== zoneId),
    }));
    setSelectedZoneId(null);
    flash("Zone removed.");
  };

  const handlePinSpecies = (speciesId: string) => {
    if (!selectedZone) return;
    const locked = new Set(selectedZone.lockedSpeciesIds ?? []);
    const excluded = new Set(selectedZone.excludedSpeciesIds ?? []);
    locked.add(speciesId);
    excluded.delete(speciesId);
    handleUpdateZone({
      ...selectedZone,
      lockedSpeciesIds: Array.from(locked),
      excludedSpeciesIds: Array.from(excluded),
    });
    flash(`Pinned species into ${selectedZone.name}!`);
  };

  const handleNewProject = async () => {
    if (!user) return;
    const np = makeBlankProject(user.name);
    np.name = `Regen Plan ${projects.length + 1}`;
    setProjects((prev) => [np, ...prev]);
    setActiveId(np.id);
    setSelectedZoneId(null);
    await api.saveProject(np).catch(() => {});
    flash(`Created "${np.name}"`);
  };

  const handleDownloadPdf = async () => {
    if (!activeProject || !summary || activeProject.zones.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportRegenPlanPdf(activeProject, summary);
      flash("Downloaded PDF plan with satellite zone maps!");
    } catch (err) {
      flash(`PDF export error: ${(err as Error).message}`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setProjects([]);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fbf8f2] text-[#1f3a2e] gap-2 text-sm font-medium">
        <Loader2 className="w-5 h-5 animate-spin text-[#c8892f]" /> Checking Field to Forest Landowner Account…
      </div>
    );
  }

  if (!user || !activeProject || !summary) {
    return (
      <AuthGate
        onAuthenticated={async (u) => {
          setUser(u);
          await loadProjectsForUser(u);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fbf8f2]">
      {/* Unified Top Bar */}
      <header className="sticky top-0 z-30 bg-[#1f3a2e] text-[#fbf8f2] border-b border-white/10 shadow-sm">
        <div className="max-w-[1520px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/rainforest/app/icon.svg" alt="" className="w-8 h-8 rounded-xl" />
            <div>
              <div className="font-display font-semibold text-base leading-tight">Big Scrub Rainforest Regen</div>
              <div className="text-[11px] text-[#b9cbbd]">Field to Forest Farm · NE NSW Native Planner</div>
            </div>
          </div>

          {/* Center Tabs */}
          <div className="flex items-center gap-1 bg-white/10 p-1 rounded-full text-xs font-semibold">
            <button
              onClick={() => setTab("map")}
              className={`px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 transition ${
                tab === "map" ? "bg-[#fbf8f2] text-[#1f3a2e]" : "text-[#dce6de] hover:text-white"
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" /> Map &amp; Zones ({activeProject.zones.length})
            </button>
            <button
              onClick={() => setTab("plan")}
              className={`px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 transition ${
                tab === "plan" ? "bg-[#fbf8f2] text-[#1f3a2e]" : "text-[#dce6de] hover:text-white"
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> Plan &amp; Nursery Order
            </button>
            <button
              onClick={() => setTab("flora")}
              className={`px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 transition ${
                tab === "flora" ? "bg-[#fbf8f2] text-[#1f3a2e]" : "text-[#dce6de] hover:text-white"
              }`}
            >
              <Leaf className="w-3.5 h-3.5" /> Big Scrub Flora ({BIG_SCRUB_SPECIES.length})
            </button>
          </div>

          {/* Right Actions + Unified SSO App Switcher */}
          <div className="flex items-center gap-2 text-xs">
            <span className="hidden lg:inline-flex items-center gap-1 text-[#c5d6c8]">
              <Cloud className="w-3.5 h-3.5" />
              {syncState === "saving" ? "Saving…" : "Synced"}
            </span>
            <button
              type="button"
              disabled={activeProject.zones.length === 0 || exportingPdf}
              onClick={handleDownloadPdf}
              className="ftf-btn ftf-btn-ochre !py-1.5 !px-3.5 !text-xs disabled:opacity-45"
            >
              {exportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              {exportingPdf ? "Rendering Map & PDF…" : "Download PDF Plan"}
            </button>
            <a
              href="https://fieldtoforestfarm.com.au/permaculture/app"
              className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#fbf8f2] font-medium"
              title="Switch to Canopy Permaculture App (same unified login!)"
            >
              Canopy App <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#e7b4b4]"
              title={`Sign out (${user.email})`}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Project Metadata Strip */}
      <div className="bg-[#f5efe3] border-b border-[#e4dac5]">
        <div className="max-w-[1520px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeProject.id}
              onChange={(e) => {
                setActiveId(e.target.value);
                const found = projects.find((p) => p.id === e.target.value);
                setSelectedZoneId(found?.zones[0]?.id ?? null);
              }}
              className="rounded-lg border border-[#d5cab4] bg-white px-2.5 py-1.5 font-semibold text-[#1f3a2e]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <input
              value={activeProject.name}
              onChange={(e) => updateProject((p) => ({ ...p, name: e.target.value }))}
              placeholder="Project / Farm Name"
              className="rounded-lg border border-[#d5cab4] bg-white px-2.5 py-1.5 font-medium text-[#22211d] w-44"
            />
            <input
              value={activeProject.lotDp}
              onChange={(e) => updateProject((p) => ({ ...p, lotDp: e.target.value }))}
              placeholder="Lot / DP (optional)"
              className="rounded-lg border border-[#d5cab4] bg-white px-2.5 py-1.5 text-[#22211d] w-36"
            />
            <select
              value={activeProject.lga}
              onChange={(e) => updateProject((p) => ({ ...p, lga: e.target.value }))}
              className="rounded-lg border border-[#d5cab4] bg-white px-2.5 py-1.5 text-[#22211d]"
            >
              {NR_LGAS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <button onClick={handleNewProject} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d5cab4] bg-white hover:bg-[#fbf8f2] font-semibold text-[#1f3a2e]">
              <FolderPlus className="w-3.5 h-3.5" /> New Plan
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[#1f3a2e] font-semibold">
            <span>{summary.totalAreaHa.toFixed(2)} ha</span>
            <span>·</span>
            <span>{summary.totalStems.toLocaleString()} stems</span>
            <span>·</span>
            <span>{summary.uniqueSpeciesCount} species</span>
            <span>·</span>
            <span className="text-[#ab711f]">Est. ${Math.round(summary.estTotalAud).toLocaleString()} AUD</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1520px] w-full mx-auto p-4">
        {tab === "map" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 xl:col-span-8">
              <RegenMap
                center={[activeProject.centerLat, activeProject.centerLng]}
                zones={activeProject.zones}
                zonePlans={summary.zonePlans}
                selectedZoneId={selectedZone?.id ?? null}
                onSelectZone={(id) => setSelectedZoneId(id)}
                onCreateZone={handleCreateZone}
                onUpdateZoneGeometry={handleUpdateZoneGeometry}
                onLotFound={({ lotDp, center }) =>
                  updateProject((p) => ({ ...p, lotDp, centerLat: center[0], centerLng: center[1] }))
                }
              />
            </div>

            <div className="lg:col-span-5 xl:col-span-4 space-y-3">
              {/* Zone Selector Pills */}
              {activeProject.zones.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {activeProject.zones.map((z) => (
                    <button
                      key={z.id}
                      onClick={() => setSelectedZoneId(z.id)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
                        selectedZone?.id === z.id
                          ? "bg-[#1f3a2e] text-white border-[#1f3a2e]"
                          : "bg-white text-[#1f3a2e] border-[#dcd2be] hover:bg-[#f5efe3]"
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: z.color }} />
                      {z.name}
                    </button>
                  ))}
                </div>
              ) : null}

              {selectedZone && selectedZonePlan ? (
                <ZonePlanPanel
                  zone={selectedZone}
                  plan={selectedZonePlan}
                  onChange={handleUpdateZone}
                  onDelete={handleDeleteZone}
                />
              ) : (
                <div className="ftf-card p-6 text-center space-y-3">
                  <Trees className="w-10 h-10 text-[#c8892f] mx-auto" />
                  <h2 className="text-xl font-semibold text-[#1f3a2e]">Draw Your First Regen Zone</h2>
                  <p className="text-sm text-[#6e6a60]">
                    Search your NSW Lot/DP or address on the map, then click <strong>+ Draw Regen Zone</strong> to outline a creek bank, gully, slope, or ridge.
                  </p>
                  <ul className="text-left text-xs text-[#4c4840] bg-[#fbf8f2] rounded-xl p-3.5 space-y-1.5 border border-[#ece3d1]">
                    <li>• Auto-calculates exact area (ha / m²) &amp; elevation (m ASL)</li>
                    <li>• Programmatically matches {BIG_SCRUB_SPECIES.length} authentic Big Scrub native species</li>
                    <li>• Computes strata spacing guides, stem counts &amp; grant budget</li>
                    <li>• Exports a grant-ready PDF &amp; alphabetical nursery order CSV</li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {tab === "plan" ? (
          <div className="space-y-6">
            <div className="ftf-card p-6 bg-gradient-to-r from-[#1f3a2e] to-[#2c4e3e] text-[#fbf8f2] flex flex-wrap items-center justify-between gap-4 border-[#1f3a2e]">
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-[#e2b46b]">
                  Grant Compliance &amp; Local Nursery Ordering
                </div>
                <h1 className="text-2xl md:text-3xl font-semibold mt-0.5">{activeProject.name}</h1>
                <p className="text-sm text-[#d6e1d7] mt-1">
                  {summary.totalAreaHa.toFixed(2)} ha across {activeProject.zones.length} zone(s) · {summary.totalStems.toLocaleString()} native Big Scrub stems · {summary.threatenedSpeciesCount} NSW/EPBC threatened species
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={activeProject.zones.length === 0 || exportingPdf}
                  onClick={handleDownloadPdf}
                  className="ftf-btn ftf-btn-ochre disabled:opacity-45"
                >
                  {exportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  {exportingPdf ? "Rendering Map & PDF…" : "Download Full PDF Plan"}
                </button>
                <button
                  disabled={summary.nurseryOrder.length === 0}
                  onClick={() => exportNurseryOrderCsv(activeProject, summary)}
                  className="ftf-btn bg-white/15 text-white hover:bg-white/25 disabled:opacity-45"
                >
                  <FileText className="w-4 h-4" /> Export Nursery CSV
                </button>
              </div>
            </div>

            {summary.nurseryOrder.length === 0 ? (
              <div className="ftf-card p-8 text-center text-sm text-[#6e6a60]">
                Draw at least one regen zone on the <strong>Map &amp; Zones</strong> tab to generate your consolidated nursery order &amp; grant PDF!
              </div>
            ) : (
              <>
                {/* Consolidated Nursery Order Table */}
                <div className="ftf-card overflow-hidden">
                  <div className="p-4 border-b border-[#ece3d1] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-[#1f3a2e] text-lg">Consolidated Nursery Order Sheet (Alphabetical)</h3>
                      <p className="text-xs text-[#6e6a60]">
                        Ready to email to Firewheel Rainforest Nursery, Big Scrub Landcare, or Northern Rivers community nurseries.
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <div>
                        Tubestock Est.: <strong className="text-[#1f3a2e]">${summary.estTubestockAud.toFixed(2)} AUD</strong>
                      </div>
                      <div className="text-[#6e6a60]">
                        Guards &amp; Stakes Est.: ${summary.estGuardsStakesAud.toFixed(2)} AUD
                      </div>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#f5efe3] text-[#1f3a2e] text-xs uppercase">
                        <tr>
                          <th className="p-3">Botanical Name</th>
                          <th className="p-3">Common Name</th>
                          <th className="p-3">Stratum</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">Spacing</th>
                          <th className="p-3">Zones</th>
                          <th className="p-3 text-right">Qty</th>
                          <th className="p-3 text-right">Est. AUD</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#eee6d8]">
                        {summary.nurseryOrder.map((n) => (
                          <tr key={n.species.id} className="hover:bg-[#fbf8f2]">
                            <td className="p-3 font-semibold italic text-[#1f3a2e]">{n.species.botanicalName}</td>
                            <td className="p-3">{n.species.commonName}</td>
                            <td className="p-3 text-xs">{STRATUM_META[n.species.stratum].label.split(" (")[0]}</td>
                            <td className="p-3 text-xs">
                              {n.species.conservationStatus !== "Least Concern" ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                                  {n.species.conservationStatus}
                                </span>
                              ) : (
                                "Native"
                              )}
                            </td>
                            <td className="p-3 text-xs whitespace-nowrap">
                              {n.species.spacingMinM}–{n.species.spacingMaxM} m
                            </td>
                            <td className="p-3 text-xs text-[#6e6a60]">{n.zonesUsed.join(", ")}</td>
                            <td className="p-3 text-right font-bold text-[#1f3a2e]">{n.totalQuantity}</td>
                            <td className="p-3 text-right font-mono-code text-xs">${n.estSubtotalAud.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Zone Spacing Summaries & 3-Year VMP Schedule */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="ftf-card p-5 space-y-3">
                    <h3 className="font-semibold text-[#1f3a2e] text-lg flex items-center gap-2">
                      <Sprout className="w-4 h-4 text-[#c8892f]" /> Zone Prescriptions
                    </h3>
                    {summary.zonePlans.map((zp) => (
                      <div key={zp.zone.id} className="rounded-xl bg-[#fbf8f2] border border-[#ebe2d0] p-3.5 text-xs space-y-1.5">
                        <div className="font-semibold text-sm text-[#1f3a2e]">
                          {zp.zone.name} · {LANDFORM_LABELS[zp.zone.landform]}
                        </div>
                        <p className="text-[#4f4b43]">{zp.ecologicalSummary}</p>
                      </div>
                    ))}
                  </div>

                  <div className="ftf-card p-5 space-y-3">
                    <h3 className="font-semibold text-[#1f3a2e] text-lg">3-Year Big Scrub VMP Maintenance Schedule</h3>
                    {getMaintenanceSchedule().map((step) => (
                      <div key={step.phase} className="rounded-xl bg-[#fbf8f2] border border-[#ebe2d0] p-3 text-xs space-y-0.5">
                        <div className="flex items-center justify-between font-semibold text-[#1f3a2e]">
                          <span>{step.phase}</span>
                          <span className="text-[#c8892f]">{step.timing}</span>
                        </div>
                        <p className="text-[#4f4b43] leading-relaxed">{step.tasks}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : null}

        {tab === "flora" ? (
          <SpeciesExplorer activeZoneName={selectedZone?.name} onPinToZone={selectedZone ? handlePinSpecies : undefined} />
        ) : null}
      </main>

      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 bg-[#1f3a2e] text-[#fbf8f2] px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 text-xs font-semibold border border-[#c8892f]/40">
          <CheckCircle2 className="w-4 h-4 text-[#e2b46b]" />
          {toast}
        </div>
      ) : null}
    </div>
  );
}
