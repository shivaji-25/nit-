# Order-to-Audit System (Kaveri Traditional Snacks, Tamil Nadu)

A full-stack MERN ERP prototype built for a South Indian snack manufacturer in Tamil Nadu. It captures every transaction once at its source—from field salesman mobile order capture (including offline queuing) through production runs, variance alerts, GST invoicing, dispatch, payments, and monthly auditor exports.

## Stack & Why

- **MongoDB + Mongoose (Replica Set Transactions)**: Multi-document writes (purchases, production runs, dispatch, credit-note cancellations) execute atomically inside Mongoose transactions, while the schema separates `BOM` recipes from `Product` pack sizes.
- **Node.js + Express + `decimal.js` + `pdfkit` + `exceljs`**: Integer-paise money arithmetic eliminates floating-point rounding drift, `decimal.js` keeps unit conversions exact (`kg/g`, `litre/ml`, `carton=20 packets`), and native PDF/Excel/CSV builders produce audit-ready GST invoices and GSTR-1/3B reports.
- **React (Vite) + Tailwind CSS + `idb` + Service Worker + `recharts`**: Role-specific workspaces deliver a one-thumb offline-capable PWA for salesmen alongside desktop workflows for Admin, Production, Accountant (read-only), and Owner KPIs.

## Quick Start

### Option 1: One Command via Docker Compose
```bash
docker compose up --build
```
- **Web App (Client)**: `http://localhost:3000`
- **REST API (Server)**: `http://localhost:5000/api`
- **MongoDB Replica Set (`rs0`)**: `localhost:27017` (auto-initiated and auto-seeded on first boot)

### Production deployment

Production startup requires a unique JWT secret and does not seed demo data.

```bash
# Windows PowerShell
Copy-Item .env.production.example .env
# Edit .env and set JWT_SECRET to a long, unique value
docker compose up --build -d
```

The application will be available at `http://localhost:3000`; the API health
check is `http://localhost:5000/api/health`. For an Internet-facing deployment,
place the client behind HTTPS and restrict direct access to port `5000` and
MongoDB (`27017`).

### Option 2: Local Development
```bash
# 1. Server (requires MongoDB replica set / Atlas URI in server/.env)
cd server
npm install
npm run seed
npm run dev

# 2. Client (in a second terminal)
cd client
npm install
npm run dev
```

### Run Automated Tests (including End-to-End Benchmark)
```bash
cd server
npm test
```
Tests run against an isolated single-node `MongoMemoryReplSet` so transaction behaviour is verified without touching live databases.

## Seeded Test Logins

All demo accounts share password **`Pass@123`**:

| Role | Email | Home Screen | Purpose |
| :--- | :--- | :--- | :--- |
| **Salesman A** | `salesman.a@kaverisnacks.in` | `/sales` | Assigned Retailer A (Tamil Nadu), mobile PWA |
| **Salesman B** | `salesman.b@kaverisnacks.in` | `/sales` | Assigned Distributor B (Karnataka), mobile PWA |
| **Admin** | `admin@kaverisnacks.in` | `/admin` | Order verification, GST invoice, dispatch, payments, business masters, team accounts, BOM, factory and invoice settings |
| **Production** | `production@kaverisnacks.in` | `/production` | Material receipts, production runs, variance & stock ledger |
| **Accountant** | `accountant@kaverisnacks.in` | `/reports` | Strictly read-only reports hub & XLSX/CSV/PDF exports |
| **Owner** | `owner@kaverisnacks.in` | `/dashboard` | KPIs, cost vs margin chart, variance alerts, audit trail |

## Features by Tier

- **Must (Core Ledger & Benchmark)**:
  - JWT authentication + strict API & UI RBAC across all 5 roles
  - Pack-independent `BOM` + `unitService` (`decimal.js`) + `StockMovement` immutable ledger
  - Transactional Purchases (weighted-average cost), Production Runs (`production_issue`, `production_wastage`, `production_output`), and Variance Engine (configurable tolerance, default 3%)
  - Salesman Orders, Admin stock-availability verification (`Sufficient` / `Shortage of N packets`), FY atomic GST invoices (`CGST+SGST` vs `IGST`), Dispatch, Credit Note cancellations, Payments & Ageing (`0-30`, `31-60`, `61-90`, `90+`), and M13 Reports + XLSX/CSV/PDF exports
