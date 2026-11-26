const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');
const Product = require('../src/models/Product');
const Customer = require('../src/models/Customer');
const Invoice = require('../src/models/Invoice');
const RawMaterial = require('../src/models/RawMaterial');
const Supplier = require('../src/models/Supplier');

describe('Phase 7: Reports, Exports & Owner Dashboard (M13, M14)', () => {
  let tokens = {};
  let users = {};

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

    const flour = await RawMaterial.create({ name: 'Flour', baseUnit: 'kg', reorderLevel: 50 });
    const supplier = await Supplier.create({ name: 'Erode Mill', state: 'Tamil Nadu' });
    const prod = await Product.create({
      name: 'Murukku 200 g',
      packSize: 200,
      unit: 'g',
      hsn: '21069099',
      gstRate: 5,
      sellingPricePaise: 5000,
    });
    const cust = await Customer.create({
      name: 'Retailer A',
      customerType: 'retailer',
      state: 'Tamil Nadu',
      gstin: '33ABCDE1234F1Z5',
      assignedSalesman: users.salesman._id,
    });

    await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        supplier: supplier._id,
        date: '2026-11-10',
        lines: [{ item: flour._id, itemType: 'raw', qty: 40, unit: 'kg', ratePaise: 4500 }],
      });

    const inv = await Invoice.create({
      invoiceNo: '2026-27/0001',
      financialYear: '2026-27',
      customer: cust._id,
      customerName: cust.name,
      customerGstin: cust.gstin,
      customerState: cust.state,
      placeOfSupply: cust.state,
      factoryState: 'Tamil Nadu',
      taxType: 'CGST_SGST',
      date: new Date('2026-11-20'),
      lines: [
        {
          product: prod._id,
          productName: prod.name,
          hsn: prod.hsn,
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

    await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ invoice: inv._id, amountPaise: 400000, mode: 'upi', date: '2026-11-22' });
  });

  test('All report types return accurate data for accountant and support xlsx/csv/pdf exports', async () => {
    const invalidRange = await request(app)
      .get('/api/reports/sales-register?from=not-a-date')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(invalidRange.status).toBe(400);

    const invalidInvoiceRange = await request(app)
      .get('/api/invoices?from=not-a-date')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(invalidInvoiceRange.status).toBe(400);

    const invalidPaymentRange = await request(app)
      .get('/api/payments?to=not-a-date')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(invalidPaymentRange.status).toBe(400);

    const invalidFormat = await request(app)
      .get('/api/reports/sales-register?format=invalid')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(invalidFormat.status).toBe(400);

    const types = [
      'business-summary',
      'sales-register',
      'customer-sales',
      'product-sales',
      'gst-summary',
      'purchase-register',
      'stock-summary',
      'stock-ledger',
      'production-report',
      'collections-ageing',
    ];

    for (const type of types) {
      const res = await request(app)
        .get(`/api/reports/${type}?from=2026-11-01&to=2026-11-30`)
        .set('Authorization', `Bearer ${tokens.accountant}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.columns)).toBe(true);
      expect(Array.isArray(res.body.rows)).toBe(true);
    }

    const overview = await request(app)
      .get('/api/reports/business-summary?from=2026-11-01&to=2026-11-30')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(overview.body.summary).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'Sales', valuePaise: 787500 }),
        expect.objectContaining({ label: 'Purchases', valuePaise: 180000 }),
        expect.objectContaining({ label: 'Collections', valuePaise: 400000 }),
        expect.objectContaining({ label: 'Outstanding Dues', valuePaise: 387500 }),
      ])
    );

    const gst = await request(app)
      .get('/api/reports/gst-summary')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(gst.body.gstr3b.intraTaxablePaise).toBe(750000);
    expect(gst.body.gstr3b.cgstPaise).toBe(18750);
    expect(gst.body.gstr3b.sgstPaise).toBe(18750);
    expect(gst.body.gstr3b.b2bCount).toBe(1);

    // Exports
    const binaryParser = (res, callback) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    };

    const xlsxRes = await request(app)
      .get('/api/reports/sales-register?format=xlsx')
      .set('Authorization', `Bearer ${tokens.accountant}`)
      .buffer(true)
      .parse(binaryParser);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.body.slice(0, 2).toString()).toBe('PK');

    const csvRes = await request(app)
      .get('/api/reports/sales-register?format=csv')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Invoice No');
    expect(csvRes.text).toContain('2026-27/0001');

    const pdfRes = await request(app)
      .get('/api/reports/sales-register?format=pdf')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.body.slice(0, 4).toString()).toBe('%PDF');
  });

  test('Owner Dashboard returns KPIs, stock bars, and low stock count; RBAC blocks salesman/production', async () => {
    const dash = await request(app)
      .get('/api/reports/dashboard/owner')
      .set('Authorization', `Bearer ${tokens.owner}`);
    expect(dash.status).toBe(200);
    expect(dash.body.kpis.outstandingDuesPaise).toBe(387500);
    expect(dash.body.kpis.lowStockCount).toBe(1); // Flour 40 <= reorder 50

    const salesDenied = await request(app)
      .get('/api/reports/sales-register')
      .set('Authorization', `Bearer ${tokens.salesman}`);
    expect(salesDenied.status).toBe(403);

    const prodDenied = await request(app)
      .get('/api/reports/dashboard/owner')
      .set('Authorization', `Bearer ${tokens.production}`);
    expect(prodDenied.status).toBe(403);
  });
});
