const Decimal = require('decimal.js');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const Purchase = require('../models/Purchase');
const ProductionRun = require('../models/ProductionRun');
const Payment = require('../models/Payment');
const Order = require('../models/Order');
const { StockMovement } = require('../models/StockMovement');
const stockService = require('./stockService');
const paymentService = require('./paymentService');
const costingService = require('./costingService');
const { AppError } = require('../utils/errors');
const { dateRangeFilter } = require('../utils/dateRange');

function rupeesNum(paise) {
  return Number((Number(paise || 0) / 100).toFixed(2));
}

function buildDateFilter(from, to) {
  return dateRangeFilter(from, to);
}

async function getReport(type, { from = null, to = null } = {}) {
  const dateFilter = buildDateFilter(from, to);

  switch (type) {
    case 'business-summary': {
      const [invoices, purchases, runs, payments, receivables] = await Promise.all([
        Invoice.find({ ...dateFilter, status: { $ne: 'cancelled' } }).select('grandTotalPaise'),
        Purchase.find(dateFilter).select('totalPaise'),
        ProductionRun.find(dateFilter).select('actualGoodOutput totalCostPaise'),
        Payment.find(dateFilter).select('amountPaise'),
        paymentService.getReceivables(to || new Date()),
      ]);

      const salesPaise = invoices.reduce((sum, invoice) => sum + invoice.grandTotalPaise, 0);
      const purchasePaise = purchases.reduce((sum, purchase) => sum + purchase.totalPaise, 0);
      const productionCostPaise = runs.reduce((sum, run) => sum + run.totalCostPaise, 0);
      const outputPackets = runs.reduce((sum, run) => sum + run.actualGoodOutput, 0);
      const collectionsPaise = payments.reduce((sum, payment) => sum + payment.amountPaise, 0);

      return {
        title: 'Business Overview',
        summary: [
          { label: 'Sales', valuePaise: salesPaise, detail: `${invoices.length} invoice(s)` },
          { label: 'Purchases', valuePaise: purchasePaise, detail: `${purchases.length} receipt(s)` },
          { label: 'Production Cost', valuePaise: productionCostPaise, detail: `${outputPackets} good packets` },
          { label: 'Collections', valuePaise: collectionsPaise, detail: `${payments.length} receipt(s)` },
          { label: 'Outstanding Dues', valuePaise: receivables.totalOutstandingPaise, detail: 'Current receivables' },
        ],
        columns: [
          { key: 'metric', header: 'Metric' },
          { key: 'amountRupees', header: 'Amount (Rs)' },
          { key: 'detail', header: 'Details' },
        ],
        rows: [
          { metric: 'Sales', amountRupees: rupeesNum(salesPaise), detail: `${invoices.length} invoice(s)` },
          { metric: 'Purchases', amountRupees: rupeesNum(purchasePaise), detail: `${purchases.length} receipt(s)` },
          { metric: 'Production Cost', amountRupees: rupeesNum(productionCostPaise), detail: `${outputPackets} good packets` },
          { metric: 'Collections', amountRupees: rupeesNum(collectionsPaise), detail: `${payments.length} receipt(s)` },
          { metric: 'Outstanding Dues', amountRupees: rupeesNum(receivables.totalOutstandingPaise), detail: 'Current receivables' },
        ],
      };
    }

    case 'sales-register': {
      const invoices = await Invoice.find(dateFilter).sort({ date: -1, invoiceNo: 1 });
      const rows = invoices.map((i) => ({
        invoiceNo: i.invoiceNo,
        date: new Date(i.date).toISOString().slice(0, 10),
        customerName: i.customerName,
        customerGstin: i.customerGstin || '-',
        placeOfSupply: i.placeOfSupply,
        taxType: i.taxType,
        taxableRupees: rupeesNum(i.taxableTotalPaise),
        cgstRupees: rupeesNum(i.cgstTotalPaise),
        sgstRupees: rupeesNum(i.sgstTotalPaise),
        igstRupees: rupeesNum(i.igstTotalPaise),
        grandTotalRupees: rupeesNum(i.grandTotalPaise),
        taxablePaise: i.taxableTotalPaise,
        cgstPaise: i.cgstTotalPaise,
        sgstPaise: i.sgstTotalPaise,
        igstPaise: i.igstTotalPaise,
        grandTotalPaise: i.grandTotalPaise,
        status: i.status,
      }));
      return {
        title: 'Sales Register',
        columns: [
          { key: 'invoiceNo', header: 'Invoice No' },
          { key: 'date', header: 'Date' },
          { key: 'customerName', header: 'Customer' },
          { key: 'customerGstin', header: 'GSTIN' },
          { key: 'placeOfSupply', header: 'Place of Supply' },
          { key: 'taxType', header: 'Tax Type' },
          { key: 'taxableRupees', header: 'Taxable (Rs)' },
          { key: 'cgstRupees', header: 'CGST (Rs)' },
          { key: 'sgstRupees', header: 'SGST (Rs)' },
          { key: 'igstRupees', header: 'IGST (Rs)' },
          { key: 'grandTotalRupees', header: 'Total (Rs)' },
          { key: 'status', header: 'Status' },
        ],
        rows,
      };
    }

    case 'customer-sales': {
      const invoices = await Invoice.find({
        ...dateFilter,
        status: { $ne: 'cancelled' },
      }).populate('customer', 'customerType state');
      const map = new Map();
      for (const inv of invoices) {
        const cid = String(inv.customer?._id || inv.customer);
        if (!map.has(cid)) {
          map.set(cid, {
            customerName: inv.customerName,
            customerType: inv.customer?.customerType || '-',
            state: inv.customerState,
            invoiceCount: 0,
            packetsSold: 0,
            taxablePaise: 0,
            gstPaise: 0,
            totalPaise: 0,
          });
        }
        const row = map.get(cid);
        row.invoiceCount += 1;
        row.packetsSold += (inv.lines || []).reduce((s, l) => s + l.qtyPackets, 0);
        row.taxablePaise += inv.taxableTotalPaise;
        row.gstPaise += inv.cgstTotalPaise + inv.sgstTotalPaise + inv.igstTotalPaise;
        row.totalPaise += inv.grandTotalPaise;
      }
      const rows = Array.from(map.values())
        .map((r) => ({
          ...r,
          taxableRupees: rupeesNum(r.taxablePaise),
          gstRupees: rupeesNum(r.gstPaise),
          totalRupees: rupeesNum(r.totalPaise),
        }))
        .sort((a, b) => b.totalPaise - a.totalPaise);

      return {
        title: 'Customer-wise Sales',
        columns: [
          { key: 'customerName', header: 'Customer' },
          { key: 'customerType', header: 'Type' },
          { key: 'state', header: 'State' },
          { key: 'invoiceCount', header: 'Invoices' },
          { key: 'packetsSold', header: 'Packets Sold' },
          { key: 'taxableRupees', header: 'Taxable (Rs)' },
          { key: 'gstRupees', header: 'GST (Rs)' },
          { key: 'totalRupees', header: 'Total (Rs)' },
        ],
        rows,
      };
    }

    case 'product-sales': {
      const invoices = await Invoice.find({
        ...dateFilter,
        status: { $ne: 'cancelled' },
      });
      const map = new Map();
      for (const inv of invoices) {
        for (const l of inv.lines || []) {
          const pid = String(l.product);
          if (!map.has(pid)) {
            map.set(pid, {
              productName: l.productName,
              hsn: l.hsn,
              packetsSold: 0,
              taxablePaise: 0,
              gstPaise: 0,
              totalPaise: 0,
            });
          }
          const row = map.get(pid);
          row.packetsSold += l.qtyPackets;
          row.taxablePaise += l.taxablePaise;
          row.gstPaise += (l.cgstPaise || 0) + (l.sgstPaise || 0) + (l.igstPaise || 0);
          row.totalPaise += l.lineTotalPaise;
        }
      }
      const rows = Array.from(map.values()).map((r) => ({
        ...r,
        taxableRupees: rupeesNum(r.taxablePaise),
        gstRupees: rupeesNum(r.gstPaise),
        totalRupees: rupeesNum(r.totalPaise),
      }));

      return {
        title: 'Product-wise Sales',
        columns: [
          { key: 'productName', header: 'Product' },
          { key: 'hsn', header: 'HSN' },
          { key: 'packetsSold', header: 'Packets Sold' },
          { key: 'taxableRupees', header: 'Taxable (Rs)' },
          { key: 'gstRupees', header: 'GST (Rs)' },
          { key: 'totalRupees', header: 'Total (Rs)' },
        ],
        rows,
      };
    }

    case 'gst-summary': {
      const [activeInvoices, creditNotes] = await Promise.all([
        Invoice.find({ ...dateFilter, status: { $ne: 'cancelled' } }),
        CreditNote.find(dateFilter),
      ]);

      const summary = {
        b2bCount: 0,
        b2cCount: 0,
        intraTaxablePaise: 0,
        interTaxablePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        grandTotalPaise: 0,
        creditNoteCount: creditNotes.length,
        creditNoteTaxPaise: 0,
        creditNoteTotalPaise: 0,
      };

      const hsnMap = new Map();
      for (const inv of activeInvoices) {
        if (inv.customerGstin) summary.b2bCount += 1;
        else summary.b2cCount += 1;

        if (inv.taxType === 'CGST_SGST') {
          summary.intraTaxablePaise += inv.taxableTotalPaise;
        } else {
          summary.interTaxablePaise += inv.taxableTotalPaise;
        }
        summary.cgstPaise += inv.cgstTotalPaise;
        summary.sgstPaise += inv.sgstTotalPaise;
        summary.igstPaise += inv.igstTotalPaise;
        summary.grandTotalPaise += inv.grandTotalPaise;

        for (const l of inv.lines || []) {
          const key = `${l.hsn}_${l.gstRate}`;
          if (!hsnMap.has(key)) {
            hsnMap.set(key, {
              hsn: l.hsn,
              gstRate: l.gstRate,
              qtyPackets: 0,
              taxablePaise: 0,
              cgstPaise: 0,
              sgstPaise: 0,
              igstPaise: 0,
            });
          }
          const h = hsnMap.get(key);
          h.qtyPackets += l.qtyPackets;
          h.taxablePaise += l.taxablePaise;
          h.cgstPaise += l.cgstPaise || 0;
          h.sgstPaise += l.sgstPaise || 0;
          h.igstPaise += l.igstPaise || 0;
        }
      }

      for (const cn of creditNotes) {
        summary.creditNoteTaxPaise +=
          cn.cgstTotalPaise + cn.sgstTotalPaise + cn.igstTotalPaise;
        summary.creditNoteTotalPaise += cn.grandTotalPaise;
      }

      const rows = Array.from(hsnMap.values()).map((h) => ({
        hsn: h.hsn,
        gstRatePct: `${h.gstRate}%`,
        qtyPackets: h.qtyPackets,
        taxableRupees: rupeesNum(h.taxablePaise),
        cgstRupees: rupeesNum(h.cgstPaise),
        sgstRupees: rupeesNum(h.sgstPaise),
        igstRupees: rupeesNum(h.igstPaise),
        totalTaxRupees: rupeesNum(h.cgstPaise + h.sgstPaise + h.igstPaise),
      }));

      return {
        title: 'GST Summary (GSTR-1 / GSTR-3B)',
        gstr3b: summary,
        columns: [
          { key: 'hsn', header: 'HSN' },
          { key: 'gstRatePct', header: 'GST Rate' },
          { key: 'qtyPackets', header: 'Packets' },
          { key: 'taxableRupees', header: 'Taxable (Rs)' },
          { key: 'cgstRupees', header: 'CGST (Rs)' },
          { key: 'sgstRupees', header: 'SGST (Rs)' },
          { key: 'igstRupees', header: 'IGST (Rs)' },
          { key: 'totalTaxRupees', header: 'Total Tax (Rs)' },
        ],
        rows,
      };
    }

    case 'purchase-register': {
      const purchases = await Purchase.find(dateFilter)
        .populate('supplier', 'name state')
        .populate('lines.item', 'name')
        .sort({ date: -1 });
      const rows = purchases.map((p) => ({
        purchaseNo: p.purchaseNo,
        date: new Date(p.date).toISOString().slice(0, 10),
        supplierName: p.supplier?.name || '-',
        invoiceRef: p.invoiceRef || '-',
        items: (p.lines || [])
          .map((l) => `${l.item?.name || 'Item'}: ${l.qty} ${l.unit}${l.batchNo ? ` (Batch ${l.batchNo})` : ''}`)
          .join('; '),
        totalRupees: rupeesNum(p.totalPaise),
        totalPaise: p.totalPaise,
      }));
      return {
        title: 'Purchase Register',
        columns: [
          { key: 'purchaseNo', header: 'Purchase No' },
          { key: 'date', header: 'Date' },
          { key: 'supplierName', header: 'Supplier' },
          { key: 'invoiceRef', header: 'Bill Ref' },
          { key: 'items', header: 'Items' },
          { key: 'totalRupees', header: 'Total (Rs)' },
        ],
        rows,
      };
    }

    case 'stock-summary': {
      const items = await stockService.summary(to || null);
      const rows = items.map((s) => ({
        name: s.name,
        itemType: s.itemType,
        unit: s.unit,
        openingQty: s.openingQty,
        receiptsQty: s.receiptsQty,
        issuesQty: s.issuesQty,
        adjustmentQty: s.adjustmentQty,
        closingQty: s.closingQty,
        avgRateRupees: rupeesNum(Math.round(s.avgUnitCostPaise)),
        valueRupees: rupeesNum(s.valuePaise),
        lowStock: s.lowStock ? 'LOW' : 'OK',
      }));
      return {
        title: 'Stock Summary (Raw, Packaging & Finished)',
        columns: [
          { key: 'name', header: 'Item' },
          { key: 'itemType', header: 'Type' },
          { key: 'unit', header: 'Unit' },
          { key: 'openingQty', header: 'Opening' },
          { key: 'receiptsQty', header: 'Receipts' },
          { key: 'issuesQty', header: 'Issues' },
          { key: 'closingQty', header: 'Closing' },
          { key: 'avgRateRupees', header: 'Wtd Avg (Rs)' },
          { key: 'valueRupees', header: 'Value (Rs)' },
          { key: 'lowStock', header: 'Status' },
        ],
        rows,
      };
    }

    case 'stock-ledger': {
      const movements = await StockMovement.find(dateFilter)
        .populate('item', 'name')
        .populate('userId', 'name')
        .sort({ date: -1, createdAt: -1 })
        .limit(500);
      const rows = movements.map((m) => ({
        date: new Date(m.date).toISOString().slice(0, 10),
        itemName: m.item?.name || '-',
        itemType: m.itemType,
        movementType: m.movementType,
        sourceDoc: `${m.sourceDocType} (${String(m.sourceDocId).slice(-6)})`,
        qtyIn: m.qtyIn,
        qtyOut: m.qtyOut,
        unit: m.unit,
        valueInRupees: rupeesNum(m.valueInPaise),
        valueOutRupees: rupeesNum(m.valueOutPaise),
        userName: m.userId?.name || '-',
      }));
      return {
        title: 'Stock Ledger (All Movements)',
        columns: [
          { key: 'date', header: 'Date' },
          { key: 'itemName', header: 'Item' },
          { key: 'itemType', header: 'Category' },
          { key: 'movementType', header: 'Movement' },
          { key: 'sourceDoc', header: 'Source Doc' },
          { key: 'qtyIn', header: 'In' },
          { key: 'qtyOut', header: 'Out' },
          { key: 'unit', header: 'Unit' },
          { key: 'valueInRupees', header: 'Val In (Rs)' },
          { key: 'valueOutRupees', header: 'Val Out (Rs)' },
          { key: 'userName', header: 'User' },
        ],
        rows,
      };
    }

    case 'production-report': {
      const runs = await ProductionRun.find(dateFilter)
        .populate('product', 'name')
        .sort({ date: -1 });
      const rows = runs.map((r) => ({
        runNo: r.runNo,
        date: new Date(r.date).toISOString().slice(0, 10),
        productName: r.product?.name || '-',
        expectedOutput: r.expectedOutput,
        actualGoodOutput: r.actualGoodOutput,
        damagedPouches: (r.damagedItems || []).reduce((s, d) => s + d.qty, 0),
        yieldVariancePct: `${r.yieldVariancePct}%`,
        flaggedItems: (r.issuedMaterials || [])
          .filter((m) => m.flagged)
          .map((m) => `${m.name} (${m.variancePct}%)`)
          .join('; ') || 'None',
        materialCostRupees: rupeesNum(r.materialCostPaise),
        overheadsRupees: rupeesNum((r.labourPaise || 0) + (r.powerGasPaise || 0)),
        costPerPacketRupees: rupeesNum(r.costPerPacketPaise),
      }));
      return {
        title: 'Production & Variance Report',
        columns: [
          { key: 'runNo', header: 'Run No' },
          { key: 'date', header: 'Date' },
          { key: 'productName', header: 'Product' },
          { key: 'expectedOutput', header: 'Expected' },
          { key: 'actualGoodOutput', header: 'Good Output' },
          { key: 'damagedPouches', header: 'Damaged' },
          { key: 'yieldVariancePct', header: 'Yield Var %' },
          { key: 'flaggedItems', header: 'Material Alerts' },
          { key: 'materialCostRupees', header: 'Mat Cost (Rs)' },
          { key: 'overheadsRupees', header: 'Overheads (Rs)' },
          { key: 'costPerPacketRupees', header: 'Cost/Pkt (Rs)' },
        ],
        rows,
      };
    }

    case 'collections-ageing': {
      const [rec, payments] = await Promise.all([
        paymentService.getReceivables(to || new Date()),
        Payment.find(dateFilter).populate('customer', 'name').populate('invoice', 'invoiceNo'),
      ]);
      const rows = rec.customers.map((c) => ({
        customerName: c.customerName,
        state: c.state,
        invoicedRupees: rupeesNum(c.invoicedPaise),
        paidRupees: rupeesNum(c.paidPaise),
        outstandingRupees: rupeesNum(c.outstandingPaise),
        bucket0_30Rupees: rupeesNum(c.bucket0_30),
        bucket31_60Rupees: rupeesNum(c.bucket31_60),
        bucket61_90Rupees: rupeesNum(c.bucket61_90),
        bucket90PlusRupees: rupeesNum(c.bucket90Plus),
      }));
      return {
        title: 'Collections & Receivables Ageing',
        totalOutstandingPaise: rec.totalOutstandingPaise,
        collectionsCount: payments.length,
        collectionsTotalPaise: payments.reduce((s, p) => s + p.amountPaise, 0),
        columns: [
          { key: 'customerName', header: 'Customer' },
          { key: 'state', header: 'State' },
          { key: 'invoicedRupees', header: 'Invoiced (Rs)' },
          { key: 'paidRupees', header: 'Collected (Rs)' },
          { key: 'outstandingRupees', header: 'Outstanding (Rs)' },
          { key: 'bucket0_30Rupees', header: '0-30d (Rs)' },
          { key: 'bucket31_60Rupees', header: '31-60d (Rs)' },
          { key: 'bucket61_90Rupees', header: '61-90d (Rs)' },
          { key: 'bucket90PlusRupees', header: '90+d (Rs)' },
        ],
        rows,
      };
    }

    case 'credit-notes': {
      const creditNotes = await CreditNote.find(dateFilter)
        .populate('invoice', 'invoiceNo date')
        .populate('customer', 'name gstin state')
        .sort({ date: -1 });
      const rows = creditNotes.map((cn) => ({
        creditNoteNo: cn.creditNoteNo,
        date: new Date(cn.date).toISOString().slice(0, 10),
        invoiceNo: cn.invoice?.invoiceNo || '-',
        customerName: cn.customer?.name || '-',
        customerGstin: cn.customer?.gstin || '-',
        reason: cn.reason,
        taxableRupees: rupeesNum(cn.taxableTotalPaise),
        cgstRupees: rupeesNum(cn.cgstTotalPaise),
        sgstRupees: rupeesNum(cn.sgstTotalPaise),
        igstRupees: rupeesNum(cn.igstTotalPaise),
        totalRupees: rupeesNum(cn.grandTotalPaise),
        stockReturned: cn.stockReturned ? 'Yes' : 'No',
      }));
      return {
        title: 'Credit Notes Register',
        columns: [
          { key: 'creditNoteNo', header: 'Credit Note #' },
          { key: 'date', header: 'Date' },
          { key: 'invoiceNo', header: 'Original Invoice' },
          { key: 'customerName', header: 'Customer' },
          { key: 'customerGstin', header: 'GSTIN' },
          { key: 'reason', header: 'Reason' },
          { key: 'taxableRupees', header: 'Taxable (Rs)' },
          { key: 'cgstRupees', header: 'CGST (Rs)' },
          { key: 'sgstRupees', header: 'SGST (Rs)' },
          { key: 'igstRupees', header: 'IGST (Rs)' },
          { key: 'totalRupees', header: 'Total (Rs)' },
          { key: 'stockReturned', header: 'Stock Returned' },
        ],
        rows,
      };
    }

    default:
      throw new AppError(`Unknown report type: ${type}`, 400);
  }
}

