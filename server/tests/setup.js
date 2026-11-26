const fs = require('fs');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

let replSet;

beforeAll(async () => {
  const winSystemBinary = 'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe';
  const binaryOpts = fs.existsSync(winSystemBinary)
    ? { systemBinary: winSystemBinary, version: '8.3.2' }
    : undefined;

  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    ...(binaryOpts ? { binary: binaryOpts } : {}),
  });

  const uri = replSet.getUri();
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
});

beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) {
    await replSet.stop();
  }
});
