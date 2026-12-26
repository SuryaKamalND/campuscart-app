// CONCEPT: Indexing for query performance (Mongo): the same query with and without the index
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { CATEGORIES, Listing } from '../src/models/Listing.js';

const COUNT = 20_000;
const stages = (plan) => [plan.stage, ...(plan.inputStage ? stages(plan.inputStage) : [])];

// A database of its own, deleted at the end. Your real data isn't touched.
await mongoose.connect(env.MONGO_URI, { dbName: 'campuscart_explain' });
try {
  await mongoose.connection.dropDatabase();
  await Listing.init();
  await Listing.createIndexes();
  const seller = new mongoose.Types.ObjectId();
  await Listing.collection.insertMany(Array.from({ length: COUNT }, (_, i) => ({
    seller, title: `Item ${i}`, description: 'Generated for the index test', category: CATEGORIES[i % CATEGORIES.length],
    condition: 'good', pricePaise: 100 + i, images: [], status: i % 10 ? 'available' : 'sold', createdAt: new Date(Date.now() - i * 60_000),
  })));

  const query = () => Listing.find({ status: 'available', category: 'books' }).sort({ createdAt: -1 }).limit(25);
  const rows = {};
  for (const [name, hint] of [['without index', { $natural: 1 }], ['with index', { status: 1, category: 1, createdAt: -1 }]]) {
    const { queryPlanner, executionStats } = await query().hint(hint).explain('executionStats');
    rows[name] = {
      stages: stages(queryPlanner.winningPlan).join(' < '), documentsRead: executionStats.totalDocsExamined,
      returned: executionStats.nReturned, ms: executionStats.executionTimeMillis,
    };
  }
  const { queryPlanner } = await query().explain();
  rows["Mongo's own choice"] = { stages: stages(queryPlanner.winningPlan).join(' < ') };
  console.table(rows);
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
