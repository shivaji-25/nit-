const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');

describe('Phase 2: Masters CRUD, PriceList & RBAC (M2)', () => {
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
  });

  test('Admin can create/update all master types; non-admins are blocked on writes', async () => {
    // Raw material
    const rmForbidden = await request(app)
      .post('/api/masters/raw-materials')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({ name: 'Rice Flour', baseUnit: 'kg' });
    expect(rmForbidden.status).toBe(403);

    const rmRes = await request(app)
      .post('/api/masters/raw-materials')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Flour', baseUnit: 'kg', reorderLevel: 20 });
    expect(rmRes.status).toBe(201);

    // Packaging item
    const pouchRes = await request(app)
      .post('/api/masters/packaging')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: '200 g pouch', baseUnit: 'piece', reorderLevel: 100 });
    expect(pouchRes.status).toBe(201);

    // Product with integer paise validation
    const floatProd = await request(app)
      .post('/api/masters/products')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Murukku 200 g',
        packSize: 200,
        unit: 'g',
        hsn: '21069099',
        gstRate: 5,
        sellingPricePaise: 50.5,
      });
    expect(floatProd.status).toBe(400);

    const prodRes = await request(app)
      .post('/api/masters/products')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Murukku 200 g',
        packSize: 200,
        unit: 'g',
        hsn: '21069099',
        gstRate: 5,
        sellingPricePaise: 5000,
        pouchItem: pouchRes.body.item._id,
      });
    expect(prodRes.status).toBe(201);

    // Supplier
    const supRes = await request(app)
      .post('/api/masters/suppliers')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Erode Millers', state: 'Tamil Nadu' });
    expect(supRes.status).toBe(201);

    // Accountant can read masters but cannot mutate
    const acctRead = await request(app)
      .get('/api/masters/products')
      .set('Authorization', `Bearer ${tokens.accountant}`);
    expect(acctRead.status).toBe(200);
    expect(acctRead.body.items).toHaveLength(1);

    // Salesman cannot read raw materials or suppliers
    const salesRaw = await request(app)
      .get('/api/masters/raw-materials')
      .set('Authorization', `Bearer ${tokens.salesman}`);
    expect(salesRaw.status).toBe(403);
  });

  test('Admin manages team users without exposing password hashes', async () => {
    const invalidRole = await request(app)
      .post('/api/masters/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Invalid User',
        email: 'invalid.user@kaverisnacks.in',
        password: 'Salesman@123',
        role: 'unknown',
      });
    expect(invalidRole.status).toBe(400);

    const forbidden = await request(app)
      .post('/api/masters/users')
      .set('Authorization', `Bearer ${tokens.production}`)
      .send({
        name: 'New Salesman',
        email: 'new.salesman@kaverisnacks.in',
        password: 'Salesman@123',
        role: 'salesman',
      });
    expect(forbidden.status).toBe(403);

    const created = await request(app)
      .post('/api/masters/users')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'New Salesman',
        email: 'new.salesman@kaverisnacks.in',
        password: 'Salesman@123',
        role: 'salesman',
        phone: '9840012345',
      });
    expect(created.status).toBe(201);
    expect(created.body.item.passwordHash).toBeUndefined();
    expect(created.body.item.phone).toBe('9840012345');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'new.salesman@kaverisnacks.in', password: 'Salesman@123' });
    expect(login.status).toBe(200);

    const updated = await request(app)
      .put(`/api/masters/users/${created.body.item._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ role: 'production', phone: '9840099999' });
    expect(updated.status).toBe(200);
    expect(updated.body.item.role).toBe('production');

    const restoredRole = await request(app)
      .put(`/api/masters/users/${created.body.item._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ role: 'salesman' });
    expect(restoredRole.status).toBe(200);

    const deactivated = await request(app)
      .delete(`/api/masters/users/${created.body.item._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.item.active).toBe(false);

    const inactiveLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'new.salesman@kaverisnacks.in', password: 'Salesman@123' });
    expect(inactiveLogin.status).toBe(401);

    const allUsers = await request(app)
    .get('/api/masters/users')
    .set('Authorization', `Bearer ${tokens.admin}`);
    expect(allUsers.status).toBe(200);
    const inactiveUser = allUsers.body.items.find((item) => item._id === created.body.item._id);
    expect(inactiveUser.active).toBe(false);
    expect(inactiveUser.passwordHash).toBeUndefined();

    const reactivated = await request(app)
    .put(`/api/masters/users/${created.body.item._id}`)
    .set('Authorization', `Bearer ${tokens.admin}`)
    .send({ active: true });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.item.active).toBe(true);

    const cannotDeactivateSelf = await request(app)
      .delete(`/api/masters/users/${users.admin._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(cannotDeactivateSelf.status).toBe(400);

    const cannotChangeOwnRole = await request(app)
    .put(`/api/masters/users/${users.admin._id}`)
    .set('Authorization', `Bearer ${tokens.admin}`)
    .send({ role: 'owner' });
    expect(cannotChangeOwnRole.status).toBe(400);

    const activeSalesmen = await request(app)
      .get('/api/auth/users?role=salesman')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(activeSalesmen.body.users).toHaveLength(2);
    expect(activeSalesmen.body.users.map((item) => item.email)).toContain(
    'new.salesman@kaverisnacks.in'
    );
  });

  test('Salesman sees only assigned customers; PriceList resolves customer override -> default -> product', async () => {
    const salesman2 = await User.create({
      name: 'Salesman B',
      email: 'salesman.b@kaverisnacks.in',
      passwordHash: await User.hashPassword('Pass@123'),
      role: 'salesman',
    });

    const prod = await request(app)
      .post('/api/masters/products')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Murukku 200 g',
        packSize: 200,
        unit: 'g',
        hsn: '21069099',
        gstRate: 5,
        sellingPricePaise: 5000,
      });

    const custA = await request(app)
      .post('/api/masters/customers')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Retailer A',
        customerType: 'retailer',
        state: 'Tamil Nadu',
        assignedSalesman: users.salesman._id,
      });

    const custB = await request(app)
      .post('/api/masters/customers')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Distributor B',
        customerType: 'distributor',
        state: 'Karnataka',
        assignedSalesman: salesman2._id,
      });

    const salesCusts = await request(app)
      .get('/api/masters/customers')
      .set('Authorization', `Bearer ${tokens.salesman}`);
    expect(salesCusts.status).toBe(200);
    expect(salesCusts.body.items).toHaveLength(1);
    expect(salesCusts.body.items[0].name).toBe('Retailer A');

    // Default price list override
    await request(app)
      .post('/api/masters/price-list')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ product: prod.body.item._id, customer: null, pricePaise: 4900 });

    // Customer-specific price override for Distributor B
    await request(app)
      .post('/api/masters/price-list')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        product: prod.body.item._id,
        customer: custB.body.item._id,
        pricePaise: 4600,
      });

    const resA = await request(app)
      .get(`/api/masters/price-list/resolve?productId=${prod.body.item._id}&customerId=${custA.body.item._id}`)
      .set('Authorization', `Bearer ${tokens.salesman}`);
    expect(resA.body.pricePaise).toBe(4900);

    const resB = await request(app)
      .get(`/api/masters/price-list/resolve?productId=${prod.body.item._id}&customerId=${custB.body.item._id}`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(resB.body.pricePaise).toBe(4600);
  });
});
