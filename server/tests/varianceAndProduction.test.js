const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');
const RawMaterial = require('../src/models/RawMaterial');
const PackagingItem = require('../src/models/PackagingItem');
const Product = require('../src/models/Product');
const Supplier = require('../src/models/Supplier');
const BOM = require('../src/models/BOM');
const AuditLog = require('../src/models/AuditLog');
const ProductionRun = require('../src/models/ProductionRun');
const { StockMovement } = require('../src/models/StockMovement');
const stockService = require('../src/services/stockService');
const varianceService = require('../src/services/varianceService');

describe('Phase 4: Variance Engine & Production Runs (M7)', () => {
  let tokens = {};
  let flour, oil, spice, pouch, carton, product, bom, supplier;

  beforeEach(async () => {
    const passwordHash = await User.hashPassword('Pass@123');
    for (const role of ROLES) {
      await User.create({
        name: `${role} User`,
        email: `${role}@kaverisnacks.in`,
        passwordHash,
        role,
      });
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: `${role}@kaverisnacks.in`, password: 'Pass@123' });
      tokens[role] = res.body.token;
    }

    flour = await RawMaterial.create({ name: 'Flour', baseUnit: 'kg' });
    oil = await RawMaterial.create({ name: 'Cooking oil', baseUnit: 'litre' });
    spice = await RawMaterial.create({ name: 'Salt and spice mix', baseUnit: 'kg' });
    pouch = await PackagingItem.create({ name: '200 g pouch', baseUnit: 'piece' });
    carton = await PackagingItem.create({ name: 'Carton', baseUnit: 'piece' });

    bom = await BOM.create({
      name: 'Murukku Base Batch',
      batchOutputWeight: 40,
      batchOutputUnit: 'kg',
      lines: [
        { item: flour._id, itemType: 'raw', qtyPerBatch: 40, unit: 'kg' },
        { item: oil._id, itemType: 'raw', qtyPerBatch: 10, unit: 'litre' },
        { item: spice._id, itemType: 'raw', qtyPerBatch: 1.2, unit: 'kg' },
      ],
    });

    product = await Product.create({
      name: 'Murukku 200 g',
      packSize: 200,
      unit: 'g',
      hsn: '21069099',
      gstRate: 5,
      sellingPricePaise: 5000,
      bom: bom._id,
      pouchItem: pouch._id,
      cartonItem: carton._id,
      packetsPerCarton: 20,
    });

    supplier = await Supplier.create({ name: 'Erode Mill', state: 'Tamil Nadu' });
  });

  test('varianceService flags strictly beyond tolerance and respects custom settings', () => {
    expect(varianceService.computeVariance(10, 10.5, 3)).toEqual({
      variancePct: 5,
      flagged: true,
    });
    expect(varianceService.computeVariance(200, 188, 3)).toEqual({
      variancePct: -6,
      flagged: true,
    });
    expect(varianceService.computeVariance(100, 103, 3)).toEqual({
      variancePct: 3,
      flagged: false,
    });
    expect(varianceService.computeVariance(10, 10.5, 6)).toEqual({
      variancePct: 5,
      flagged: false,
    });
  });

  test('Benchmark production run posts all ledger movements, flags variances, updates overheads & logs AuditLog', async () => {
    // Seed opening stock
    const openings = [
      { item: flour._id, itemType: 'raw', qty: 100, unit: 'kg', unitRatePaise: 4200 },
      { item: oil._id, itemType: 'raw', qty: 30, unit: 'litre', unitRatePaise: 14000 },
      { item: spice._id, itemType: 'raw', qty: 5, unit: 'kg', unitRatePaise: 20000 },
      { item: pouch._id, itemType: 'packaging', qty: 500, unit: 'piece', unitRatePaise: 250 },
      { item: carton._id, itemType: 'packaging', qty: 30, unit: 'piece', unitRatePaise: 1500 },
      { item: product._id, itemType: 'finished', qty: 50, unit: 'packet', unitRatePaise: 3000 },
    ];
    for (const op of openings) {
      const r = await request(app)
        .post('/api/stock/opening')
        .set('Authorization', `Bearer ${tokens.admin}`)
        .send(op);
      expect(r.status).toBe(201);
    }

    // Step 1: Purchase 60 kg flour at Rs 45/kg
    const pur = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        supplier: supplier._id,
        lines: [{ item: flour._id, itemType: 'raw', qty: 60, unit: 'kg', ratePaise: 4500 }],
      });
    expect(pur.status).toBe(201);

    // Steps 2 & 3: Run with 40 kg flour, 10.5 L oil, 1.2 kg spice; 188 good, 6 damaged, 9 cartons
    const runRes = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        product: product._id,
        batches: 1,
        issuedMaterials: [
          { item: flour._id, itemType: 'raw', actualQty: 40, unit: 'kg' },
          { item: oil._id, itemType: 'raw', actualQty: 10.5, unit: 'litre' },
          { item: spice._id, itemType: 'raw', actualQty: 1.2, unit: 'kg' },
        ],
        actualGoodOutput: 188,
        damagedItems: [{ item: pouch._id, qty: 6, unit: 'piece' }],
        cartonsUsed: 9,
      });

    expect(runRes.status).toBe(201);
    const run = runRes.body.run;

    expect(run.expectedOutput).toBe(200);
    expect(run.actualGoodOutput).toBe(188);
    expect(run.yieldVariancePct).toBe(-6);
    expect(run.yieldFlagged).toBe(true);
    expect(run.hasAlerts).toBe(true);

    const oilLine = run.issuedMaterials.find((m) => m.name === 'Cooking oil');
    expect(oilLine.variancePct).toBe(5);
    expect(oilLine.flagged).toBe(true);

    const flourLine = run.issuedMaterials.find((m) => m.name === 'Flour');
    expect(flourLine.variancePct).toBe(0);
    expect(flourLine.flagged).toBe(false);
    expect(flourLine.costPaise).toBe(172500); // 40 * 4312.5 paise

    // Verify derived stock balances
    expect((await stockService.getBalance(flour._id)).qty).toBe(120);
    expect((await stockService.getBalance(oil._id)).qty).toBe(19.5);
    expect((await stockService.getBalance(pouch._id)).qty).toBe(306);
    expect((await stockService.getBalance(carton._id)).qty).toBe(21);
    expect((await stockService.getBalance(product._id)).qty).toBe(238);

    // Step 8: Add labour Rs 1,200 (120000 paise) and gas/power Rs 600 (60000 paise)
    const updRes = await request(app)
      .put(`/api/production-runs/${run._id}`)
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        labourPaise: 120000,
        powerGasPaise: 60000,
        reason: 'Add labour and fuel overheads',
      });
    expect(updRes.status).toBe(200);
    // Material cost: 172500 (flour) + 147000 (oil) + 24000 (spice) + 47000 (188 pouches) + 1500 (6 damaged) + 13500 (9 cartons) = 405500
    // Overheads: 120000 + 60000 = 180000
    // Total: 585500 / 188 = 3114 paise (Rs 31.14/packet)
    expect(updRes.body.run.materialCostPaise).toBe(405500);
    expect(updRes.body.run.totalCostPaise).toBe(585500);
    expect(updRes.body.run.costPerPacketPaise).toBe(3114);

    // AuditLog recorded before/after
    const logs = await AuditLog.find({ entityType: 'ProductionRun', entityId: run._id });
    expect(logs).toHaveLength(1);
    expect(logs[0].before.labourPaise).toBe(0);
    expect(logs[0].after.labourPaise).toBe(120000);
    expect(logs[0].after.costPerPacketPaise).toBe(3114);
  });

  test('Production run rolls back completely if stock is insufficient for any material', async () => {
    await request(app)
      .post('/api/stock/opening')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ item: flour._id, itemType: 'raw', qty: 100, unit: 'kg', unitRatePaise: 4200 });
    // Oil has 0 stock!

    const res = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        product: product._id,
        batches: 1,
        issuedMaterials: [
          { item: flour._id, itemType: 'raw', actualQty: 40, unit: 'kg' },
          { item: oil._id, itemType: 'raw', actualQty: 10, unit: 'litre' },
          { item: spice._id, itemType: 'raw', actualQty: 1.2, unit: 'kg' },
        ],
        actualGoodOutput: 190,
      });
    expect(res.status).toBe(400);
    expect((await stockService.getBalance(flour._id)).qty).toBe(100);
    expect(await ProductionRun.find({})).toHaveLength(0);
    expect(await StockMovement.find({ movementType: 'production_issue' })).toHaveLength(0);
  });

  test('Production runs reject invalid dates, fractional packet counts, and material quantities', async () => {
    const invalidDate = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        product: product._id,
        date: 'not-a-date',
        actualGoodOutput: 188,
      });
    expect(invalidDate.status).toBe(400);

    const fractionalOutput = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        product: product._id,
        actualGoodOutput: 188.5,
      });
    expect(fractionalOutput.status).toBe(400);

    const invalidMaterial = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        product: product._id,
        actualGoodOutput: 188,
        issuedMaterials: [
          { item: flour._id, itemType: 'raw', actualQty: 'not-a-number', unit: 'kg' },
        ],
      });
    expect(invalidMaterial.status).toBe(400);
    expect(await ProductionRun.find({})).toHaveLength(0);
    expect(await StockMovement.find({})).toHaveLength(0);
  });

  test('Damaged cartons are posted to stock and available in production run details', async () => {
    const openings = [
      { item: flour._id, itemType: 'raw', qty: 100, unit: 'kg', unitRatePaise: 4200 },
      { item: oil._id, itemType: 'raw', qty: 30, unit: 'litre', unitRatePaise: 14000 },
      { item: spice._id, itemType: 'raw', qty: 5, unit: 'kg', unitRatePaise: 20000 },
      { item: carton._id, itemType: 'packaging', qty: 5, unit: 'piece', unitRatePaise: 1500 },
    ];
    for (const opening of openings) {
      const response = await request(app)
        .post('/api/stock/opening')
        .set('Authorization', `Bearer ${tokens.admin}`)
        .send(opening);
      expect(response.status).toBe(201);
    }

    const created = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        product: product._id,
        actualGoodOutput: 0,
        damagedItems: [{ item: carton._id, name: carton.name, qty: 2, unit: 'piece' }],
        notes: 'Two cartons damaged during packing',
      });
    expect(created.status).toBe(201);
    expect(created.body.run.damagedItems).toHaveLength(1);
    expect(created.body.run.damagedItems[0].qty).toBe(2);
    expect((await stockService.getBalance(carton._id)).qty).toBe(3);

    const details = await request(app)
      .get(`/api/production-runs/${created.body.run._id}`)
      .set('Authorization', `Bearer ${tokens.production}`);
    expect(details.status).toBe(200);
    expect(details.body.run.damagedItems[0].item.name).toBe('Carton');

    const invalidFilter = await request(app)
      .get('/api/production-runs?from=not-a-date')
      .set('Authorization', `Bearer ${tokens.production}`);
    expect(invalidFilter.status).toBe(400);
  });
});
