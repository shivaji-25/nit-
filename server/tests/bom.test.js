const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');
const RawMaterial = require('../src/models/RawMaterial');
const PackagingItem = require('../src/models/PackagingItem');
const Product = require('../src/models/Product');

describe('Phase 3 (Tests First): Pack-Independent BOM (M5 + Rule 8)', () => {
  let tokens = {};
  let flour;
  let oil;
  let spice;
  let pouch200;
  let pouch500;
  let carton;
  let murukku200;
  let murukku500;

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
    pouch200 = await PackagingItem.create({ name: '200 g pouch', baseUnit: 'piece' });
    pouch500 = await PackagingItem.create({ name: '500 g pouch', baseUnit: 'piece' });
    carton = await PackagingItem.create({ name: 'Carton', baseUnit: 'piece' });

    murukku200 = await Product.create({
      name: 'Murukku 200 g',
      packSize: 200,
      unit: 'g',
      hsn: '21069099',
      gstRate: 5,
      sellingPricePaise: 5000,
      pouchItem: pouch200._id,
      cartonItem: carton._id,
      packetsPerCarton: 20,
    });

    murukku500 = await Product.create({
      name: 'Murukku 500 g',
      packSize: 500,
      unit: 'g',
      hsn: '21069099',
      gstRate: 5,
      sellingPricePaise: 12000,
      pouchItem: pouch500._id,
      cartonItem: carton._id,
      packetsPerCarton: 20,
    });
  });

  test('Single shared BOM computes 200 packets for 200 g pack and 80 packets for 500 g pack', async () => {
    const bomRes = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Murukku Base Batch',
        batchOutputWeight: 40,
        batchOutputUnit: 'kg',
        lines: [
          { item: flour._id, itemType: 'raw', qtyPerBatch: 40, unit: 'kg' },
          { item: oil._id, itemType: 'raw', qtyPerBatch: 10, unit: 'litre' },
          { item: spice._id, itemType: 'raw', qtyPerBatch: 1.2, unit: 'kg' },
        ],
      });
    expect(bomRes.status).toBe(201);
    const bomId = bomRes.body.bom._id;

    // Link BOTH pack sizes to the SAME BOM
    await request(app)
      .put(`/api/masters/products/${murukku200._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ bom: bomId });

    await request(app)
      .put(`/api/masters/products/${murukku500._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ bom: bomId });

    const plan200 = await request(app)
      .get(`/api/boms/for-product/${murukku200._id}?batches=1`)
      .set('Authorization', `Bearer ${tokens.production}`);
    expect(plan200.status).toBe(200);
    expect(plan200.body.expectedOutputPackets).toBe(200);
    expect(plan200.body.packaging.pouchesExpected).toBe(200);
    expect(plan200.body.packaging.cartonsExpected).toBe(10);

    const plan500 = await request(app)
      .get(`/api/boms/for-product/${murukku500._id}?batches=1`)
      .set('Authorization', `Bearer ${tokens.production}`);
    expect(plan500.status).toBe(200);
    expect(plan500.body.expectedOutputPackets).toBe(80);
    expect(plan500.body.packaging.pouchesExpected).toBe(80);
    expect(plan500.body.packaging.cartonsExpected).toBe(4);
  });

  test('Non-admin cannot create or edit BOMs', async () => {
    const res = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        name: 'Unauthorized BOM',
        batchOutputWeight: 40,
        batchOutputUnit: 'kg',
        lines: [],
      });
    expect(res.status).toBe(403);
  });

  test('BOM writes reject invalid ingredients and incompatible units but allow piece output', async () => {
    const invalidUnit = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Invalid Unit',
        batchOutputWeight: 40,
        batchOutputUnit: 'kg',
        lines: [{ item: flour._id, itemType: 'raw', qtyPerBatch: 1, unit: 'litre' }],
      });
    expect(invalidUnit.status).toBe(400);

    const cartonItem = await PackagingItem.create({
      name: 'Multipack carton',
      baseUnit: 'carton',
    });
    const compatiblePackagingUnit = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Carton Recipe',
        batchOutputWeight: 40,
        batchOutputUnit: 'kg',
        lines: [
          { item: cartonItem._id, itemType: 'packaging', qtyPerBatch: 2, unit: 'packet' },
        ],
      });
    expect(compatiblePackagingUnit.status).toBe(201);

    const missingItem = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Missing Ingredient',
        batchOutputWeight: 40,
        batchOutputUnit: 'kg',
        lines: [
          {
            item: new Product()._id,
            itemType: 'raw',
            qtyPerBatch: 1,
            unit: 'kg',
          },
        ],
      });
    expect(missingItem.status).toBe(400);

    const pieceOutput = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Piece Output Recipe',
        batchOutputWeight: 40,
        batchOutputUnit: 'piece',
        lines: [{ item: flour._id, itemType: 'raw', qtyPerBatch: 1, unit: 'kg' }],
      });
    expect(pieceOutput.status).toBe(201);
    expect(pieceOutput.body.bom.batchOutputUnit).toBe('piece');

    const incompatibleLink = await request(app)
      .put(`/api/masters/products/${murukku200._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ bom: pieceOutput.body.bom._id });
    expect(incompatibleLink.status).toBe(400);

    const packetFallback = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Packet Output Recipe',
        batchOutputWeight: 1,
        batchOutputUnit: 'piece',
        batchOutputPackets: 36,
        lines: [{ item: flour._id, itemType: 'raw', qtyPerBatch: 1, unit: 'kg' }],
      });
    expect(packetFallback.status).toBe(201);
    const fallbackLink = await request(app)
      .put(`/api/masters/products/${murukku200._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ bom: packetFallback.body.bom._id });
    expect(fallbackLink.status).toBe(200);
    const fallbackPlan = await request(app)
      .get(`/api/boms/for-product/${murukku200._id}`)
      .set('Authorization', `Bearer ${tokens.production}`);
    expect(fallbackPlan.status).toBe(200);
    expect(fallbackPlan.body.expectedOutputPackets).toBe(36);

    const invalidItemType = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Invalid Item Type',
        batchOutputWeight: 40,
        batchOutputUnit: 'kg',
        lines: [{ item: flour._id, itemType: 'finished', qtyPerBatch: 1, unit: 'kg' }],
      });
    expect(invalidItemType.status).toBe(400);

    const invalidUpdate = await request(app)
      .put(`/api/boms/${pieceOutput.body.bom._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        lines: [{ item: flour._id, itemType: 'raw', qtyPerBatch: 1, unit: 'ml' }],
      });
    expect(invalidUpdate.status).toBe(400);

    const persisted = await request(app)
      .get('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(persisted.body.boms).toHaveLength(3);
    expect(persisted.body.boms.map((bom) => bom.name)).toContain('Piece Output Recipe');
  });

  test('Deleting a BOM atomically unlinks products and prevents production plans using it', async () => {
    const created = await request(app)
      .post('/api/boms')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Removable BOM',
        batchOutputWeight: 40,
        batchOutputUnit: 'kg',
        lines: [{ item: flour._id, itemType: 'raw', qtyPerBatch: 40, unit: 'kg' }],
      });
    expect(created.status).toBe(201);

    await request(app)
      .put(`/api/masters/products/${murukku200._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ bom: created.body.bom._id });

    const incompatibleUpdate = await request(app)
      .put(`/api/boms/${created.body.bom._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ batchOutputUnit: 'piece' });
    expect(incompatibleUpdate.status).toBe(400);

    const deleted = await request(app)
      .delete(`/api/boms/${created.body.bom._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.bom.active).toBe(false);

    const product = await Product.findById(murukku200._id);
    expect(product.bom).toBeNull();

    const plan = await request(app)
      .get(`/api/boms/for-product/${murukku200._id}`)
      .set('Authorization', `Bearer ${tokens.production}`);
    expect(plan.status).toBe(404);
  });
});
