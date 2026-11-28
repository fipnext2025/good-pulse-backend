/**
 * Replace the old users.email_1 index with the partial unique index defined on
 * the User model, so that multiple users can have no email.
 * Run once per database: node src/seed/fixEmailIndex.js
 *
 * Safe to re-run. Only the email_1 index is touched; no documents are changed.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const mongoose = require('mongoose');

const INDEX_NAME = 'email_1';

async function fixEmailIndex() {
  try {
    // autoIndex off: this script alone decides when the index is built
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
    console.log(`Connected to MongoDB: ${mongoose.connection.host}/${mongoose.connection.name}`);

    const User = require('../models/User');
    const [keys, options] = User.schema
      .indexes()
      .find(([fields]) => Object.keys(fields).join() === 'email');

    const indexes = await User.collection.indexes();
    const current = indexes.find((index) => index.name === INDEX_NAME);

    if (current && current.unique && current.partialFilterExpression) {
      console.log(`${INDEX_NAME} is already up to date.`);
    } else {
      // Check before dropping, so a failed build cannot leave email without a unique index
      const duplicates = await User.collection
        .aggregate([
          { $match: options.partialFilterExpression },
          { $group: { _id: '$email', count: { $sum: 1 } } },
          { $match: { count: { $gt: 1 } } },
        ])
        .toArray();

      if (duplicates.length) {
        throw new Error(
          `${duplicates.length} email(s) are used by more than one user. Resolve them first; the index was not changed.`
        );
      }

      if (current) {
        await User.collection.dropIndex(INDEX_NAME);
        console.log(`Dropped old ${INDEX_NAME} index.`);
      }

      await User.collection.createIndex(keys, { ...options, name: INDEX_NAME });
      console.log(`Created partial unique ${INDEX_NAME} index.`);
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Index fix failed:', error.message);
    process.exit(1);
  }
}

fixEmailIndex();
