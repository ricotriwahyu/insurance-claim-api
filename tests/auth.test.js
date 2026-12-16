const { app, request, makeUser, bearer, PASSWORD } = require('./helpers');

describe('auth', () => {
  test('registers a customer and returns a token', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Rina Wijaya', email: 'Rina@Example.com', password: PASSWORD });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: 'rina@example.com', role: 'customer' });
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  test('rejects a duplicate email', async () => {
    const body = { name: 'Dup User', email: 'dup@example.com', password: PASSWORD };
    await request(app).post('/api/auth/register').send(body);
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(409);
  });

  test('returns field-level validation errors', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'X', email: 'not-an-email', password: 'short' });

    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  test('logs in with valid credentials and rejects a wrong password', async () => {
    const user = makeUser('customer');
    const ok = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toEqual(expect.any(String));

    const bad = await request(app).post('/api/auth/login').send({ email: user.email, password: 'wrong-pass' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.message).toBe('Invalid email or password');
  });

  test('GET /auth/me requires a valid token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect(
      (await request(app).get('/api/auth/me').set('Authorization', 'Bearer nope')).status,
    ).toBe(401);

    const user = makeUser('agent');
    const res = await request(app).get('/api/auth/me').set(bearer(user));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: user.id, role: 'agent' });
  });

  test('only admins can create staff accounts', async () => {
    const admin = makeUser('admin');
    const agent = makeUser('agent');
    const body = { name: 'New Agent', email: 'new.agent@test.local', password: PASSWORD, role: 'agent' };

    expect((await request(app).post('/api/users').set(bearer(agent)).send(body)).status).toBe(403);
    const res = await request(app).post('/api/users').set(bearer(admin)).send(body);
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('agent');
  });

  test('unknown routes return 404 JSON', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.message).toMatch(/not found/);
  });

  test('malformed JSON returns 400', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
  });
});
