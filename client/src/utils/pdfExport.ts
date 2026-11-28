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
import type { ProjectSummary, RegenProject } from "../types";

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

/** Generate a multi-page Grant-Ready & Nursery-Order Vector PDF directly in the browser (100% free). */
export function exportRegenPlanPdf(project: RegenProject, summary: ProjectSummary) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const todayStr = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });

  // ── PAGE 1: COVER & GRANT EXECUTIVE SUMMARY ────────────────────────────────
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 56, "F");

  doc.setTextColor(226, 180, 107);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("FIELD TO FOREST FARM  ·  NORTHERN RIVERS NSW", 16, 16);

  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("Big Scrub Rainforest Regeneration Plan", 16, 29);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`${project.name || "Untitled Property"}  ·  ${project.lga || "Northern Rivers NSW"}`, 16, 38);
  doc.setFontSize(9);
  doc.setTextColor(215, 226, 217);
  doc.text(
    `Generated ${todayStr}  ·  Ecological Community: Lowland Rainforest of Subtropical Australia (EPBC Critically Endangered TEC)`,
    16,
    47,
  );

  // Property Details Box
  let y = 64;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(225, 216, 198);
  doc.roundedRect(14, y, pageW - 28, 30, 3, 3, "FD");
  doc.setTextColor(...FOREST);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("PROPERTY & COMPLIANCE DETAILS", 19, y + 7);

  doc.setFont("helvetica", "normal");
  doc.setTextColor(35, 34, 30);
  doc.setFontSize(9);
  doc.text(`Landowner / Applicant: ${project.ownerName || "—"}`, 19, y + 14);
  doc.text(`Lot / DP: ${project.lotDp || "Not specified"}`, 110, y + 14);
  doc.text(`Property Address: ${project.address || "Northern Rivers NSW"}`, 19, y + 20);
  doc.text(`LGA: ${project.lga || "Lismore City"}`, 110, y + 20);
  doc.text(
    `Coordinates: ${project.centerLat.toFixed(5)}, ${project.centerLng.toFixed(5)} (GDA94/WGS84)`,
    19,
    y + 26,
  );
  doc.text(`Total Zones: ${project.zones.length}`, 110, y + 26);

  // KPI Summary Strip
  y += 37;
  const kpis = [
    ["Total Regen Area", `${summary.totalAreaHa.toFixed(2)} ha`, `${summary.totalAreaM2.toLocaleString()} m²`],
    ["Total Native Stems", summary.totalStems.toLocaleString(), `${summary.uniqueSpeciesCount} Big Scrub species`],
    ["Threatened Species", `${summary.threatenedSpeciesCount} spp.`, `${summary.threatenedStemCount} NSW/EPBC stems`],
    ["Est. Grant Budget", `$${Math.round(summary.estTotalAud).toLocaleString()} AUD`, "Tubestock + guards/stakes"],
  ];
  const cardW = (pageW - 28 - 9) / 4;
  kpis.forEach(([title, val, sub], idx) => {
    const x = 14 + idx * (cardW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(218, 208, 189);
    doc.roundedRect(x, y, cardW, 24, 2.5, 2.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(title.toUpperCase(), x + 3.5, y + 6);
    doc.setFontSize(13);
    doc.setTextColor(...FOREST);
    doc.text(val, x + 3.5, y + 14.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(sub, x + 3.5, y + 20.5);
  });

  // Zone Summary Table
  y += 32;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...FOREST);
  doc.text("1. Regeneration Zone Summary", 14, y);

  autoTable(doc, {
    startY: y + 4,
    margin: { left: 14, right: 14 },
    head: [["Zone", "Area (ha / m²)", "Landform & Aspect", "Soil & Elev.", "Grid", "Stems", "Est. AUD"]],
    body: summary.zonePlans.map((zp) => [
      zp.zone.name,
      `${(zp.zone.areaM2 / 10000).toFixed(2)} ha\n(${zp.zone.areaM2.toLocaleString()} m²)`,
      `${LANDFORM_LABELS[zp.zone.landform]}\n${zp.zone.aspect} aspect`,
      `${SOIL_LABELS[zp.zone.soil].split(" (")[0]}\n${zp.zone.elevationM} m ASL`,
      `${zp.gridSpacingM} m`,
      String(zp.totalStems),
      `$${Math.round(zp.estTotalAud).toLocaleString()}`,
    ]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: FOREST, textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: CREAM },
  });

  // Budget Breakdown Note
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const afterZonesY = ((doc as any).lastAutoTable?.finalY ?? y + 40) + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...FOREST);
  doc.text("Estimated Materials Budget (Excl. Labour & Fencing)", 14, afterZonesY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(45, 44, 40);
  doc.text(
    `• Locally Provenanced Big Scrub Tubestock (${summary.totalStems.toLocaleString()} stems): $${summary.estTubestockAud.toFixed(2)} AUD`,
    16,
    afterZonesY + 6,
  );
  doc.text(
    `• Tree Guards & Bamboo Stakes (estimated $2.40 per tree/shrub stem): $${summary.estGuardsStakesAud.toFixed(2)} AUD`,
    16,
    afterZonesY + 11.5,
  );
  doc.setFont("helvetica", "bold");
  doc.text(`• Combined Materials Estimate: $${summary.estTotalAud.toFixed(2)} AUD`, 16, afterZonesY + 17);

  if (project.notes?.trim()) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    const wrapped = doc.splitTextToSize(`Site Notes: ${project.notes.trim()}`, pageW - 28);
    doc.text(wrapped, 14, afterZonesY + 25);
  }

  // ── SECTION 2: ZONE-BY-ZONE PRESCRIPTIONS & SPACING GUIDES ─────────────────
  summary.zonePlans.forEach((zp, idx) => {
    doc.addPage();
    doc.setFillColor(...FOREST);
    doc.rect(0, 0, pageW, 22, "F");
    doc.setTextColor(251, 248, 242);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`Zone ${idx + 1}: ${zp.zone.name}`, 14, 14);
    doc.setFontSize(9);
    doc.setTextColor(226, 180, 107);
    doc.text(
      `${(zp.zone.areaM2 / 10000).toFixed(2)} ha (${zp.zone.areaM2.toLocaleString()} m²)  ·  ${zp.totalStems} stems  ·  ${zp.gridSpacingM} m grid`,
      pageW - 14,
      14,
      { align: "right" },
    );

    let zy = 30;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(35, 34, 30);
    const descLines = doc.splitTextToSize(zp.ecologicalSummary, pageW - 28);
    doc.text(descLines, 14, zy);
    zy += descLines.length * 4.5 + 3;

    doc.setFontSize(8.2);
    doc.setTextColor(...MUTED);
    doc.text(
      `Canopy Condition: ${CANOPY_LABELS[zp.zone.canopyCondition]}   |   Goal: ${GOAL_LABELS[zp.zone.goal]}   |   Frost-prone: ${zp.zone.frostProne ? "Yes" : "No"}   |   Centroid: ${zp.zone.centroid[0].toFixed(5)}, ${zp.zone.centroid[1].toFixed(5)}`,
      14,
      zy,
    );
    zy += 7;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...FOREST);
    doc.text("Strata Spacing & Ecological Mix Guide", 14, zy);

    autoTable(doc, {
      startY: zy + 3,
      margin: { left: 14, right: 14 },
      head: [["Ecological Stratum", "Mix %", "Stems", "Planting Spacing Guide", "Ecological Role"]],
      body: zp.strataBreakdown.map((r) => [r.label, `${r.targetPct}%`, String(r.stems), r.centreSpacingM, r.role]),
      styles: { fontSize: 7.8, cellPadding: 2.2 },
      headStyles: { fillColor: OCHRE, textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: CREAM },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nextY = ((doc as any).lastAutoTable?.finalY ?? zy + 36) + 7;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...FOREST);
    doc.text(`Prescribed Species List (${zp.allocations.length} locally native species)`, 14, nextY);

    autoTable(doc, {
      startY: nextY + 3,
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
      styles: { fontSize: 7.8, cellPadding: 2 },
      headStyles: { fillColor: FOREST, textColor: 255, fontStyle: "bold" },
      columnStyles: { 0: { fontStyle: "italic" }, 5: { halign: "right", fontStyle: "bold" } },
      alternateRowStyles: { fillColor: CREAM },
    });
  });

  // ── SECTION 3: CONSOLIDATED NURSERY ORDER SHEET ────────────────────────────
  doc.addPage();
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 22, "F");
  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Consolidated Local Nursery Order Sheet (Alphabetical)", 14, 14);

  doc.setTextColor(50, 48, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.text(
    "Ready to send to Big Scrub Landcare, Firewheel Rainforest Nursery, or Northern Rivers community native nurseries. Request locally provenanced Big Scrub / Northern Rivers seed stock.",
    14,
    29,
    { maxWidth: pageW - 28 },
  );

  autoTable(doc, {
    startY: 38,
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
    styles: { fontSize: 7.8, cellPadding: 2.2 },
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
  doc.rect(0, 0, pageW, 22, "F");
  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("3-Year Vegetation Management & Maintenance Schedule", 14, 14);

  autoTable(doc, {
    startY: 28,
    margin: { left: 14, right: 14 },
    head: [["Phase", "Timing", "Recommended Big Scrub Best-Practice Actions"]],
    body: getMaintenanceSchedule().map((s) => [s.phase, s.timing, s.tasks]),
    styles: { fontSize: 8.3, cellPadding: 3 },
    headStyles: { fillColor: OCHRE, textColor: 255, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 44, fontStyle: "bold" }, 1: { cellWidth: 30 } },
    alternateRowStyles: { fillColor: CREAM },
  });

  // ── SECTION 5: SPECIES INFORMATION & PLANTING NOTES APPENDIX ───────────────
  doc.addPage();
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 22, "F");
  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Species Ecological Fact Sheet & Planting Notes", 14, 14);

  autoTable(doc, {
    startY: 28,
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
    styles: { fontSize: 7.4, cellPadding: 2.3 },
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
