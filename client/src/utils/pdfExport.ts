import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  CANOPY_LABELS,
  getMaintenanceSchedule,
  GOAL_LABELS,
  LANDFORM_LABELS,
  SOIL_LABELS,
  STRATUM_META,
} from "../engine/recommendationEngine";
import type { ProjectSummary, RegenProject, RegenZone, ZonePlan } from "../types";

const FOREST: [number, number, number] = [31, 58, 46];
const OCHRE: [number, number, number] = [200, 137, 47];
const CREAM: [number, number, number] = [251, 248, 242];
const MUTED: [number, number, number] = [105, 100, 90];

function safeFilename(name: string): string {
  return (name || "big-scrub-regen-plan")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// ── WEB MERCATOR SATELLITE MAP CANVAS COMPOSER (100% CORS-SAFE FOR PDF) ──────
function lngToWorldX(lng: number, z: number): number {
  return ((lng + 180) / 360) * 256 * Math.pow(2, z);
}

function latToWorldY(lat: number, z: number): number {
  const sin = Math.sin((lat * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
  return y * 256 * Math.pow(2, z);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || "#2f6b4f").replace("#", "");
  if (clean.length !== 6) return `rgba(47, 107, 79, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const tileCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadTile(z: number, x: number, y: number): Promise<HTMLImageElement | null> {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 7000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = `/rainforest/app/api/map-tile/${z}/${x}/${y}`;
  });
  tileCache.set(key, p);
  return p;
}

function chooseNiceScaleMetres(rawMetres: number): number {
  const steps = [10, 20, 25, 50, 100, 150, 200, 250, 500, 1000, 2000, 5000];
  for (const s of steps) {
    if (s >= rawMetres) return s;
  }
  return 5000;
}

/**
 * Renders a crisp high-resolution Esri Satellite map with all Regen Zones,
 * labels, north arrow, and graphic scale bar onto an offscreen canvas for PDF embedding.
 */
async function renderZonesMapDataUrl(
  allZones: RegenZone[],
  zonePlans: ZonePlan[],
  widthPx: number,
  heightPx: number,
  focusZoneId?: string,
): Promise<string | null> {
  const targetZones = focusZoneId ? allZones.filter((z) => z.id === focusZoneId && z.coords.length >= 3) : allZones.filter((z) => z.coords.length >= 3);
  if (targetZones.length === 0) return null;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const z of targetZones) {
    for (const [lat, lng] of z.coords) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }

  // Add comfortable 28% padding around bounding box
  const latSpan = Math.max(0.0005, maxLat - minLat);
  const lngSpan = Math.max(0.0005, maxLng - minLng);
  minLat -= latSpan * 0.28;
  maxLat += latSpan * 0.28;
  minLng -= lngSpan * 0.28;
  maxLng += lngSpan * 0.28;

  // Pick highest zoom (max 18) where padded bbox fits inside canvas
  let zoom = 18;
  for (let z = 18; z >= 12; z--) {
    const pxW = lngToWorldX(maxLng, z) - lngToWorldX(minLng, z);
    const pxH = latToWorldY(minLat, z) - latToWorldY(maxLat, z);
    if (pxW <= widthPx * 0.92 && pxH <= heightPx * 0.92) {
      zoom = z;
      break;
    }
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;
  const centerWorldX = lngToWorldX(centerLng, zoom);
  const centerWorldY = latToWorldY(centerLat, zoom);
  const topLeftWorldX = centerWorldX - widthPx / 2;
  const topLeftWorldY = centerWorldY - heightPx / 2;

  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Soft earth fallback background if any tile fails to load
  ctx.fillStyle = "#e8e3d6";
  ctx.fillRect(0, 0, widthPx, heightPx);

  const minTileX = Math.floor(topLeftWorldX / 256);
  const maxTileX = Math.floor((topLeftWorldX + widthPx) / 256);
  const minTileY = Math.floor(topLeftWorldY / 256);
  const maxTileY = Math.floor((topLeftWorldY + heightPx) / 256);
  const maxTileIdx = Math.pow(2, zoom) - 1;

  const tileTasks: Array<{ tx: number; ty: number; promise: Promise<HTMLImageElement | null> }> = [];
  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (tx < 0 || ty < 0 || tx > maxTileIdx || ty > maxTileIdx) continue;
      tileTasks.push({ tx, ty, promise: loadTile(zoom, tx, ty) });
    }
  }

  const loaded = await Promise.all(tileTasks.map(async (t) => ({ ...t, img: await t.promise })));
  for (const t of loaded) {
    if (t.img) {
      const dx = Math.round(t.tx * 256 - topLeftWorldX);
      const dy = Math.round(t.ty * 256 - topLeftWorldY);
      ctx.drawImage(t.img, dx, dy, 256, 256);
    }
  }

  const planMap = new Map(zonePlans.map((zp) => [zp.zone.id, zp]));
  const toCanvasPt = (lat: number, lng: number): [number, number] => [
    lngToWorldX(lng, zoom) - topLeftWorldX,
    latToWorldY(lat, zoom) - topLeftWorldY,
  ];

  // Draw all zones (dim non-focused zones if rendering a single-zone inset)
  for (const z of allZones) {
    if (z.coords.length < 3) continue;
    const isFocused = !focusZoneId || z.id === focusZoneId;
    const pts = z.coords.map(([lat, lng]) => toCanvasPt(lat, lng));

    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();

    ctx.fillStyle = hexToRgba(z.color || "#2f6b4f", isFocused ? 0.36 : 0.14);
    ctx.fill();

    // Crisp white outer halo for visibility over dark forest imagery
    ctx.strokeStyle = isFocused ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.45)";
    ctx.lineWidth = isFocused ? 5.5 : 2.5;
    ctx.stroke();

    ctx.strokeStyle = isFocused ? (focusZoneId ? "#f59e0b" : z.color || "#c8892f") : "rgba(255,255,255,0.6)";
    ctx.lineWidth = isFocused ? 3 : 1.5;
    ctx.stroke();
  }

  // Draw clean floating pill labels for each zone
  ctx.font = "bold 18px Inter, Helvetica, Arial, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  for (const z of targetZones) {
    const [cx, cy] = toCanvasPt(z.centroid[0], z.centroid[1]);
    const plan = planMap.get(z.id);
    const ha = (z.areaM2 / 10000).toFixed(2);
    const label = `${z.name} · ${ha} ha${plan ? ` · ${plan.totalStems} stems` : ""}`;
    const textW = ctx.measureText(label).width;
    const padX = 12;
    const boxW = textW + padX * 2;
    const boxH = 30;

    // Clamp pill inside canvas bounds
    const bx = Math.max(boxW / 2 + 8, Math.min(widthPx - boxW / 2 - 8, cx));
    const by = Math.max(boxH / 2 + 8, Math.min(heightPx - boxH / 2 - 44, cy));

    ctx.fillStyle = "rgba(21, 40, 31, 0.90)";
    ctx.strokeStyle = "rgba(200, 137, 47, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx - boxW / 2, by - boxH / 2, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fbf8f2";
    ctx.fillText(label, bx, by + 0.5);
  }

  // Draw North Arrow (top-right)
  const nx = widthPx - 42;
  const ny = 42;
  ctx.fillStyle = "rgba(21, 40, 31, 0.85)";
  ctx.beginPath();
  ctx.arc(nx, ny, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(226, 180, 107, 0.9)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#e2b46b";
  ctx.beginPath();
  ctx.moveTo(nx, ny - 15);
  ctx.lineTo(nx + 7, ny + 4);
  ctx.lineTo(nx, ny);
  ctx.lineTo(nx - 7, ny + 4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#fbf8f2";
  ctx.font = "bold 12px Inter, Helvetica, Arial, sans-serif";
  ctx.fillText("N", nx, ny + 14);

  // Draw Graphic Scale Bar (bottom-left)
  const metresPerPx = (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, zoom);
  const scaleM = chooseNiceScaleMetres(metresPerPx * 130);
  const scalePx = Math.round(scaleM / metresPerPx);
  const sx = 18;
  const sy = heightPx - 24;

  ctx.fillStyle = "rgba(21, 40, 31, 0.85)";
  ctx.beginPath();
  ctx.roundRect(sx - 8, sy - 22, scalePx + 26, 32, 7);
  ctx.fill();

  ctx.strokeStyle = "#fbf8f2";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx + 4, sy - 4);
  ctx.lineTo(sx + 4, sy);
  ctx.lineTo(sx + 4 + scalePx, sy);
  ctx.lineTo(sx + 4 + scalePx, sy - 4);
  ctx.stroke();

  ctx.fillStyle = "#fbf8f2";
  ctx.font = "bold 13px Inter, Helvetica, Arial, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(scaleM >= 1000 ? `${scaleM / 1000} km` : `${scaleM} m`, sx + 4, sy - 11);

  // Esri Attribution (bottom-right)
  ctx.fillStyle = "rgba(21, 40, 31, 0.78)";
  const attr = "Imagery © Esri & NSW Spatial · Field to Forest Farm";
  ctx.font = "11px Inter, Helvetica, Arial, sans-serif";
  const attrW = ctx.measureText(attr).width + 14;
  ctx.fillRect(widthPx - attrW - 10, heightPx - 24, attrW, 18);
  ctx.fillStyle = "#fbf8f2";
  ctx.textAlign = "right";
  ctx.fillText(attr, widthPx - 17, heightPx - 15);

  return canvas.toDataURL("image/jpeg", 0.92);
}

/** Generate a multi-page Grant-Ready & Nursery-Order Vector PDF with embedded Satellite Maps directly in the browser. */
export async function exportRegenPlanPdf(project: RegenProject, summary: ProjectSummary) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const todayStr = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });

  // Pre-render the overview satellite map + zoomed per-zone maps in parallel
  const [overviewMapUrl, ...zoneMapUrls] = await Promise.all([
    renderZonesMapDataUrl(project.zones, summary.zonePlans, 1280, 660),
    ...summary.zonePlans.map((zp) => renderZonesMapDataUrl(project.zones, summary.zonePlans, 1200, 480, zp.zone.id)),
  ]);

  // ── PAGE 1: COVER, SITE MAP & GRANT EXECUTIVE SUMMARY ──────────────────────
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 46, "F");

  doc.setTextColor(226, 180, 107);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("FIELD TO FOREST FARM  ·  NORTHERN RIVERS NSW", 14, 13);

  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.text("Big Scrub Rainforest Regeneration Plan", 14, 24);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`${project.name || "Untitled Property"}  ·  ${project.lga || "Northern Rivers NSW"}`, 14, 32);
  doc.setFontSize(8.2);
  doc.setTextColor(215, 226, 217);
  doc.text(
    `Generated ${todayStr}  ·  Lowland Rainforest of Subtropical Australia (EPBC Critically Endangered TEC)`,
    14,
    39.5,
  );

  // Property Details Box
  let y = 51;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(225, 216, 198);
  doc.roundedRect(14, y, pageW - 28, 24, 2.5, 2.5, "FD");
  doc.setTextColor(...FOREST);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("PROPERTY & COMPLIANCE DETAILS", 18, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(35, 34, 30);
  doc.setFontSize(8.5);
  doc.text(`Landowner: ${project.ownerName || "—"}`, 18, y + 12);
  doc.text(`Lot / DP: ${project.lotDp || "Not specified"}`, 110, y + 12);
  doc.text(`Address: ${project.address || "Northern Rivers NSW"} (${project.lga || "Lismore City"})`, 18, y + 17.5);
  doc.text(`Coords: ${project.centerLat.toFixed(5)}, ${project.centerLng.toFixed(5)}`, 110, y + 17.5);

  // KPI Summary Strip
  y += 28;
  const kpis = [
    ["Total Regen Area", `${summary.totalAreaHa.toFixed(2)} ha`, `${summary.totalAreaM2.toLocaleString()} m²`],
    ["Total Native Stems", summary.totalStems.toLocaleString(), `${summary.uniqueSpeciesCount} Big Scrub spp.`],
    ["Threatened Species", `${summary.threatenedSpeciesCount} spp.`, `${summary.threatenedStemCount} NSW/EPBC stems`],
    ["Est. Grant Budget", `$${Math.round(summary.estTotalAud).toLocaleString()} AUD`, "Tubestock + guards"],
  ];
  const cardW = (pageW - 28 - 9) / 4;
  kpis.forEach(([title, val, sub], idx) => {
    const x = 14 + idx * (cardW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(218, 208, 189);
    doc.roundedRect(x, y, cardW, 21, 2.5, 2.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(title.toUpperCase(), x + 3, y + 5.5);
    doc.setFontSize(12);
    doc.setTextColor(...FOREST);
    doc.text(val, x + 3, y + 13);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(...MUTED);
    doc.text(sub, x + 3, y + 18.2);
  });

  y += 26;

  // Embedded Satellite Overview Map of all Regen Zones!
  if (overviewMapUrl) {
    const mapW = pageW - 28;
    const mapH = Math.round(mapW * (660 / 1280)); // ~94 mm tall
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...FOREST);
    doc.text("1. Property Regeneration Zone Map (Satellite Imagery)", 14, y);
    y += 3;
    doc.setDrawColor(196, 186, 168);
    doc.setLineWidth(0.4);
    doc.addImage(overviewMapUrl, "JPEG", 14, y, mapW, mapH);
    doc.rect(14, y, mapW, mapH);
    y += mapH + 7;
  }

  // Zone Summary Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...FOREST);
  doc.text("2. Regeneration Zone Summary & Budget", 14, y);

  autoTable(doc, {
    startY: y + 3,
    margin: { left: 14, right: 14 },
    head: [["Zone", "Area (ha / m²)", "Landform & Aspect", "Soil & Elev.", "Grid", "Stems", "Est. AUD"]],
    body: summary.zonePlans.map((zp) => [
      zp.zone.name,
      `${(zp.zone.areaM2 / 10000).toFixed(2)} ha (${zp.zone.areaM2.toLocaleString()} m²)`,
      `${LANDFORM_LABELS[zp.zone.landform]} (${zp.zone.aspect})`,
      `${SOIL_LABELS[zp.zone.soil].split(" (")[0]} · ${zp.zone.elevationM} m`,
      `${zp.gridSpacingM} m`,
      String(zp.totalStems),
      `$${Math.round(zp.estTotalAud).toLocaleString()}`,
    ]),
    styles: { fontSize: 7.6, cellPadding: 2.1 },
    headStyles: { fillColor: FOREST, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: CREAM },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const afterZonesY = ((doc as any).lastAutoTable?.finalY ?? y + 32) + 6;
  if (afterZonesY < pageH - 28) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(45, 44, 40);
    doc.text(
      `Materials Estimate (excl. labour/fencing): Tubestock $${summary.estTubestockAud.toFixed(2)} AUD  +  Guards & Stakes $${summary.estGuardsStakesAud.toFixed(2)} AUD  =  $${summary.estTotalAud.toFixed(2)} AUD`,
      14,
      afterZonesY,
    );
  }

  // ── SECTION 2: ZONE-BY-ZONE PRESCRIPTIONS, INSET MAPS & SPACING GUIDES ─────
  summary.zonePlans.forEach((zp, idx) => {
    doc.addPage();
    doc.setFillColor(...FOREST);
    doc.rect(0, 0, pageW, 20, "F");
    doc.setTextColor(251, 248, 242);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.text(`Zone ${idx + 1}: ${zp.zone.name}`, 14, 13);
    doc.setFontSize(8.8);
    doc.setTextColor(226, 180, 107);
    doc.text(
      `${(zp.zone.areaM2 / 10000).toFixed(2)} ha (${zp.zone.areaM2.toLocaleString()} m²)  ·  ${zp.totalStems} stems  ·  ${zp.gridSpacingM} m grid`,
      pageW - 14,
      13,
      { align: "right" },
    );

    let zy = 25;

    // Zoomed-in satellite inset map for this specific zone
    const insetUrl = zoneMapUrls[idx];
    if (insetUrl) {
      const insetW = pageW - 28;
      const insetH = Math.round(insetW * (480 / 1200)); // ~73 mm tall
      doc.addImage(insetUrl, "JPEG", 14, zy, insetW, insetH);
      doc.setDrawColor(196, 186, 168);
      doc.setLineWidth(0.35);
      doc.rect(14, zy, insetW, insetH);
      zy += insetH + 6;
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(35, 34, 30);
    const descLines = doc.splitTextToSize(zp.ecologicalSummary, pageW - 28);
    doc.text(descLines, 14, zy);
    zy += descLines.length * 4.2 + 2.5;

    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(
      `Canopy: ${CANOPY_LABELS[zp.zone.canopyCondition]}   |   Goal: ${GOAL_LABELS[zp.zone.goal]}   |   Frost: ${zp.zone.frostProne ? "Yes" : "No"}   |   Centroid: ${zp.zone.centroid[0].toFixed(5)}, ${zp.zone.centroid[1].toFixed(5)}`,
      14,
      zy,
    );
    zy += 6;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...FOREST);
    doc.text("Strata Spacing & Ecological Mix Guide", 14, zy);

    autoTable(doc, {
      startY: zy + 2.5,
      margin: { left: 14, right: 14 },
      head: [["Ecological Stratum", "Mix %", "Stems", "Planting Spacing Guide", "Ecological Role"]],
      body: zp.strataBreakdown.map((r) => [r.label, `${r.targetPct}%`, String(r.stems), r.centreSpacingM, r.role]),
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: OCHRE, textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: CREAM },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nextY = ((doc as any).lastAutoTable?.finalY ?? zy + 34) + 6;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...FOREST);
    doc.text(`Prescribed Species List (${zp.allocations.length} locally native species)`, 14, nextY);

    autoTable(doc, {
      startY: nextY + 2.5,
      margin: { left: 14, right: 14 },
      head: [["Botanical Name", "Common Name", "Stratum", "Status", "Spacing", "Qty"]],
      body: zp.allocations.map((a) => [
        a.species.botanicalName,
        a.species.commonName,
        STRATUM_META[a.species.stratum].label.split(" (")[0],
        a.species.conservationStatus === "Least Concern" ? "Native" : a.species.conservationStatus,
        a.recommendedSpacingM,
        String(a.quantity),
      ]),
      styles: { fontSize: 7.6, cellPadding: 1.9 },
      headStyles: { fillColor: FOREST, textColor: 255, fontStyle: "bold" },
      columnStyles: { 0: { fontStyle: "italic" }, 5: { halign: "right", fontStyle: "bold" } },
      alternateRowStyles: { fillColor: CREAM },
    });
  });

  // ── SECTION 3: CONSOLIDATED NURSERY ORDER SHEET ────────────────────────────
  doc.addPage();
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 20, "F");
  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.text("Consolidated Local Nursery Order Sheet (Alphabetical)", 14, 13);

  doc.setTextColor(50, 48, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.6);
  doc.text(
    "Ready to email to Big Scrub Landcare, Firewheel Rainforest Nursery, or Northern Rivers native nurseries. Request locally provenanced Big Scrub / Northern Rivers seed stock.",
    14,
    27,
    { maxWidth: pageW - 28 },
  );

  autoTable(doc, {
    startY: 35,
    margin: { left: 14, right: 14 },
    head: [["Botanical Name", "Common Name", "Stratum", "Pot Size", "Zones", "Qty", "Est. AUD"]],
    body: [
      ...summary.nurseryOrder.map((n) => [
        n.species.botanicalName,
        n.species.commonName,
        STRATUM_META[n.species.stratum].label.split(" (")[0],
        n.species.nurseryPotSize,
        n.zonesUsed.join(", "),
        String(n.totalQuantity),
        `$${n.estSubtotalAud.toFixed(2)}`,
      ]),
      [
        "TOTAL TUBESTOCK ORDER",
        `${summary.uniqueSpeciesCount} species (${summary.threatenedSpeciesCount} threatened)`,
        "",
        "",
        `${project.zones.length} zones`,
        String(summary.totalStems),
        `$${summary.estTubestockAud.toFixed(2)}`,
      ],
    ],
    styles: { fontSize: 7.7, cellPadding: 2.1 },
    headStyles: { fillColor: FOREST, textColor: 255, fontStyle: "bold" },
    columnStyles: {
      0: { fontStyle: "italic" },
      5: { halign: "right", fontStyle: "bold" },
      6: { halign: "right" },
    },
    alternateRowStyles: { fillColor: CREAM },
  });

  // ── SECTION 4: 3-YEAR VMP SITE PREP & MAINTENANCE SCHEDULE ─────────────────
  doc.addPage();
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 20, "F");
  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.text("3-Year Vegetation Management & Maintenance Schedule", 14, 13);

  autoTable(doc, {
    startY: 26,
    margin: { left: 14, right: 14 },
    head: [["Phase", "Timing", "Recommended Big Scrub Best-Practice Actions"]],
    body: getMaintenanceSchedule().map((s) => [s.phase, s.timing, s.tasks]),
    styles: { fontSize: 8.2, cellPadding: 2.8 },
    headStyles: { fillColor: OCHRE, textColor: 255, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 44, fontStyle: "bold" }, 1: { cellWidth: 30 } },
    alternateRowStyles: { fillColor: CREAM },
  });

  // ── SECTION 5: SPECIES INFORMATION & PLANTING NOTES APPENDIX ───────────────
  doc.addPage();
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 20, "F");
  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  doc.text("Species Ecological Fact Sheet & Planting Notes", 14, 13);

  autoTable(doc, {
    startY: 26,
    margin: { left: 14, right: 14 },
    head: [["Species (Botanical / Common)", "Size & Spacing", "Wildlife & Conservation Value", "Planting Notes"]],
    body: summary.nurseryOrder.map((n) => {
      const sp = n.species;
      const badge = sp.conservationStatus !== "Least Concern" ? `\n[${sp.conservationStatus}]` : "";
      const bf = sp.bushFood ? `\nBush food: ${sp.bushFood}` : "";
      return [
        `${sp.botanicalName}\n${sp.commonName} (${sp.family})${badge}`,
        `${sp.matureHeightM}m H × ${sp.matureWidthM}m W\nSpace: ${sp.spacingMinM}–${sp.spacingMaxM}m\nGrowth: ${sp.growthRate}`,
        `${sp.wildlifeValue}${bf}`,
        sp.plantingNotes,
      ];
    }),
    styles: { fontSize: 7.4, cellPadding: 2.2 },
    headStyles: { fillColor: FOREST, textColor: 255, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 44 }, 1: { cellWidth: 28 }, 2: { cellWidth: 54 } },
    alternateRowStyles: { fillColor: CREAM },
  });

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(
      `Field to Forest Farm · Big Scrub Rainforest Regeneration Planner (fieldtoforestfarm.com.au/rainforest/app)`,
      14,
      pageH - 8,
    );
    doc.text(`Page ${i} of ${pageCount}`, pageW - 14, pageH - 8, { align: "right" });
  }

  doc.save(`${safeFilename(project.name)}-big-scrub-regen-plan.pdf`);
}

/** Export consolidated alphabetical nursery order CSV for emailing to local native nurseries. */
export function exportNurseryOrderCsv(project: RegenProject, summary: ProjectSummary) {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "Botanical Name",
    "Common Name",
    "Family",
    "Stratum",
    "Conservation Status",
    "Pot Size",
    "Spacing (m)",
    "Mature Height (m)",
    "Quantity",
    "Est Unit Price (AUD)",
    "Est Subtotal (AUD)",
    "Zones",
    "Wildlife Value",
    "Planting Notes",
  ];
  const rows = summary.nurseryOrder.map((n) => [
    n.species.botanicalName,
    n.species.commonName,
    n.species.family,
    STRATUM_META[n.species.stratum].label,
    n.species.conservationStatus,
    n.species.nurseryPotSize,
    `${n.species.spacingMinM}-${n.species.spacingMaxM}`,
    n.species.matureHeightM,
    n.totalQuantity,
    n.species.estCostAud.toFixed(2),
    n.estSubtotalAud.toFixed(2),
    n.zonesUsed.join(" | "),
    n.species.wildlifeValue,
    n.species.plantingNotes,
  ]);
  const csv = [header.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeFilename(project.name)}-nursery-order.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
