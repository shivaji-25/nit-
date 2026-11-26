const request = require('supertest');
const app = require('../src/app');
const { User, ROLES } = require('../src/models/User');

describe('Phase 1: Auth & RBAC (M1)', () => {
  const createdUsers = {};

  beforeEach(async () => {
    const passwordHash = await User.hashPassword('Pass@123');
    for (const role of ROLES) {
      createdUsers[role] = await User.create({
        name: `${role} User`,
        email: `${role}@kaverisnacks.in`,
        passwordHash,
        role,
      });
    }
  });

  test('POST /api/auth/login returns JWT and user profile without passwordHash', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'salesman@kaverisnacks.in', password: 'Pass@123' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('salesman');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  test('POST /api/auth/login rejects invalid credentials and inactive users', async () => {
    const badPass = await request(app)
      .post('/api/auth/login')
      .send({ email: 'salesman@kaverisnacks.in', password: 'wrong' });
    expect(badPass.status).toBe(401);

    await User.updateOne({ email: 'salesman@kaverisnacks.in' }, { active: false });
    const inactive = await request(app)
      .post('/api/auth/login')
      .send({ email: 'salesman@kaverisnacks.in', password: 'Pass@123' });
    expect(inactive.status).toBe(401);
  });

  test('GET /api/auth/me requires valid Bearer JWT', async () => {
    const noToken = await request(app).get('/api/auth/me');
    expect(noToken.status).toBe(401);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@kaverisnacks.in', password: 'Pass@123' });

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('admin@kaverisnacks.in');
    expect(me.body.user.role).toBe('admin');
  });

  test('requireRole enforces strict RBAC on API routes across all 5 roles', async () => {
    const tokens = {};
    for (const role of ROLES) {
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: `${role}@kaverisnacks.in`, password: 'Pass@123' });
      tokens[role] = login.body.token;
    }

    // Only matching role can access /api/rbac/ping/:role
    for (const targetRole of ROLES) {
      for (const callerRole of ROLES) {
        const res = await request(app)
          .get(`/api/rbac/ping/${targetRole}`)
          .set('Authorization', `Bearer ${tokens[callerRole]}`);
        if (callerRole === targetRole) {
          expect(res.status).toBe(200);
        } else {
          expect(res.status).toBe(403);
        }
      }
    }

    // Settings update is admin-only; read is allowed for authenticated roles
    const ownerRead = await request(app)
      .get('/api/settings')
      .set('Authorization', `Bearer ${tokens.owner}`);
    expect(ownerRead.status).toBe(200);
    expect(ownerRead.body.settings.factoryState).toBe('Tamil Nadu');
    expect(ownerRead.body.settings.varianceTolerancePct).toBe(3);
    expect(ownerRead.body.settings.invoiceFooter).toBe('Thank you for your business.');

    const acctPut = await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${tokens.accountant}`)
      .send({ varianceTolerancePct: 5 });
    expect(acctPut.status).toBe(403);

    const adminPut = await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        varianceTolerancePct: 4,
        companyPhone: '+91 98765 43210',
        companyEmail: 'BILLING@KAVERI.IN',
        invoiceFooter: 'Thank you for your business.',
      });
    expect(adminPut.status).toBe(200);
    expect(adminPut.body.settings.varianceTolerancePct).toBe(4);
    expect(adminPut.body.settings.companyPhone).toBe('+91 98765 43210');
    expect(adminPut.body.settings.companyEmail).toBe('billing@kaveri.in');
    expect(adminPut.body.settings.invoiceFooter).toBe('Thank you for your business.');

    const invalidEmail = await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ companyEmail: 'not-an-email' });
    expect(invalidEmail.status).toBe(400);

    const persistedSettings = await request(app)
      .get('/api/settings')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(persistedSettings.body.settings.companyEmail).toBe('billing@kaveri.in');
    expect(persistedSettings.body.settings.invoiceFooter).toBe('Thank you for your business.');
  });
});
