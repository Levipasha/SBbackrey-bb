const Inventory = require('../models/Inventory');
const InventoryRecord = require('../models/InventoryRecord');

/**
 * Server-side auto-save service
 * Performs the same save and rollover logic as the frontend
 */
class AutoSaveService {
  constructor() {
    this.isRunning = false;
  }

  /**
   * Perform auto-save and rollover (same logic as frontend)
   */
  async performAutoSave() {
    if (this.isRunning) {
      console.log('⚠️ Auto-save already running, skipping...');
      return;
    }

    this.isRunning = true;
    console.log('🔄 Server auto-save started at', new Date().toLocaleTimeString());

    try {
      // Get all inventory items
      const inventory = await Inventory.find().lean();
      console.log(`📊 Found ${inventory.length} inventory items to process`);

      if (inventory.length === 0) {
        console.log('⚠️ No inventory items found, skipping auto-save');
        return;
      }

      // Get today's date in local time
      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const dateString = `${yyyy}-${mm}-${dd}`;

      // Create records for today
      const records = inventory.map(item => ({
        date: dateString,
        itemName: item.name,
        openingStock: parseFloat(item.openingStock) || 0,
        received: parseFloat(item.received) || 0,
        consumed: parseFloat(item.consumed) || 0,
        total: parseFloat(item.total) || ((parseFloat(item.openingStock) || 0) + (parseFloat(item.received) || 0)),
        received2: parseFloat(item.received2) || 0,
        consumed2: parseFloat(item.consumed2) || 0,
        total2: parseFloat(item.total2) || 0,
        unit: item.unit || item.customPrimaryUnit || item.primaryUnit || 'kg',
        // Include unit system fields
        primaryUnit: item.primaryUnit || 'kg',
        customPrimaryUnit: item.customPrimaryUnit || '',
        secondaryUnit: item.secondaryUnit || '',
        quantityPerSecondaryUnit: item.quantityPerSecondaryUnit || 0,
        // Initialize split fields
        openingStockPrimary: item.openingStockPrimary || 0,
        openingStockSecondary: item.openingStockSecondary || 0,
        receivedPrimary: item.receivedPrimary || 0,
        receivedSecondary: item.receivedSecondary || 0,
        consumedPrimary: item.consumedPrimary || 0,
        consumedSecondary: item.consumedSecondary || 0,
        received2Primary: item.received2Primary || 0,
        received2Secondary: item.received2Secondary || 0,
        consumed2Primary: item.consumed2Primary || 0,
        consumed2Secondary: item.consumed2Secondary || 0,
        balancePrimary: item.balancePrimary || 0,
        balanceSecondary: item.balanceSecondary || 0,
        finalStockPrimary: item.finalStockPrimary || 0,
        finalStockSecondary: item.finalStockSecondary || 0
      }));

      // Save all records
      console.log('💾 Saving inventory records for today...');
      for (const record of records) {
        try {
          await InventoryRecord.create(record);
        } catch (error) {
          console.error(`❌ Failed to save record for ${record.itemName}:`, error.message);
        }
      }

      // Perform rollover: calculate new opening stock for tomorrow
      console.log('🔄 Performing rollover...');
      const rolledInventory = inventory.map(item => {
        const opening = parseFloat(item.openingStock) || 0;
        const received = parseFloat(item.received) || 0;
        const consumed = parseFloat(item.consumed) || 0;
        const received2 = parseFloat(item.received2) || 0;
        const consumed2 = parseFloat(item.consumed2) || 0;
        const total = opening + received;
        const balance = total - consumed;
        const totalSecond = balance + received2;
        const finalStock = totalSecond - consumed2;
        
        // Use final balance as next opening stock
        const nextOpening = finalStock;
        
        return {
          ...item,
          openingStock: nextOpening,
          // Reset daily deltas for new day
          received: 0,
          consumed: 0,
          received2: 0,
          consumed2: 0,
          // Recalculate derived fields
          total: nextOpening,
          balance: nextOpening,
          total2: nextOpening,
          finalStock: nextOpening,
          currentStock: nextOpening,
          // Reset split fields
          openingStockPrimary: nextOpening,
          openingStockSecondary: 0,
          receivedPrimary: 0,
          receivedSecondary: 0,
          consumedPrimary: 0,
          consumedSecondary: 0,
          received2Primary: 0,
          received2Secondary: 0,
          consumed2Primary: 0,
          consumed2Secondary: 0,
          balancePrimary: nextOpening,
          balanceSecondary: 0,
          finalStockPrimary: nextOpening,
          finalStockSecondary: 0
        };
      });

      // Update all inventory items in database
      console.log('💾 Updating inventory with rolled values...');
      for (const item of rolledInventory) {
        try {
          await Inventory.findByIdAndUpdate(item._id, {
            openingStock: item.openingStock,
            received: 0,
            consumed: 0,
            received2: 0,
            consumed2: 0,
            total: item.total,
            balance: item.balance,
            total2: item.total2,
            finalStock: item.finalStock,
            currentStock: item.currentStock,
            // Update split fields
            openingStockPrimary: item.openingStockPrimary,
            openingStockSecondary: item.openingStockSecondary,
            receivedPrimary: item.receivedPrimary,
            receivedSecondary: item.receivedSecondary,
            consumedPrimary: item.consumedPrimary,
            consumedSecondary: item.consumedSecondary,
            received2Primary: item.received2Primary,
            received2Secondary: item.received2Secondary,
            consumed2Primary: item.consumed2Primary,
            consumed2Secondary: item.consumed2Secondary,
            balancePrimary: item.balancePrimary,
            balanceSecondary: item.balanceSecondary,
            finalStockPrimary: item.finalStockPrimary,
            finalStockSecondary: item.finalStockSecondary
          });
        } catch (error) {
          console.error(`❌ Failed to update item ${item.name}:`, error.message);
        }
      }

      console.log('✅ Server auto-save completed successfully');
      console.log(`📊 Processed ${inventory.length} items`);
      console.log(`💾 Saved records for ${dateString}`);
      console.log('🔄 Rollover completed - ready for next day');

    } catch (error) {
      console.error('❌ Server auto-save failed:', error);
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Test auto-save (for manual triggering)
   */
  async testAutoSave() {
    console.log('🧪 Testing server auto-save...');
    await this.performAutoSave();
  }
}

module.exports = new AutoSaveService();
