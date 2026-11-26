const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');
const RawMaterial = require('../src/models/RawMaterial');
const PackagingItem = require('../src/models/PackagingItem');
const Product = require('../src/models/Product');
const Supplier = require('../src/models/Supplier');
const { StockMovement } = require('../src/models/StockMovement');
const Purchase = require('../src/models/Purchase');
const stockService = require('../src/services/stockService');

describe('Phase 3 (Tests First): Stock Ledger & Purchases (M4, M6)', () => {
  let tokens = {};
  let users = {};
  let flour;
  let pouch;
  let product;
  let supplier;

  beforeEach(async () => {
    const passwordHash = await User.hashPassword('Pass@123');
    for (const role of ROLES) {
      users[role] = await User.create({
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

    flour = await RawMaterial.create({ name: 'Flour', baseUnit: 'kg', reorderLevel: 20 });
    pouch = await PackagingItem.create({
      name: '200 g pouch',
      baseUnit: 'piece',
      reorderLevel: 100,
    });
    product = await Product.create({
      name: 'Murukku 200 g',
      packSize: 200,
      unit: 'g',
      hsn: '21069099',
      gstRate: 5,
      sellingPricePaise: 5000,
      pouchItem: pouch._id,
    });
    supplier = await Supplier.create({ name: 'Erode Flour Mill', state: 'Tamil Nadu' });
  });

  test('StockMovement requires sourceDocType/sourceDocId and rejects invalid unit conversions', async () => {
    const session = await mongoose.startSession();
    try {
      await expect(
        stockService.postMovement(session, {
          item: flour._id,
          itemType: 'raw',
          qtyIn: 10,
          unit: 'litre', // incompatible with kg!
          movementType: 'opening',
          sourceDocType: 'OpeningBalance',
          sourceDocId: new mongoose.Types.ObjectId(),
          userId: users.admin._id,
        })
      ).rejects.toThrow(/Incompatible units/);

      await expect(
        stockService.postMovement(session, {
          item: flour._id,
          itemType: 'raw',
          qtyIn: 10,
          unit: 'kg',
          movementType: 'opening',
          userId: users.admin._id,
        })
      ).rejects.toThrow(/sourceDocType/);
    } finally {
      await session.endSession();
    }
  });

  test('Opening + purchase + unit conversion + issue + adjustment derives accurate balance & weighted-average cost', async () => {
    // 1. Opening: 100 kg flour @ Rs 42/kg (4200 paise/kg -> 420000 paise)
    const openingRes = await request(app)
      .post('/api/stock/opening')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        item: flour._id,
        itemType: 'raw',
        qty: 100,
        unit: 'kg',
        unitRatePaise: 4200,
      });
    expect(openingRes.status).toBe(201);

    // 2. Benchmark Purchase: 60 kg flour @ Rs 45/kg (4500 paise/kg -> 270000 paise)
    const purRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        supplier: supplier._id,
        date: '2026-11-10',
        invoiceRef: 'EFM-4821',
        notes: 'Dry and sealed bags received.',
        lines: [
          {
            item: flour._id,
            itemType: 'raw',
            qty: 60,
            unit: 'kg',
            ratePaise: 4500,
            batchNo: 'FLOUR-2026-11-A',
            expiry: '2027-05-10',
          },
        ],
      });
    expect(purRes.status).toBe(201);
    expect(purRes.body.purchase.totalPaise).toBe(270000);
    expect(purRes.body.purchase.invoiceRef).toBe('EFM-4821');
    expect(purRes.body.purchase.notes).toBe('Dry and sealed bags received.');
    expect(purRes.body.purchase.lines[0].batchNo).toBe('FLOUR-2026-11-A');

    const purchaseMovement = await StockMovement.findOne({ movementType: 'purchase' });
    expect(purchaseMovement.batchNo).toBe('FLOUR-2026-11-A');
    expect(purchaseMovement.expiry.toISOString().slice(0, 10)).toBe('2027-05-10');

    // Weighted avg = (420000 + 270000) / 160 = 4312.5 paise/kg
    const balAfterPur = await stockService.getBalance(flour._id);
    expect(balAfterPur.qty).toBe(160);
    expect(balAfterPur.valuePaise).toBe(690000);
    expect(balAfterPur.avgUnitCostPaise).toBeCloseTo(4312.5, 4);

    // 3. Issue 500 g (= 0.5 kg) and verify unit conversion in ledger
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await stockService.postMovement(session, {
          item: flour._id,
          itemType: 'raw',
          qtyOut: 500,
          unit: 'g',
          movementType: 'production_issue',
          sourceDocType: 'ProductionRun',
          sourceDocId: new mongoose.Types.ObjectId(),
          userId: users.production._id,
        });
      });
    } finally {
      await session.endSession();
    }

    const ledgerRes = await request(app)
      .get(`/api/stock/ledger/${flour._id}`)
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.closingQty).toBe(159.5);
    expect(ledgerRes.body.entries).toHaveLength(3);
  });

  test('Purchase transaction rolls back completely if any line is invalid', async () => {
    const purFail = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        supplier: supplier._id,
        lines: [
          { item: flour._id, itemType: 'raw', qty: 10, unit: 'kg', ratePaise: 4500 },
          { item: flour._id, itemType: 'raw', qty: 5, unit: 'litre', ratePaise: 1000 }, // invalid unit!
        ],
      });
    expect(purFail.status).toBe(400);

    const movements = await StockMovement.find({});
    const purchases = await Purchase.find({});
    expect(movements).toHaveLength(0);
    expect(purchases).toHaveLength(0);
  });

  test('Finished product carton <-> packet conversion works in stock ledger', async () => {
    const openProd = await request(app)
      .post('/api/stock/opening')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        item: product._id,
        itemType: 'finished',
        qty: 2,
        unit: 'carton', // 2 * 20 = 40 packets
        unitRatePaise: 3000,
      });
    expect(openProd.status).toBe(201);

    const bal = await stockService.getBalance(product._id);
    expect(bal.qty).toBe(40);
    expect(bal.unit).toBe('packet');
  });
});
