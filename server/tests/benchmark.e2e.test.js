const request = require('supertest');
const app = require('../src/app');
const { seedDatabase } = require('../src/seed/seed');
const stockService = require('../src/services/stockService');

describe('Phase 8: Full End-to-End Benchmark Scenario (Section 7)', () => {
  test('Executes Steps 1-9 from seed to monthly auditor reports and asserts every benchmark figure', async () => {
    const seeded = await seedDatabase({ skipConnect: true, reset: true });
    expect(seeded.skipped).toBe(false);

    const { flour, oil, spice, pouch200, carton, murukku200, supplier, retailerA, distributorB } =
      seeded.masters;

    const login = async (email) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Pass@123' });
      expect(res.status).toBe(200);
      return res.body.token;
    };

    const prodToken = await login('production@kaverisnacks.in');
    const salesAToken = await login('salesman.a@kaverisnacks.in');
    const salesBToken = await login('salesman.b@kaverisnacks.in');
    const adminToken = await login('admin@kaverisnacks.in');
    const acctToken = await login('accountant@kaverisnacks.in');
    const ownerToken = await login('owner@kaverisnacks.in');

    // Step 1: Purchase 60 kg flour at Rs 45/kg (4500 paise/kg)
    const purRes = await request(app)
      .post('/api/purchases')
      .set('Authorization', `Bearer ${prodToken}`)
      .send({
        supplier: supplier._id,
        date: '2026-11-10',
        lines: [{ item: flour._id, itemType: 'raw', qty: 60, unit: 'kg', ratePaise: 4500 }],
      });
    expect(purRes.status).toBe(201);

    // Step 2 & 3: Production run: issue 40 kg flour, 10.5 L oil (+0.5 L), 1.2 kg spice mix;
    // Actual output 188 good packets, 6 pouches damaged, 9 cartons used.
    const runRes = await request(app)
      .post('/api/production-runs')
      .set('Authorization', `Bearer ${prodToken}`)
      .send({
        product: murukku200._id,
        batches: 1,
        date: '2026-11-12',
        issuedMaterials: [
          { item: flour._id, itemType: 'raw', actualQty: 40, unit: 'kg' },
          { item: oil._id, itemType: 'raw', actualQty: 10.5, unit: 'litre' },
          { item: spice._id, itemType: 'raw', actualQty: 1.2, unit: 'kg' },
        ],
        actualGoodOutput: 188,
        damagedItems: [{ item: pouch200._id, qty: 6, unit: 'piece' }],
        cartonsUsed: 9,
      });
    expect(runRes.status).toBe(201);
    const run = runRes.body.run;

    // Assert closing raw/packaging/finished balances after run
    expect((await stockService.getBalance(flour._id)).qty).toBe(120);
    expect((await stockService.getBalance(oil._id)).qty).toBe(19.5);
    expect((await stockService.getBalance(pouch200._id)).qty).toBe(306);
    expect((await stockService.getBalance(carton._id)).qty).toBe(21);
    expect((await stockService.getBalance(murukku200._id)).qty).toBe(238);

    // Assert variances flagged
    expect(run.yieldVariancePct).toBe(-6);
    expect(run.yieldFlagged).toBe(true);
    const oilLine = run.issuedMaterials.find((m) => m.name === 'Cooking oil');
    expect(oilLine.variancePct).toBe(5);
    expect(oilLine.flagged).toBe(true);

    // Step 4: Salesman A orders 150 packets for Retailer A (Tamil Nadu)
    const ordARes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${salesAToken}`)
      .send({
        clientOrderId: 'bench-order-a',
        customer: retailerA._id,
        date: '2026-11-15',
        lines: [{ product: murukku200._id, qty: 150, unit: 'packet' }],
      });
    expect(ordARes.status).toBe(201);

    // Step 5: Admin approves, raises GST invoice (CGST+SGST), records dispatch
    const appA = await request(app)
      .post(`/api/orders/${ordARes.body.order._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(appA.status).toBe(200);

    const invARes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderId: ordARes.body.order._id, date: '2026-11-15' });
    expect(invARes.status).toBe(201);
    const invoiceA = invARes.body.invoice;
    expect(invoiceA.taxType).toBe('CGST_SGST');
    expect(invoiceA.taxableTotalPaise).toBe(750000); // Rs 7,500
    expect(invoiceA.cgstTotalPaise).toBe(18750); // Rs 187.50
    expect(invoiceA.sgstTotalPaise).toBe(18750); // Rs 187.50
    expect(invoiceA.igstTotalPaise).toBe(0);
    expect(invoiceA.grandTotalPaise).toBe(787500); // Rs 7,875

    const dispA = await request(app)
      .post(`/api/invoices/${invoiceA._id}/dispatch`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: '2026-11-16' });
    expect(dispA.status).toBe(200);
    expect((await stockService.getBalance(murukku200._id)).qty).toBe(88);

    // Step 6: Salesman B orders 120 packets for Distributor B (Karnataka). Show shortage.
    const ordBRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${salesBToken}`)
      .send({
        clientOrderId: 'bench-order-b',
        customer: distributorB._id,
        date: '2026-11-18',
        lines: [{ product: murukku200._id, qty: 120, unit: 'packet' }],
      });
    expect(ordBRes.status).toBe(201);

    const ordBCheck = await request(app)
      .get(`/api/orders/${ordBRes.body.order._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ordBCheck.status).toBe(200);
    expect(ordBCheck.body.order.stockStatus).toBe('shortage');
    expect(ordBCheck.body.order.shortagePackets).toBe(32);
    expect(ordBCheck.body.order.stockLabel).toBe('Shortage of 32 packets');
    expect(ordBCheck.body.order.taxTypePreview).toBe('IGST');

    // Step 7: Payment of Rs 4,000 from Retailer A -> Outstanding Rs 3,875
    const payRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice: invoiceA._id,
        amountPaise: 400000,
        mode: 'upi',
        date: '2026-11-20',
      });
    expect(payRes.status).toBe(201);

    const recRes = await request(app)
      .get('/api/payments/receivables?asOfDate=2026-11-26')
      .set('Authorization', `Bearer ${adminToken}`);
    const retDue = recRes.body.customers.find((c) => c.customerName === 'Retailer A');
    expect(retDue.outstandingPaise).toBe(387500);

    // Step 8: Add labour Rs 1,200 and gas/power Rs 600 for the run -> cost per packet Rs 31.14
    const updRun = await request(app)
      .put(`/api/production-runs/${run._id}`)
      .set('Authorization', `Bearer ${prodToken}`)
      .send({
        labourPaise: 120000,
        powerGasPaise: 60000,
        reason: 'Benchmark Step 8 overheads',
      });
    expect(updRun.status).toBe(200);
    expect(updRun.body.run.materialCostPaise).toBe(405500);
    expect(updRun.body.run.totalCostPaise).toBe(585500);
    expect(updRun.body.run.costPerPacketPaise).toBe(3114); // Rs 31.14/packet

    // Verify AuditLog captured the edit
    const auditRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.logs.some((l) => l.entityType === 'ProductionRun')).toBe(true);

    // Step 9: Generate all M13 reports + exports + Owner Dashboard
    const reportTypes = [
      'sales-register',
      'customer-sales',
      'product-sales',
      'gst-summary',
      'purchase-register',
      'stock-summary',
      'production-report',
      'collections-ageing',
    ];
    for (const rt of reportTypes) {
      const r = await request(app)
        .get(`/api/reports/${rt}`)
        .set('Authorization', `Bearer ${acctToken}`);
      expect(r.status).toBe(200);
      expect(r.body.rows.length).toBeGreaterThan(0);
    }

    const gstRpt = await request(app)
      .get('/api/reports/gst-summary')
      .set('Authorization', `Bearer ${acctToken}`);
    expect(gstRpt.body.gstr3b.cgstPaise).toBe(18750);
    expect(gstRpt.body.gstr3b.sgstPaise).toBe(18750);

    const dash = await request(app)
      .get('/api/reports/dashboard/owner')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(dash.status).toBe(200);
    expect(dash.body.kpis.outstandingDuesPaise).toBe(387500);
    expect(dash.body.kpis.varianceAlertCount).toBe(1);
    expect(dash.body.productCostAndMargin[0].avgCostPerPacketPaise).toBe(3114);
  });
});
