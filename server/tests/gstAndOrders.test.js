const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');
const Product = require('../src/models/Product');
const Customer = require('../src/models/Customer');
const AuditLog = require('../src/models/AuditLog');
const CreditNote = require('../src/models/CreditNote');
const gstService = require('../src/services/gstService');
const stockService = require('../src/services/stockService');

describe('Phase 5: Orders, Admin Verification, GST Invoice & Dispatch (M8, M9, M10)', () => {
  let tokens = {};
  let salesmanA, salesmanB;
  let retailerA, distributorB;
  let murukku;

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

    salesmanA = await User.create({
      name: 'Salesman A',
      email: 'salesman.a@kaverisnacks.in',
      passwordHash,
      role: 'salesman',
    });
    salesmanB = await User.create({
      name: 'Salesman B',
      email: 'salesman.b@kaverisnacks.in',
      passwordHash,
      role: 'salesman',
    });

    tokens.salesA = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'salesman.a@kaverisnacks.in', password: 'Pass@123' })
    ).body.token;
    tokens.salesB = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'salesman.b@kaverisnacks.in', password: 'Pass@123' })
    ).body.token;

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
      gstin: '33ABCDE1234F1Z5',
      assignedSalesman: salesmanA._id,
    });

    distributorB = await Customer.create({
      name: 'Distributor B',
      customerType: 'distributor',
      state: 'Karnataka',
      gstin: '29ABCDE9999K1Z2',
      assignedSalesman: salesmanB._id,
    });
  });

  test('gstService computes exact integer paise CGST+SGST vs IGST', () => {
    expect(gstService.getTaxType('Tamil Nadu', 'tamil nadu')).toBe('CGST_SGST');
    expect(gstService.getTaxType('Tamil Nadu', 'Karnataka')).toBe('IGST');

    const intra = gstService.calculateLineGst({
      qtyPackets: 150,
      ratePaise: 5000,
      gstRate: 5,
      taxType: 'CGST_SGST',
    });
    expect(intra).toEqual({
      taxablePaise: 750000,
      cgstPaise: 18750,
      sgstPaise: 18750,
      igstPaise: 0,
      lineTotalPaise: 787500,
    });

    const inter = gstService.calculateLineGst({
      qtyPackets: 120,
      ratePaise: 5000,
      gstRate: 5,
      taxType: 'IGST',
    });
    expect(inter).toEqual({
      taxablePaise: 600000,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 30000,
      lineTotalPaise: 630000,
    });
  });

  test('Order -> Approve -> GST Invoice -> PDF -> Dispatch -> Shortage Check -> Credit Note Return', async () => {
    // Seed 238 finished packets (50 opening + 188 run)
    await request(app)
      .post('/api/stock/opening')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        item: murukku._id,
        itemType: 'finished',
        qty: 238,
        unit: 'packet',
        unitRatePaise: 3114,
      });

    // Salesman A orders 150 packets for Retailer A (Tamil Nadu)
    const ordA = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokens.salesA}`)
      .send({
        customer: retailerA._id,
        lines: [{ product: murukku._id, qty: 150, unit: 'packet' }],
      });
    expect(ordA.status).toBe(201);
    const orderAId = ordA.body.order._id;

    // Admin sees Sufficient stock on Order A
    const listRes = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(listRes.body.orders[0].stockLabel).toBe('Sufficient');

    // Approve & Invoice
    const appA = await request(app)
      .post(`/api/orders/${orderAId}/approve`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({});
    expect(appA.status).toBe(200);
    expect(appA.body.order.status).toBe('approved');

    const invA = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ orderId: orderAId, date: '2026-11-26' });
    expect(invA.status).toBe(201);
    const invoice = invA.body.invoice;
    expect(invoice.invoiceNo).toBe('2026-27/0001');
    expect(invoice.taxType).toBe('CGST_SGST');
    expect(invoice.taxableTotalPaise).toBe(750000);
    expect(invoice.cgstTotalPaise).toBe(18750);
    expect(invoice.sgstTotalPaise).toBe(18750);
    expect(invoice.igstTotalPaise).toBe(0);
    expect(invoice.grandTotalPaise).toBe(787500);

    // Download PDF
    const pdfRes = await request(app)
      .get(`/api/invoices/${invoice._id}/pdf`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdfRes.body.slice(0, 4).toString()).toBe('%PDF');

    // Dispatch -> finished stock drops 238 -> 88
    const dispA = await request(app)
      .post(`/api/invoices/${invoice._id}/dispatch`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({});
    expect(dispA.status).toBe(200);
    expect(dispA.body.invoice.status).toBe('dispatched');
    expect((await stockService.getBalance(murukku._id)).qty).toBe(88);

    // Salesman B orders 120 packets for Distributor B (Karnataka) -> Shortage of 32 packets!
    const ordB = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokens.salesB}`)
      .send({
        customer: distributorB._id,
        lines: [{ product: murukku._id, qty: 120, unit: 'packet' }],
      });
    expect(ordB.status).toBe(201);

    const ordBDetail = await request(app)
      .get(`/api/orders/${ordB.body.order._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(ordBDetail.body.order.stockStatus).toBe('shortage');
    expect(ordBDetail.body.order.shortagePackets).toBe(32);
    expect(ordBDetail.body.order.stockLabel).toBe('Shortage of 32 packets');
    expect(ordBDetail.body.order.taxTypePreview).toBe('IGST');

    const appB = await request(app)
      .post(`/api/orders/${ordB.body.order._id}/approve`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({});
    expect(appB.status).toBe(400);

    // Cancel Invoice A via Credit Note -> reverses 150 packets back into stock (88 -> 238) and preserves invoice
    const cancelRes = await request(app)
      .post(`/api/invoices/${invoice._id}/cancel`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ reason: 'Customer order cancelled before delivery' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.invoice.status).toBe('cancelled');
    expect((await stockService.getBalance(murukku._id)).qty).toBe(238);

    const cn = await CreditNote.findOne({ invoice: invoice._id });
    expect(cn).toBeTruthy();
    expect(cn.stockReturned).toBe(true);
    expect(cn.grandTotalPaise).toBe(787500);

    const logs = await AuditLog.find({ entityType: 'Invoice', entityId: invoice._id });
    expect(logs.length).toBeGreaterThanOrEqual(2);
  });
});