- **Should (Audit & Usability)**:
  - `AuditLog` (`before`/`after`, user, timestamp) on edits to Production Runs, Orders, Invoices, Dispatches, and Credit Notes
  - `pdfkit` Tax Invoice PDFs + WhatsApp share link
  - Salesman PWA offline order capture (`idb` + Service Worker) with `"Pending sync"` chip and idempotent reconnect sync
  - Owner Dashboard with `recharts` cost-vs-selling-price bar chart and stock bars
- **Stretch (Multi-Pack Scalability)**:
  - `BOM` is anchored to bulk batch weight (`40 kg`) rather than pack count so adding a `500 g` product automatically scales to `80 packets/batch` without duplicating recipes

## Benchmark Verification Numbers (Murukku 200 g)

Verified automatically in `server/tests/benchmark.e2e.test.js`:

1. **Opening + Purchase**: Flour `100 kg @ Rs 42` (`Rs 4,200`) + `60 kg @ Rs 45` (`Rs 2,700`) = `160 kg` valued at `Rs 6,900` (**weighted average = `Rs 43.125/kg`**).
2. **Production Run (1 batch, expected 200 packets)**:
   - Flour issued `40 kg` (`0%` var, OK, `Rs 1,725.00`)
   - Cooking oil issued `10.5 L` (`+5.0%` var, **Flagged > 3%**, `Rs 1,470.00`)
   - Salt & spice mix `1.2 kg` (`0%` var, OK, `Rs 240.00`)
   - Good output `188` packets vs `200` expected (**Yield `-6.0%`, Flagged > 3%**)
   - Damaged pouches `6` pcs (`production_wastage`, `Rs 15.00`) + good pouches `188` pcs (`Rs 470.00`) + cartons `9` pcs (`Rs 135.00`)
   - **Closing Stock after Run**: Flour **`120 kg`**, Oil **`19.5 L`**, Pouches **`306 pcs`**, Cartons **`21 pcs`**, Finished Murukku 200 g **`238 packets`** (`50 + 188`).
3. **Retailer A Order, GST Invoice & Dispatch**:
   - `150` packets @ `Rs 50.00` = **`Rs 7,500.00`** taxable + **`Rs 187.50` CGST (2.5%)** + **`Rs 187.50` SGST (2.5%)** = **`Rs 7,875.00`**
   - After dispatch: Finished Murukku 200 g closing = **`88 packets`** (`238 - 150`).
4. **Distributor B Order (Karnataka)**:
   - `120` packets ordered vs `88` available -> **`Shortage of 32 packets`** flagged, **`IGST` (5%)** previewed.
5. **Payment**:
   - `Rs 4,000.00` collected from Retailer A -> Outstanding = **`Rs 3,875.00`**.
6. **Costing & Valuation Method**:
   - **Valuation Method**: Perpetual **Weighted Average** derived from `StockMovement` (`sum(valueInPaise - valueOutPaise) / sum(qtyIn - qtyOut)`).
   - **Overhead Allocation Rule**: Direct production overheads (`Rs 1,200` labour + `Rs 600` power/gas = `Rs 1,800`) are allocated **proportionally across actual good packets produced** (`188`).
   - **Cost per Packet**:
     - Raw materials: `Rs 1,725.00 + Rs 1,470.00 + Rs 240.00 = Rs 3,435.00`
     - Packaging (188 good pouches + 6 damaged pouches + 9 cartons): `Rs 470.00 + Rs 15.00 + Rs 135.00 = Rs 620.00`
     - Total material cost = `Rs 4,055.00` (`405,500` paise)
     - Overheads = `Rs 1,800.00` (`180,000` paise)
     - Total run cost = `Rs 5,855.00` (`585,500` paise)
     - **Cost per good packet** = `585,500 / 188` = **`3,114` paise (`Rs 31.14`)** vs `Rs 50.00` selling price (**`Rs 18.86` margin / `37.72%`**).

## Assumptions & Known Gaps

- **Assumptions**:
  - Finished goods opening stock (`50` packets) is seeded at a baseline valuation of `Rs 30.00/pkt`; subsequent production output enters at actual weighted-average run cost.
  - Damaged pouches (`6 pcs`) are absorbed into the production run's material cost as normal process wastage so good output bears full batch cost.
  - Sales prices on orders/invoices are pre-tax (`Rs 50.00` + 5% GST).
- **Known Gaps (Prototype Scope)**:
  - Purchase GST input-tax credit (ITC) and purchase returns are out of scope (purchases capture landed material rates directly).
  - Multi-warehouse / bin-level batch FEFO expiry picking is modelled on `StockMovement` fields (`batchNo`, `expiry`) but UI currently operates on a single factory store.
  - Automated push notifications for offline sync conflicts are surfaced on-screen via toast rather than background push.
