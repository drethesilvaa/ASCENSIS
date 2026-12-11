import { createTestApp, type TestApp } from './helpers.js';

const TOKEN = 'release-token-for-tests-0123456789abcdef';

describe('app version and test releases', () => {
  let t: TestApp;
  beforeAll(async () => {
    process.env.RELEASE_TOKEN = TOKEN;
    process.env.APP_IOS_UPDATE_URL = 'itms-beta://';
    t = await createTestApp();
    await t.prisma.$executeRawUnsafe('TRUNCATE TABLE "AppRelease"');
  });
  afterAll(async () => {
    delete process.env.RELEASE_TOKEN;
    delete process.env.APP_IOS_UPDATE_URL;
    await t.close();
  });

  it('offers no build until one is recorded', async () => {
    const res = await t.api().get('/api/v1/app/version?platform=android').expect(200);
    expect(res.body).toMatchObject({ platform: 'android', latestBuild: null, storeUrl: expect.stringContaining('play.google.com') });
  });

  it('refuses releases without the token', async () => {
    await t.api().post('/api/v1/app/releases').send({ platform: 'android', version: '1.0.0', buildNumber: 5 }).expect(401);
    await t.api().post('/api/v1/app/releases').set('Authorization', 'Bearer wrong').send({ platform: 'android', version: '1.0.0', buildNumber: 5 }).expect(401);
  });

  it('offers Android builds at once and iOS builds after Apple processing', async () => {
    const auth = { Authorization: `Bearer ${TOKEN}` };
    await t.api().post('/api/v1/app/releases').set(auth).send({ platform: 'android', version: '1.0.0', buildNumber: 7, easBuildId: 'b-android-7' }).expect(201);
    // Announcing the same build again changes nothing.
    await t.api().post('/api/v1/app/releases').set(auth).send({ platform: 'android', version: '1.0.0', buildNumber: 7, easBuildId: 'b-android-7' }).expect(201);
    expect(await t.prisma.appRelease.count({ where: { easBuildId: 'b-android-7' } })).toBe(1);
    const android = await t.api().get('/api/v1/app/version?platform=android').expect(200);
    expect(android.body.latestBuild).toEqual({ version: '1.0.0', buildNumber: 7 });

    await t.api().post('/api/v1/app/releases').set(auth).send({ platform: 'ios', version: '1.0.0', buildNumber: 9, easBuildId: 'b-ios-9' }).expect(201);
    const before = await t.api().get('/api/v1/app/version?platform=ios').expect(200);
    expect(before.body).toMatchObject({ latestBuild: null, storeUrl: 'itms-beta://' });
    await t.prisma.appRelease.update({ where: { easBuildId: 'b-ios-9' }, data: { availableAt: new Date(Date.now() - 1000) } });
    const after = await t.api().get('/api/v1/app/version?platform=ios').expect(200);
    expect(after.body.latestBuild).toEqual({ version: '1.0.0', buildNumber: 9 });
  });
});
