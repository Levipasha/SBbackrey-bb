const mongoose = require('mongoose');
const Inventory = require('./models/Inventory');

// Adjust URI if your DB name/host differs
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/inventory_db';

async function dedupeInventory() {
  await mongoose.connect(MONGODB_URI, { useNewUrlParser: true, useUnifiedTopology: true });
  console.log('🔗 Connected to MongoDB');

  try {
    // Find names with duplicates
    const dupAgg = await Inventory.aggregate([
      { $group: { _id: '$name', count: { $sum: 1 }, ids: { $push: '$_id' } } },
      { $match: { count: { $gt: 1 } } }
    ]);

    if (dupAgg.length === 0) {
      console.log('✅ No duplicate inventory names found.');
      return;
    }

    console.log(`⚠️ Found ${dupAgg.length} names with duplicates`);

    let removedCount = 0;
    for (const group of dupAgg) {
      const name = group._id;
      const docs = await Inventory.find({ name }).sort({ updatedAt: -1, createdAt: -1 }).lean();
      const keeper = docs[0];
      const toRemoveIds = docs.slice(1).map(d => d._id);

      if (toRemoveIds.length === 0) continue;

      // Remove older duplicates; keep the most recently updated one
      const res = await Inventory.deleteMany({ _id: { $in: toRemoveIds } });
      removedCount += res.deletedCount || 0;
      console.log(`🧹 ${name}: kept ${keeper._id}, removed ${toRemoveIds.length}`);
    }

    console.log(`🎉 Deduplication complete. Removed ${removedCount} duplicates.`);
  } catch (err) {
    console.error('❌ Deduplication failed:', err.message);
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Disconnected from MongoDB');
  }
}

if (require.main === module) {
  dedupeInventory();
}

module.exports = dedupeInventory;


