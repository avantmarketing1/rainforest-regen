import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import { Compass, Layers, Loader2, MapPin, Pencil, Search } from "lucide-react";
import { api } from "../api";
import { computePolygonMetrics } from "../engine/recommendationEngine";
import type { RegenZone, ZonePlan } from "../types";

interface Props {
  center: [number, number];
  zones: RegenZone[];
  zonePlans: ZonePlan[];
  selectedZoneId: string | null;
  onSelectZone: (id: string) => void;
  onCreateZone: (coords: Array<[number, number]>, metrics: { areaM2: number; perimeterM: number; centroid: [number, number] }, elevationM: number) => void;
  onUpdateZoneGeometry: (id: string, coords: Array<[number, number]>, metrics: { areaM2: number; perimeterM: number; centroid: [number, number] }) => void;
  onLotFound?: (info: { lotDp: string; center: [number, number] }) => void;
}

export function RegenMap({
  center,
  zones,
  zonePlans,
  selectedZoneId,
  onSelectZone,
  onCreateZone,
  onUpdateZoneGeometry,
  onLotFound,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const zoneLayerRef = useRef<L.LayerGroup | null>(null);
  const parcelLayerRef = useRef<L.LayerGroup | null>(null);
  const satTileRef = useRef<L.TileLayer | null>(null);
  const osmTileRef = useRef<L.TileLayer | null>(null);

  const [basemap, setBasemap] = useState<"satellite" | "topo">("satellite");
  const [drawing, setDrawing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);

  // Keep latest callbacks in refs so Leaflet event listeners never go stale
  const onCreateRef = useRef(onCreateZone);
  const onUpdateRef = useRef(onUpdateZoneGeometry);
  const onSelectRef = useRef(onSelectZone);
  onCreateRef.current = onCreateZone;
  onUpdateRef.current = onUpdateZoneGeometry;
  onSelectRef.current = onSelectZone;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom: 16,
      maxZoom: 19,
      zoomControl: true,
    });

    const sat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles © Esri & NSW Imagery", maxZoom: 19 },
    ).addTo(map);

    const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
    });

    satTileRef.current = sat;
    osmTileRef.current = osm;
    parcelLayerRef.current = L.layerGroup().addTo(map);
    zoneLayerRef.current = L.layerGroup().addTo(map);

    // Configure Geoman drawing controls
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pm = (map as any).pm;
    if (pm) {
      pm.addControls({
        position: "topleft",
        drawMarker: false,
        drawCircleMarker: false,
        drawPolyline: false,
        drawRectangle: true,
        drawPolygon: true,
        drawCircle: false,
        drawText: false,
        editMode: true,
        dragMode: false,
        cutPolygon: false,
        removalMode: false,
        rotateMode: false,
      });

      map.on("pm:drawstart", () => setDrawing(true));
      map.on("pm:drawend", () => setDrawing(false));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map.on("pm:create", async (e: any) => {
        const layer = e.layer as L.Polygon;
        const latlngs = (layer.getLatLngs()[0] as L.LatLng[]) || [];
        const coords: Array<[number, number]> = latlngs.map((ll) => [
          Number(ll.lat.toFixed(6)),
          Number(ll.lng.toFixed(6)),
        ]);
        map.removeLayer(layer); // React state renders the styled managed layer
        if (coords.length < 3) return;
        const metrics = computePolygonMetrics(coords);
        let elev = 120;
        try {
          const r = await api.lookupElevation(metrics.centroid[0], metrics.centroid[1]);
          elev = r.elevationM;
        } catch {
          /* default 120m */
        }
        onCreateRef.current(coords, metrics, elev);
      });
    }

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemaps cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !satTileRef.current || !osmTileRef.current) return;
    if (basemap === "satellite") {
      if (map.hasLayer(osmTileRef.current)) map.removeLayer(osmTileRef.current);
      if (!map.hasLayer(satTileRef.current)) satTileRef.current.addTo(map);
    } else {
      if (map.hasLayer(satTileRef.current)) map.removeLayer(satTileRef.current);
      if (!map.hasLayer(osmTileRef.current)) osmTileRef.current.addTo(map);
    }
  }, [basemap]);

  // Render all zones onto map
  useEffect(() => {
    const group = zoneLayerRef.current;
    if (!group) return;
    group.clearLayers();

    const planMap = new Map(zonePlans.map((zp) => [zp.zone.id, zp]));

    for (const z of zones) {
      if (z.coords.length < 3) continue;
      const isSelected = z.id === selectedZoneId;
      const plan = planMap.get(z.id);

      const poly = L.polygon(z.coords, {
        color: isSelected ? "#f59e0b" : z.color || "#34d399",
        weight: isSelected ? 3.5 : 2,
        fillColor: z.color || "#2f6b4f",
        fillOpacity: isSelected ? 0.36 : 0.24,
      });

      const ha = (z.areaM2 / 10000).toFixed(2);
      const label = `${z.name} · ${ha} ha${plan ? ` · ${plan.totalStems} stems` : ""}`;
      poly.bindTooltip(label, { permanent: true, direction: "center", className: "regen-zone-tooltip" });

      poly.on("click", () => onSelectRef.current(z.id));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      poly.on("pm:edit", (ev: any) => {
        const edited = ev.target as L.Polygon;
        const ring = (edited.getLatLngs()[0] as L.LatLng[]) || [];
        const nextCoords: Array<[number, number]> = ring.map((ll) => [
          Number(ll.lat.toFixed(6)),
          Number(ll.lng.toFixed(6)),
        ]);
        if (nextCoords.length >= 3) {
          onUpdateRef.current(z.id, nextCoords, computePolygonMetrics(nextCoords));
        }
      });

      poly.addTo(group);
    }
  }, [zones, zonePlans, selectedZoneId]);

  const startDrawingPolygon = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pm = (mapRef.current as any)?.pm;
    if (!pm) return;
    if (drawing) {
      pm.disableDraw();
      setDrawing(false);
    } else {
      pm.enableDraw("Polygon", {
        snappable: true,
        snapDistance: 15,
        pathOptions: { color: "#c8892f", fillColor: "#2f6b4f", fillOpacity: 0.3 },
      });
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || !mapRef.current) return;
    setSearching(true);
    setSearchMsg(null);
    try {
      // 1. Check if NSW Lot/DP format
      if (/\b(DP|SP)\s*\d+/i.test(q)) {
        const lot = await api.lookupLotDp(q);
        parcelLayerRef.current?.clearLayers();
        const parcelPoly = L.polygon(lot.polygon, {
          color: "#f59e0b",
          weight: 2.5,
          dashArray: "6 5",
          fillOpacity: 0.04,
          interactive: false,
        }).addTo(parcelLayerRef.current!);
        mapRef.current.fitBounds(parcelPoly.getBounds(), { padding: [36, 36] });
        setSearchMsg(`Found NSW parcel ${lot.lotDp}`);
        onLotFound?.({ lotDp: lot.lotDp, center: lot.center });
      } else {
        // 2. General Northern Rivers NSW address / town search via Nominatim
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=au&q=${encodeURIComponent(q + ", NSW, Australia")}`,
        );
        const hits = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
        if (!hits.length) {
          setSearchMsg("Location not found — try a Northern Rivers town or NSW Lot/DP (e.g. Lot 12 DP 755684).");
        } else {
          const lat = Number(hits[0].lat);
          const lng = Number(hits[0].lon);
          mapRef.current.setView([lat, lng], 16);
          setSearchMsg(hits[0].display_name.split(",").slice(0, 2).join(", "));
        }
      }
    } catch (err) {
      setSearchMsg((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const locateMe = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 17),
      () => setSearchMsg("Could not read GPS location."),
    );
  };

  return (
    <div className="relative h-full min-h-[440px] lg:min-h-[620px] rounded-2xl overflow-hidden border border-[#dfd5c2] dark:border-[#26382f] shadow-sm">
      {/* Floating Search & Action Bar */}
      <div className="absolute top-3 left-14 right-3 z-[400] flex flex-wrap items-center gap-2 pointer-events-none">
        <form onSubmit={handleSearch} className="pointer-events-auto flex items-center bg-white/95 dark:bg-[#141f1a]/95 backdrop-blur rounded-full shadow-md border border-[#dcd2be] dark:border-[#2f453a] px-3 py-1.5 flex-1 min-w-[210px] max-w-md">
          <Search className="w-4 h-4 text-[#6e6a60] dark:text-[#9eb0a3] mr-2 shrink-0" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find NSW Lot/DP (e.g. Lot 12 DP 755684) or address…"
            className="w-full text-xs bg-transparent focus:outline-none text-[#22211d] dark:text-[#eef3ec] placeholder:text-[#7c7669] dark:placeholder:text-[#84998b]"
          />
          <button type="submit" disabled={searching} className="text-xs font-bold text-[#1f3a2e] dark:text-[#a8d8ba] px-2 hover:text-[#c8892f]">
            {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Go"}
          </button>
        </form>

        <button
          type="button"
          onClick={startDrawingPolygon}
          className={`pointer-events-auto ftf-btn shadow-md !py-2 !px-3.5 !text-xs ${
            drawing ? "bg-amber-600 text-white animate-pulse" : "ftf-btn-ochre"
          }`}
        >
          <Pencil className="w-3.5 h-3.5" />
          {drawing ? "Click points on map (click 1st point to finish)" : "+ Draw Regen Zone"}
        </button>

        <button
          type="button"
          onClick={() => setBasemap((b) => (b === "satellite" ? "topo" : "satellite"))}
          className="pointer-events-auto ftf-btn bg-white/95 dark:bg-[#141f1a]/95 text-[#1f3a2e] dark:text-[#eef3ec] border border-[#dcd2be] dark:border-[#2f453a] shadow-md !py-2 !px-3 !text-xs"
          title="Toggle Satellite / Street Map"
        >
          <Layers className="w-3.5 h-3.5" />
          {basemap === "satellite" ? "Satellite" : "Street / Topo"}
        </button>

        <button
          type="button"
          onClick={locateMe}
          className="pointer-events-auto ftf-btn bg-white/95 dark:bg-[#141f1a]/95 text-[#1f3a2e] dark:text-[#eef3ec] border border-[#dcd2be] dark:border-[#2f453a] shadow-md !p-2"
          title="Zoom to my GPS location"
        >
          <Compass className="w-4 h-4" />
        </button>
      </div>

      {searchMsg ? (
        <div className="absolute bottom-3 left-3 z-[400] bg-[#1f3a2e]/95 text-[#fbf8f2] text-xs px-3 py-1.5 rounded-full shadow flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-[#e2b46b]" />
          {searchMsg}
        </div>
      ) : null}

      <div ref={containerRef} className="w-full h-full min-h-[440px] lg:min-h-[620px]" />
    </div>
  );
}
