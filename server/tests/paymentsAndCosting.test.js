const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');
const Product = require('../src/models/Product');
const Customer = require('../src/models/Customer');
const Invoice = require('../src/models/Invoice');
const RawMaterial = require('../src/models/RawMaterial');
const PackagingItem = require('../src/models/PackagingItem');
const BOM = require('../src/models/BOM');
const paymentService = require('../src/services/paymentService');

describe('Phase 6: Payments, Receivables Ageing & Costing (M11, M12)', () => {
  let tokens = {};
  let users = {};
  let retailerA, murukku;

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

    murukku = await Product.create({
      name: 'Murukku 200 g',
      packSize: 200,
      unit: 'g',
      hsn: '21069099',
      gstRate: 5,
      sellingPricePaise: 5000,
    });

    retailerA = await Customer.create({
      name: 'Retailer A',
      customerType: 'retailer',
      state: 'Tamil Nadu',
      assignedSalesman: users.salesman._id,
    });
  });

  test('Retailer A payment Rs 4,000 leaves Rs 3,875 outstanding and prevents overpayment', async () => {
    const inv = await Invoice.create({
      invoiceNo: '2026-27/0001',
      financialYear: '2026-27',
      customer: retailerA._id,
      customerName: retailerA.name,
      customerState: retailerA.state,
      placeOfSupply: retailerA.state,
      factoryState: 'Tamil Nadu',
      taxType: 'CGST_SGST',
      date: new Date('2026-11-20'),
      lines: [
        {
          product: murukku._id,
          productName: murukku.name,
          hsn: murukku.hsn,
          qtyPackets: 150,
          ratePaise: 5000,
          gstRate: 5,
          taxablePaise: 750000,
          cgstPaise: 18750,
          sgstPaise: 18750,
          igstPaise: 0,
          lineTotalPaise: 787500,
        },
      ],
      taxableTotalPaise: 750000,
      cgstTotalPaise: 18750,
      sgstTotalPaise: 18750,
      igstTotalPaise: 0,
      grandTotalPaise: 787500,
      status: 'dispatched',
      createdBy: users.admin._id,
    });

    // Payment Rs 4,000 (400000 paise)
    const payRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${tokens.accountant}`)
      .send({
        invoice: inv._id,
        amountPaise: 400000,
        mode: 'upi',
        date: '2026-11-25',
      });
    expect(payRes.status).toBe(201);

      const invalidDate = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${tokens.accountant}`)
        .send({
          invoice: inv._id,
          amountPaise: 1000,
          mode: 'cash',
          date: 'not-a-date',
        });
      expect(invalidDate.status).toBe(400);

    // Overpayment rejected
    const overRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        invoice: inv._id,
        amountPaise: 400000, // remaining is 387500
        mode: 'cash',
      });
    expect(overRes.status).toBe(400);

    const recRes = await request(app)
      .get('/api/payments/receivables?asOfDate=2026-11-26')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.totalOutstandingPaise).toBe(387500);
    expect(recRes.body.customers[0].outstandingPaise).toBe(387500);
    expect(recRes.body.customers[0].bucket0_30).toBe(387500);
  });

  test('Ageing buckets classify 0-30, 31-60, 61-90, and 90+ days accurately', async () => {
    expect(paymentService.getAgeBucket(0)).toBe('0-30');
    expect(paymentService.getAgeBucket(30)).toBe('0-30');
    expect(paymentService.getAgeBucket(31)).toBe('31-60');
    expect(paymentService.getAgeBucket(61)).toBe('61-90');
    expect(paymentService.getAgeBucket(95)).toBe('90+');

    const dates = [
      { no: '2026-27/0001', date: '2026-11-15', amt: 10000 }, // 11 days
      { no: '2026-27/0002', date: '2026-10-10', amt: 20000 }, // 47 days
      { no: '2026-27/0003', date: '2026-09-10', amt: 30000 }, // 77 days
      { no: '2026-27/0004', date: '2026-08-01', amt: 40000 }, // 117 days
    ];
    for (const d of dates) {
      await Invoice.create({
        invoiceNo: d.no,
        financialYear: '2026-27',
        customer: retailerA._id,
        customerName: retailerA.name,
        customerState: 'Tamil Nadu',
        placeOfSupply: 'Tamil Nadu',
        factoryState: 'Tamil Nadu',
        taxType: 'CGST_SGST',
        date: new Date(d.date),
        lines: [
          {
            product: murukku._id,
            productName: 'Murukku 200 g',
            hsn: '21069099',
            qtyPackets: 1,
            ratePaise: d.amt,
            gstRate: 0,
            taxablePaise: d.amt,
            lineTotalPaise: d.amt,
          },
        ],
        taxableTotalPaise: d.amt,
        grandTotalPaise: d.amt,
        status: 'dispatched',
        createdBy: users.admin._id,
      });
    }

    const rec = await paymentService.getReceivables('2026-11-26');
    const c = rec.customers[0];
    expect(c.bucket0_30).toBe(10000);
    expect(c.bucket31_60).toBe(20000);
    expect(c.bucket61_90).toBe(30000);
    expect(c.bucket90Plus).toBe(40000);
    expect(c.outstandingPaise).toBe(100000);
  });

  test('Costing service computes material cost, proportional overhead per good packet, and gross margin', async () => {
    const flour = await RawMaterial.create({ name: 'Flour', baseUnit: 'kg' });
    const pouch = await PackagingItem.create({ name: '200 g pouch', baseUnit: 'piece' });
    const bom = await BOM.create({
      name: 'Murukku Base',
      batchOutputWeight: 40,
      batchOutputUnit: 'kg',
      lines: [{ item: flour._id, itemType: 'raw', qtyPerBatch: 40, unit: 'kg' }],
    });
    murukku.bom = bom._id;
    murukku.pouchItem = pouch._id;
    await murukku.save();

    await request(app)
      .post('/api/stock/opening')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ item: flour._id, itemType: 'raw', qty: 100, unit: 'kg', unitRatePaise: 4312.5 });
    await request(app)
      .post('/api/stock/opening')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ item: pouch._id, itemType: 'packaging', qty: 500, unit: 'piece', unitRatePaise: 250 });

    const runRes = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        product: murukku._id,
        batches: 1,
        issuedMaterials: [{ item: flour._id, itemType: 'raw', actualQty: 40, unit: 'kg' }],
        actualGoodOutput: 188,
        damagedItems: [{ item: pouch._id, qty: 6, unit: 'piece' }],
        labourPaise: 120000,
        powerGasPaise: 60000,
      });
    expect(runRes.status).toBe(201);

    const costRes = await request(app)
      .get('/api/costing/summary')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(costRes.status).toBe(200);
    const r = costRes.body.runs[0];
    // 40 * 4312.5 = 172500 + (188+6)*250 = 48500 -> material = 221000; overhead = 180000 -> total = 401000
    expect(r.overheadTotalPaise).toBe(180000);
    expect(r.overheadPerPacketPaise).toBe(Math.round(180000 / 188)); // 957 paise
    expect(r.costPerPacketPaise).toBe(Math.round(401000 / 188)); // 2133 paise
    expect(r.marginPerPacketPaise).toBe(5000 - r.costPerPacketPaise);

    const details = await request(app)
      .get(`/api/costing/run/${runRes.body.run._id}`)
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(details.status).toBe(200);
    expect(details.body.costing.issuedMaterials).toHaveLength(1);

    const invalidRange = await request(app)
      .get('/api/costing/summary?from=not-a-date')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(invalidRange.status).toBe(400);

    const invalidRunId = await request(app)
      .get('/api/costing/run/not-an-id')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(invalidRunId.status).toBe(400);
  });
});
