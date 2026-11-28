# Field to Forest — Big Scrub Rainforest Regeneration Planner (`/rainforest/app`)

Free interactive Big Scrub subtropical rainforest regeneration planner for Northern Rivers / Northeast NSW landowners, running 100% free on **Cloudflare Workers + D1 (`canopy-db`) + React + Leaflet + jsPDF** at `https://fieldtoforestfarm.com.au/rainforest/app`.

## Key Features
- **Unified Field to Forest Landowner SSO:** Shares `users`, `sessions`, `password_resets`, and an `HttpOnly` `Path=/` session cookie (`ftf_landowner_session`) with Canopy (`/permaculture/app`).
- **Interactive Satellite & NSW Cadastre Map:** Look up NSW Lot/DP parcels directly from NSW Spatial Services, draw multiple Regen Zones, and auto-calculate area (ha/m²), perimeter, and elevation (m ASL).
- **118-Species Authentic Big Scrub Flora Database & Deterministic Engine:** Programmatically scores every species by landform (riparian, ridge, gully, floodplain, waterlogged, slope, edge), soil type, aspect, elevation, canopy state, frost/wind exposure, Myrtle Rust risk, and project goal — generating exact stem counts and strata spacing guides.
- **Grant-Ready PDF & Alphabetical Nursery Order CSV:** Client-side vector PDF with Executive Summary, Zone Prescriptions & Spacing Guides, Consolidated Nursery Order Sheet, 3-Year VMP Maintenance Schedule, and Species Fact Sheet Appendix.
