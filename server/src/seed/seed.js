const mongoose = require('mongoose');
require('dotenv').config();
const { connectDB } = require('../config/db');
const { User } = require('../models/User');
const Settings = require('../models/Settings');
const RawMaterial = require('../models/RawMaterial');
const PackagingItem = require('../models/PackagingItem');
const Product = require('../models/Product');
const PriceList = require('../models/PriceList');
const Supplier = require('../models/Supplier');
const Customer = require('../models/Customer');
const BOM = require('../models/BOM');
const stockService = require('../services/stockService');
const purchaseService = require('../services/purchaseService');
const productionService = require('../services/productionService');
const orderService = require('../services/orderService');
const invoiceService = require('../services/invoiceService');
const paymentService = require('../services/paymentService');

async function seedDatabase({
  skipConnect = false,
  reset = false,
  withBenchmarkFlow = false,
} = {}) {
  if (!skipConnect) {
    await connectDB();
  }

  if (reset) {
    await Promise.all([
      User.deleteMany({}),
      Settings.deleteMany({}),
      RawMaterial.deleteMany({}),
      PackagingItem.deleteMany({}),
      Product.deleteMany({}),
      PriceList.deleteMany({}),
      Supplier.deleteMany({}),
      Customer.deleteMany({}),
      BOM.deleteMany({}),
    ]);
    await mongoose.connection.db.collection('stockmovements').deleteMany({});
    await mongoose.connection.db.collection('counters').deleteMany({});
    await mongoose.connection.db.collection('purchases').deleteMany({});
    await mongoose.connection.db.collection('productionruns').deleteMany({});
    await mongoose.connection.db.collection('orders').deleteMany({});
    await mongoose.connection.db.collection('invoices').deleteMany({});
    await mongoose.connection.db.collection('creditnotes').deleteMany({});
    await mongoose.connection.db.collection('payments').deleteMany({});
    await mongoose.connection.db.collection('auditlogs').deleteMany({});
  }

  const existingAdmin = await User.findOne({ email: 'admin@kaverisnacks.in' });
  if (existingAdmin && !reset) {
    return { skipped: true };
  }

  const passwordHash = await User.hashPassword('Pass@123');
  const [salesmanA, salesmanB, admin, production, accountant, owner] =
    await User.insertMany([
      {
        name: 'Arun (Salesman A)',
        email: 'salesman.a@kaverisnacks.in',
        passwordHash,
        role: 'salesman',
        phone: '9840011101',
      },
      {
        name: 'Bala (Salesman B)',
        email: 'salesman.b@kaverisnacks.in',
        passwordHash,
        role: 'salesman',
        phone: '9840011102',
      },
      {
        name: 'Priya (Admin)',
        email: 'admin@kaverisnacks.in',
        passwordHash,
        role: 'admin',
        phone: '9840011103',
      },
      {
        name: 'Karthik (Production)',
        email: 'production@kaverisnacks.in',
        passwordHash,
        role: 'production',
        phone: '9840011104',
      },
      {
        name: 'Meenakshi (Accountant)',
        email: 'accountant@kaverisnacks.in',
        passwordHash,
        role: 'accountant',
        phone: '9840011105',
      },
      {
        name: 'Sundar (Owner)',
        email: 'owner@kaverisnacks.in',
        passwordHash,
        role: 'owner',
        phone: '9840011106',
      },
    ]);

  await Settings.create({
    key: 'global',
    companyName: 'Kaveri Traditional Snacks Pvt Ltd',
    factoryState: 'Tamil Nadu',
    factoryGstin: '33AAACK1234A1Z5',
    factoryAddress: '42 Industrial Estate, Erode, Tamil Nadu - 638001',
    varianceTolerancePct: 3,
  });

  const [flour, oil, spice] = await RawMaterial.insertMany([
    { name: 'Flour', baseUnit: 'kg', reorderLevel: 30 },
    { name: 'Cooking oil', baseUnit: 'litre', reorderLevel: 15 },
    { name: 'Salt and spice mix', baseUnit: 'kg', reorderLevel: 2 },
  ]);

  const [pouch200, carton] = await PackagingItem.insertMany([
    { name: '200 g pouch', baseUnit: 'piece', reorderLevel: 150 },
    { name: 'Carton (20 packets)', baseUnit: 'piece', reorderLevel: 10 },
  ]);

  const bom = await BOM.create({
    name: 'Murukku Base Batch',
    batchOutputWeight: 40,
    batchOutputUnit: 'kg',
    lines: [
      {
        item: flour._id,
        itemType: 'raw',
        itemRefModel: 'RawMaterial',
        qtyPerBatch: 40,
        unit: 'kg',
      },
      {
        item: oil._id,
        itemType: 'raw',
        itemRefModel: 'RawMaterial',
        qtyPerBatch: 10,
        unit: 'litre',
      },
      {
        item: spice._id,
        itemType: 'raw',
        itemRefModel: 'RawMaterial',
        qtyPerBatch: 1.2,
        unit: 'kg',
      },
    ],
  });

  const murukku200 = await Product.create({
    name: 'Murukku 200 g',
    sku: 'MRK-200',
    packSize: 200,
    unit: 'g',
    hsn: '21069099',
    gstRate: 5,
    sellingPricePaise: 5000,
    bom: bom._id,
    pouchItem: pouch200._id,
    cartonItem: carton._id,
    packetsPerCarton: 20,
  });

  await PriceList.create({
    product: murukku200._id,
    customer: null,
    pricePaise: 5000,
  });

  const supplier = await Supplier.create({
    name: 'Erode Agro Mills',
    gstin: '33AAEAE8888B1Z1',
    state: 'Tamil Nadu',
    phone: '9443012345',
    address: 'Bhavani Main Road, Erode, Tamil Nadu',
  });

  const [retailerA, distributorB] = await Customer.insertMany([
    {
      name: 'Retailer A',
      customerType: 'retailer',
      gstin: '33AAACR5555A1Z9',
      state: 'Tamil Nadu',
      address: '18 Anna Salai, Salem, Tamil Nadu',
      phone: '9842211111',
      assignedSalesman: salesmanA._id,
    },
    {
      name: 'Distributor B',
      customerType: 'distributor',
      gstin: '29AAACD7777B1Z4',
      state: 'Karnataka',
      address: '92 Chickpet Cross, Bengaluru, Karnataka',
      phone: '9845022222',
      assignedSalesman: salesmanB._id,
    },
  ]);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const openingDate = new Date('2026-11-01T09:00:00Z');
      const openings = [
        { item: flour._id, itemType: 'raw', qtyIn: 100, unit: 'kg', unitRatePaise: 4200 },
        { item: oil._id, itemType: 'raw', qtyIn: 30, unit: 'litre', unitRatePaise: 14000 },
        { item: spice._id, itemType: 'raw', qtyIn: 5, unit: 'kg', unitRatePaise: 20000 },
        { item: pouch200._id, itemType: 'packaging', qtyIn: 500, unit: 'piece', unitRatePaise: 250 },
        { item: carton._id, itemType: 'packaging', qtyIn: 30, unit: 'piece', unitRatePaise: 1500 },
        { item: murukku200._id, itemType: 'finished', qtyIn: 50, unit: 'packet', unitRatePaise: 3000 },
      ];
      for (const op of openings) {
        await stockService.postMovement(session, {
          ...op,
          movementType: 'opening',
          sourceDocType: 'OpeningBalance',
          sourceDocId: new mongoose.Types.ObjectId(),
          date: openingDate,
          userId: admin._id,
          notes: 'Initial benchmark opening stock',
        });
      }
    });
  } finally {
    await session.endSession();
  }

  if (withBenchmarkFlow) {
    // Execute full benchmark Steps 1-8 so live UI & reports have complete end-to-end data
    await purchaseService.createPurchase(
      {
        supplier: supplier._id,
        date: new Date('2026-11-10T10:00:00Z'),
        invoiceRef: 'EAM-2026-114',
        lines: [{ item: flour._id, itemType: 'raw', qty: 60, unit: 'kg', ratePaise: 4500 }],
      },
      production._id
    );

    const run = await productionService.createRun(
      {
        product: murukku200._id,
        batches: 1,
        date: new Date('2026-11-12T11:00:00Z'),
        issuedMaterials: [
          { item: flour._id, itemType: 'raw', actualQty: 40, unit: 'kg' },
          { item: oil._id, itemType: 'raw', actualQty: 10.5, unit: 'litre' },
          { item: spice._id, itemType: 'raw', actualQty: 1.2, unit: 'kg' },
        ],
        actualGoodOutput: 188,
        damagedItems: [{ item: pouch200._id, qty: 6, unit: 'piece' }],
        cartonsUsed: 9,
        notes: 'Batch #1 Murukku 200 g',
      },
      production._id
    );

    await productionService.updateRunOverheads(
      run._id,
      {
        labourPaise: 120000,
        powerGasPaise: 60000,
        reason: 'Allocated shift labour and gas/power overheads',
      },
      production._id
    );

    const { order: orderA } = await orderService.createOrder(
      {
        customer: retailerA._id,
        date: new Date('2026-11-15T09:30:00Z'),
        lines: [{ product: murukku200._id, qty: 150, unit: 'packet' }],
      },
      salesmanA
    );
    await orderService.approveOrder(orderA._id, admin._id);
    const invoiceA = await invoiceService.createInvoiceFromOrder(orderA._id, admin._id, {
      date: new Date('2026-11-15T14:00:00Z'),
    });
    await invoiceService.dispatchInvoice(invoiceA._id, admin._id, {
      date: new Date('2026-11-16T09:00:00Z'),
    });

    await orderService.createOrder(
      {
        customer: distributorB._id,
        date: new Date('2026-11-26T10:00:00Z'),
        lines: [{ product: murukku200._id, qty: 120, unit: 'packet' }],
      },
      salesmanB
    );

    await paymentService.recordPayment(
      {
        invoice: invoiceA._id,
        amountPaise: 400000,
        mode: 'upi',
        referenceNo: 'UPI-6319200412',
        date: new Date('2026-11-20T16:00:00Z'),
      },
      admin._id
    );
  }

  return {
    skipped: false,
    users: { salesmanA, salesmanB, admin, production, accountant, owner },
    masters: {
      flour,
      oil,
      spice,
      pouch200,
      carton,
      bom,
      murukku200,
      supplier,
      retailerA,
      distributorB,
    },
  };
}

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  const openingOnly = process.argv.includes('--opening-only');
  seedDatabase({ reset, withBenchmarkFlow: !openingOnly })
    .then((res) => {
      console.log(
        res.skipped
          ? 'Database already seeded (use --reset to re-seed).'
          : 'Seeded benchmark dataset and test users successfully.'
      );
      return mongoose.disconnect();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
