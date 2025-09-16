const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const cron = require('node-cron');
const autoSaveService = require('./services/autoSaveService');

// Load environment variables
dotenv.config();
// For testing the day window, you can set INVENTORY_DAY_START_HHMM=07:15 in env

// Initialize Express app
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Connect to MongoDB with detailed logging
console.log('Attempting to connect to MongoDB...');
console.log('MongoDB URI:', process.env.MONGODB_URI ? 'Found' : 'Missing');

mongoose.connect(process.env.MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
  serverSelectionTimeoutMS: 5000, // 5 seconds timeout
  socketTimeoutMS: 45000, // 45 seconds socket timeout
  connectTimeoutMS: 10000, // 10 seconds connection timeout
  maxPoolSize: 10
})
.then(async () => {
  console.log('✅ MongoDB connected successfully');
  console.log('MongoDB host:', mongoose.connection.host);
  console.log('MongoDB database:', mongoose.connection.name);
  try {
    const User = require('./models/User');
    const count = await User.countDocuments();
    if (count === 0) {
      const bcrypt = require('bcryptjs');
      const passwordHash = await bcrypt.hash('BABER8790', 10);
      await User.create({ name: 'BABER SUNNY BAKERY', passwordHash, passkey: '2002' });
      console.log('👤 Seeded default user BABER SUNNY BAKERY');
    }
  } catch (seedErr) {
    console.warn('⚠️  Could not seed default user:', seedErr.message);
  }
})
.catch(err => {
  console.error('❌ MongoDB connection error:', err.message);
  console.error('Error stack:', err.stack);
  console.error('MongoDB connection state:', mongoose.connection.readyState);
  process.exit(1);
});

// Handle MongoDB connection events
mongoose.connection.on('connected', () => {
  console.log('🔗 Mongoose connected to DB');
});

mongoose.connection.on('error', (err) => {
  console.error('❌ Mongoose connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.log('⚠️  Mongoose disconnected');
});

// Log unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️  Unhandled Rejection at:', promise, 'reason:', reason);
});

// Import routes
const inventoryRoutes = require('./routes/inventory');
const recipeRoutes = require('./routes/recipes');
const inventoryRecordRoutes = require('./routes/inventoryRecords');
const authRoutes = require('./routes/auth');
// Removed rollover scheduler and helpers

// Use routes
app.use('/inventory', inventoryRoutes);
app.use('/recipes', recipeRoutes);
app.use('/inventory-records', inventoryRecordRoutes);
app.use('/auth', authRoutes);

// Root route
app.get('/', (req, res) => {
  res.json({ message: 'nuv eri puku vii' });
});

// ✅ Wake endpoint (GitHub Action will hit this at 11:56 to keep server alive)
app.get('/wake', (req, res) => {
  console.log('🔔 Wake-up ping received at', new Date().toLocaleString());
  res.status(200).json({ message: 'Server is awake!' });
});

// ✅ Optional run-save endpoint (manual trigger if needed)
app.get('/run-save', async (req, res) => {
  try {
    await autoSaveService.performAutoSave();
    res.status(200).json({ message: 'Data saved successfully' });
  } catch (error) {
    console.error('❌ Error in /run-save:', error);
    res.status(500).json({ error: 'Failed to save data' });
  }
});

// Auto-save functionality disabled - only manual save is available
// cron.schedule('59 23 * * *', async () => {
//   console.log('⏰ Cron job triggered: Starting server auto-save at 11:59 PM IST');
//   try {
//     await autoSaveService.performAutoSave();
//   } catch (error) {
//     console.error('❌ Cron auto-save failed:', error);
//   }
// }, {
//   timezone: 'Asia/Kolkata' // This ensures 11:59 PM = IST time, not UTC
// });

console.log('⏰ Auto-save functionality disabled - only manual save is available');

// Auto-save test endpoint disabled - only manual save is available
// app.post('/test-auto-save', async (req, res) => {
//   try {
//     console.log('🧪 Manual auto-save test triggered');
//     await autoSaveService.testAutoSave();
//     res.json({ success: true, message: 'Auto-save test completed' });
//   } catch (error) {
//     console.error('❌ Manual auto-save test failed:', error);
//     res.status(500).json({ success: false, message: 'Auto-save test failed', error: error.message });
//   }
// });

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Server accessible at http://localhost:${PORT}`);
  console.log('⏰ Auto-save will run at 11:59 PM IST daily');
});