async function getOwnerDashboard() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);

  const [
    todayOrders,
    recentOrders,
    monthInvoices,
    monthPayments,
    stockSummary,
    receivables,
    flaggedRuns,
    costing,
  ] = await Promise.all([
    Order.find({ date: { $gte: startOfToday } }),
    Order.find()
      .populate('customer', 'name state')
      .populate('salesman', 'name')
      .sort({ date: -1, createdAt: -1 })
      .limit(8),
    Invoice.find({
      status: { $ne: 'cancelled' },
      date: { $gte: startOfMonth },
    }).select('grandTotalPaise'),
    Payment.find({ date: { $gte: startOfMonth } }).select('amountPaise'),
    stockService.summary(),
    paymentService.getReceivables(),
    ProductionRun.find({ hasAlerts: true })
      .populate('product', 'name')
      .sort({ date: -1 })
      .limit(10),
    costingService.getProductCostSummary(),
  ]);

  const lowStockItems = stockSummary.filter((s) => s.lowStock);
  const totalStockValuePaise = stockSummary.reduce((s, i) => s + (i.valuePaise || 0), 0);
  const monthSalesPaise = monthInvoices.reduce((s, i) => s + (i.grandTotalPaise || 0), 0);
  const monthCollectionsPaise = monthPayments.reduce((s, p) => s + (p.amountPaise || 0), 0);

  const ageingSummary = (receivables.customers || []).reduce(
    (acc, c) => {
      acc.bucket0_30 += c.bucket0_30 || 0;
      acc.bucket31_60 += c.bucket31_60 || 0;
      acc.bucket61_90 += c.bucket61_90 || 0;
      acc.bucket90Plus += c.bucket90Plus || 0;
      return acc;
    },
    { bucket0_30: 0, bucket31_60: 0, bucket61_90: 0, bucket90Plus: 0 }
  );

  return {
    kpis: {
      todayOrderCount: todayOrders.length,
      todayOrderValuePaise: todayOrders.reduce((s, o) => s + o.totalPaise, 0),
      outstandingDuesPaise: receivables.totalOutstandingPaise,
      lowStockCount: lowStockItems.length,
      varianceAlertCount: flaggedRuns.length,
      totalStockValuePaise,
      monthSalesPaise,
      monthInvoiceCount: monthInvoices.length,
      monthCollectionsPaise,
    },
    ageingSummary,
    stockLevels: stockSummary,
    lowStockItems,
    varianceAlerts: flaggedRuns.map((r) => ({
      runId: r._id,
      runNo: r.runNo,
      date: r.date,
      productName: r.product?.name || '',
      yieldVariancePct: r.yieldVariancePct,
      yieldFlagged: r.yieldFlagged,
      flaggedMaterials: (r.issuedMaterials || []).filter((m) => m.flagged),
    })),
    productCostAndMargin: costing.products,
    recentOrders,
  };
}

module.exports = { getReport, getOwnerDashboard };
