# System Design — Order-to-Audit System

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Order : "places (salesman)"
    User ||--o{ Customer : "assigned to"
    User ||--o{ StockMovement : "posts"
    User ||--o{ AuditLog : "records"

    BOM ||--o{ Product : "shared by pack sizes"
    RawMaterial ||--o{ BOM : "ingredient line"
    PackagingItem ||--o{ Product : "pouch & carton"

    Product ||--o{ PriceList : "priced in"
    Customer ||--o{ PriceList : "optional override"

    Supplier ||--o{ Purchase : "supplies"
    Purchase ||--o{ StockMovement : "purchase"

    Product ||--o{ ProductionRun : "produces"
    BOM ||--o{ ProductionRun : "planned from"
    ProductionRun ||--o{ StockMovement : "issue / wastage / output"

    Customer ||--o{ Order : "orders"
    Order ||--o| Invoice : "converted to"
    Invoice ||--o{ StockMovement : "dispatch"
    Invoice ||--o| CreditNote : "cancelled via"
    CreditNote ||--o{ StockMovement : "return"
    Invoice ||--o{ Payment : "settled by"
```

## 2. Ledger-Derived Stock & Pack-Independent BOM

### Derived Stock Balances (Rule 1 & Rule 2)
No master model (`RawMaterial`, `PackagingItem`, `Product`) stores a mutable stock quantity or rate. Every state-changing event appends immutable records to `StockMovement` linked by `(sourceDocType, sourceDocId)` inside a single Mongoose transaction:
- **Balance**: `closingQty = sum(qtyIn - qtyOut)` where `opening` and receipts (`purchase`, `production_output`, `return`) write `qtyIn`, issues (`production_issue`, `production_wastage`, `dispatch`) write `qtyOut`, and `adjustment` writes either.
- **Unit Normalization**: All incoming/outgoing quantities convert via `unitService.convert(qty, fromUnit, item.baseUnit)` using `decimal.js` (`kg <-> g`, `litre <-> ml`, `carton = 20 packets`) before persisting, preventing unit mismatch or float error.
- **Stock Verification**: Admin order verification queries live `getBalance(productId)` to display `"Sufficient"` or `"Shortage of N packets"` before approval and prevents dispatching unstocked goods.

### Pack-Independent BOM Computation (Rule 8)
To allow multiple pack sizes (e.g., **200 g** and **500 g**) to share one recipe without duplication:
1. `BOM` stores bulk batch yield (`batchOutputWeight = 40`, `batchOutputUnit = 'kg'`) and raw ingredient lines per batch (`40 kg` flour, `10 L` oil, `1.2 kg` spice mix).
2. `Product` stores pack specifics (`packSize`, `unit`, `pouchItem`, `cartonItem`, `packetsPerCarton`, `bom`).
3. For any run of `B` batches, `bomService.getBomForProduct` computes:
   $$\text{expectedOutputPackets} = B \times \frac{\text{convert}(\text{batchOutputWeight}, \text{batchOutputUnit}, \text{product.unit})}{\text{product.packSize}}$$
   For `40 kg` batch weight: `200 g` yields `40,000 / 200 = 200` packets; `500 g` yields `40,000 / 500 = 80` packets using the exact same `BOM`.
4. BOM writes require at least one active, existing ingredient and a unit compatible with its catalog base unit. Product links are checked against the BOM output unit, with an optional packet-count fallback for outputs that cannot be converted to the product unit. Deactivation and product unlinking are transactional, and inactive BOMs cannot be used for production plans.

## 3. Costing, Valuation & Variance Engine

- **Perpetual Weighted Average Valuation**: Each `StockMovement` records integer `valueInPaise` or `valueOutPaise`. On purchase, `valueInPaise = round(qty * ratePaise)`. On any issue/wastage, `stockService.postMovement` computes current inventory value `V` and quantity `Q` inside the transaction and values the issue at `round(V * qtyOut / Q)` paise using `decimal.js` (e.g., Flour `(420,000 + 270,000) / 160 = Rs 43.125/kg`; `40 kg` issue = `Rs 1,725.00`).
- **Production Costing & Proportional Overhead Allocation**:
  - `materialCostPaise` sums weighted-average cost of issued raw materials, good pouches (`actualGoodOutput`), damaged pouches (`production_wastage`), and `cartonsUsed`.
  - Overheads (`labourPaise + powerGasPaise`) are added to `materialCostPaise` to form `totalCostPaise` and allocated proportionally across good packets produced:
    $$\text{costPerPacketPaise} = \text{round}\left(\frac{\text{materialCostPaise} + \text{labourPaise} + \text{powerGasPaise}}{\text{actualGoodOutput}}\right)$$
  - `production_output` enters finished inventory valued at `totalCostPaise`, and overhead updates via `PUT /api/production-runs/:id` atomically sync the ledger entry and log before/after snapshots to `AuditLog`.
- **Production Run Integrity & Review**: Run dates, finite non-negative material quantities, overheads, and whole-number packet/carton counts are validated before posting. Damaged pouches and cartons are persisted as packaging wastage movements and in the run record; run details are available from the production history.
- **Variance Alerts**: `varianceService` computes `((actual - planned) / planned) * 100` for each material and for packet yield, flagging items strictly exceeding `Settings.varianceTolerancePct` (default `3%`).
