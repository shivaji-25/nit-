const express = require('express');
const AuditLog = require('../models/AuditLog');
const Order = require('../models/Order');
const Invoice = require('../models/Invoice');
const ProductionRun = require('../models/ProductionRun');
const { auth, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../utils/errors');

const router = express.Router();

router.get(
  '/',
  auth,
  requireRole('owner', 'admin', 'accountant'),
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.entityType && req.query.entityType !== 'all') {
      filter.entityType = req.query.entityType;
    }
    if (req.query.action && req.query.action !== 'all') {
      filter.action = req.query.action;
    }
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) {
        const end = new Date(req.query.to);
        if (req.query.to.length <= 10) end.setUTCHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    const rawLogs = await AuditLog.find(filter)
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    // Batch-resolve human-readable document numbers for Order, Invoice, ProductionRun
    const orderIds = [];
    const invoiceIds = [];
    const runIds = [];
    for (const l of rawLogs) {
      if (l.entityType === 'Order') orderIds.push(l.entityId);
      else if (l.entityType === 'Invoice') invoiceIds.push(l.entityId);
      else if (l.entityType === 'ProductionRun') runIds.push(l.entityId);
    }

    const [orders, invoices, runs] = await Promise.all([
      orderIds.length ? Order.find({ _id: { $in: orderIds } }, 'orderNo').lean() : [],
      invoiceIds.length ? Invoice.find({ _id: { $in: invoiceIds } }, 'invoiceNo').lean() : [],
      runIds.length ? ProductionRun.find({ _id: { $in: runIds } }, 'runNo').lean() : [],
    ]);

    const labelMap = new Map();
    for (const o of orders) labelMap.set(String(o._id), o.orderNo);
    for (const i of invoices) labelMap.set(String(i._id), i.invoiceNo);
    for (const r of runs) labelMap.set(String(r._id), r.runNo);

    const logs = rawLogs.map((l) => ({
      ...l,
      entityLabel: labelMap.get(String(l.entityId)) || String(l.entityId).slice(-6),
    }));

    res.json({ logs });
  })
);

module.exports = router;
