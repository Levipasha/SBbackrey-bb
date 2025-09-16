const express = require('express');
const router = express.Router();
const Inventory = require('../models/Inventory');

// POST /inventory - Add a new inventory item
router.post('/', async (req, res) => {
  try {
    const { 
      id, name, openingStock, received, consumed, 
      received2, consumed2, unit, primaryUnit, customPrimaryUnit,
      secondaryUnit, quantityPerSecondaryUnit, minimumQuantity,
      receivedPrimary, receivedSecondary, consumedPrimary, consumedSecondary,
      received2Primary, received2Secondary, consumed2Primary, consumed2Secondary,
      openingStockPrimary, openingStockSecondary, balancePrimary, balanceSecondary,
      finalStockPrimary, finalStockSecondary
    } = req.body;
    
    // Reject duplicates by name (case-insensitive match optional depending on data hygiene)
    const existingByName = await Inventory.findOne({ name: name });
    if (existingByName) {
      return res.status(409).json({
        success: false,
        message: `Inventory item with name "${name}" already exists`,
        conflictField: 'name'
      });
    }

    // Handle both old and new schema formats
    let processedData = {
      id,
      name,
      openingStock: openingStock || 0,
      received: received || 0,
      consumed: consumed || 0,
      received2: received2 || 0,
      consumed2: consumed2 || 0,
      unit: unit || 'kg',
      primaryUnit: primaryUnit || 'kg',
      customPrimaryUnit: customPrimaryUnit || '',
      secondaryUnit: secondaryUnit || '',
      quantityPerSecondaryUnit: quantityPerSecondaryUnit || 0,
      minimumQuantity: minimumQuantity || 0
    };

    // If this is a new schema item with split units, use those values
    if (openingStockPrimary !== undefined || openingStockSecondary !== undefined) {
      console.log(`🔍 DEBUG: Using split unit schema`);
      processedData.openingStockPrimary = openingStockPrimary || 0;
      processedData.openingStockSecondary = openingStockSecondary || 0;
      processedData.receivedPrimary = receivedPrimary || 0;
      processedData.receivedSecondary = receivedSecondary || 0;
      processedData.consumedPrimary = consumedPrimary || 0;
      processedData.consumedSecondary = consumedSecondary || 0;
      processedData.received2Primary = received2Primary || 0;
      processedData.received2Secondary = received2Secondary || 0;
      processedData.consumed2Primary = consumed2Primary || 0;
      processedData.consumed2Secondary = consumed2Secondary || 0;
      
      // Calculate totals from split units only if quantityPerSecondaryUnit is valid
      const quantityPerSecondary = parseFloat(quantityPerSecondaryUnit) || 0;
      if (quantityPerSecondary > 0) {
        console.log(`🔍 DEBUG: Calculating totals from split units with quantityPerSecondary: ${quantityPerSecondary}`);
        processedData.openingStock = (openingStockPrimary || 0) + ((openingStockSecondary || 0) * quantityPerSecondary);
        processedData.received = (receivedPrimary || 0) + ((receivedSecondary || 0) * quantityPerSecondary);
        processedData.consumed = (consumedPrimary || 0) + ((consumedSecondary || 0) * quantityPerSecondary);
        processedData.received2 = (received2Primary || 0) + ((received2Secondary || 0) * quantityPerSecondary);
        processedData.consumed2 = (consumed2Primary || 0) + ((consumed2Secondary || 0) * quantityPerSecondary);
      } else {
        console.log(`🔍 DEBUG: quantityPerSecondaryUnit is 0, using direct values`);
        // When quantityPerSecondaryUnit is 0, use the primary values directly
        processedData.openingStock = openingStockPrimary || 0;
        processedData.received = receivedPrimary || 0;
        processedData.consumed = consumedPrimary || 0;
        processedData.received2 = received2Primary || 0;
        processedData.consumed2 = consumed2Primary || 0;
      }
    } else {
      console.log(`🔍 DEBUG: Using legacy schema`);
      // Legacy schema - initialize split fields based on main values
      processedData.openingStockPrimary = openingStock || 0;
      processedData.openingStockSecondary = 0;
      processedData.receivedPrimary = received || 0;
      processedData.receivedSecondary = 0;
      processedData.consumedPrimary = consumed || 0;
      processedData.consumedSecondary = 0;
      processedData.received2Primary = received2 || 0;
      processedData.received2Secondary = 0;
      processedData.consumed2Primary = consumed2 || 0;
      processedData.consumed2Secondary = 0;
    }

    // Calculate derived fields
    processedData.total = processedData.openingStock + processedData.received;
    processedData.balance = processedData.total - processedData.consumed;
    processedData.total2 = processedData.balance + processedData.received2;
    processedData.finalStock = processedData.total2 - processedData.consumed2;
    processedData.currentStock = processedData.finalStock;

    // Calculate split balance and final stock fields
    processedData.balancePrimary = Math.max(0, processedData.openingStockPrimary + processedData.receivedPrimary - processedData.consumedPrimary);
    processedData.balanceSecondary = Math.max(0, processedData.openingStockSecondary + processedData.receivedSecondary - processedData.consumedSecondary);
    processedData.finalStockPrimary = Math.max(0, processedData.balancePrimary + processedData.received2Primary - processedData.consumed2Primary);
    processedData.finalStockSecondary = Math.max(0, processedData.balanceSecondary + processedData.received2Secondary - processedData.consumed2Secondary);

    const newItem = new Inventory(processedData);
    const savedItem = await newItem.save();
    
    res.status(201).json({
      success: true,
      message: 'Inventory item added successfully',
      data: savedItem
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: 'Failed to add inventory item',
      error: error.message
    });
  }
});

// POST /inventory/bulk - Add multiple inventory items
router.post('/bulk', async (req, res) => {
  try {
    const { items } = req.body;
    
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request format. Expected an array of items.'
      });
    }
    
    // Validate duplicates within payload by name
    const names = items.map(i => i.name);
    const nameCounts = names.reduce((acc, n) => { acc[n] = (acc[n] || 0) + 1; return acc; }, {});
    const dupNamesInPayload = Object.keys(nameCounts).filter(n => nameCounts[n] > 1);
    if (dupNamesInPayload.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Duplicate item names found in request payload',
        duplicates: dupNamesInPayload
      });
    }

    // Check against existing DB names
    const existing = await Inventory.find({ name: { $in: names } }, 'name').lean();
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Some item names already exist',
        duplicates: existing.map(e => e.name)
      });
    }

    const processedItems = items.map(item => {
      const total = item.openingStock + (parseFloat(item.received) || 0);
      const balance = total - (parseFloat(item.consumed) || 0);
      const total2 = balance + (parseFloat(item.received2) || 0);
      const finalStock = total2 - (parseFloat(item.consumed2) || 0);
      
      return {
        ...item,
        received: item.received || 0,
        consumed: item.consumed || 0,
        received2: item.received2 || 0,
        consumed2: item.consumed2 || 0,
        total,
        balance,
        total2,
        finalStock,
        currentStock: finalStock,
        unit: item.unit || 'kg', // Legacy field
        primaryUnit: item.primaryUnit || 'kg',
        customPrimaryUnit: item.customPrimaryUnit || '',
        secondaryUnit: item.secondaryUnit || '',
        quantityPerSecondaryUnit: item.quantityPerSecondaryUnit || 0,
        minimumQuantity: item.minimumQuantity || 0
      };
    });
    
    // Use insertMany for bulk insertion
    const savedItems = await Inventory.insertMany(processedItems);
    
    res.status(201).json({
      success: true,
      message: 'Inventory items added successfully',
      count: savedItems.length,
      data: savedItems
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: 'Failed to add inventory items',
      error: error.message
    });
  }
});

// GET /inventory - Get all inventory items (sorted by updatedAt, descending)
router.get('/', async (req, res) => {
  try {
    // Send strong no-cache headers to avoid stale responses after refresh
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.set('Surrogate-Control', 'no-store');

    const items = await Inventory.find().sort({ updatedAt: -1 }); // -1 for descending order
    
    res.status(200).json({
      success: true,
      count: items.length,
      data: items
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve inventory items',
      error: error.message
    });
  }
});

// Removed automatic prepare-next-day endpoint per request

// PUT /inventory/:id - Update an item by numeric ID (not MongoDB _id)
router.put('/:id', async (req, res) => {
  try {
    const numericId = parseInt(req.params.id);
    
    console.log(`🔍 DEBUG: PUT /inventory/${numericId} - Update request received`);
    console.log(`🔍 DEBUG: Request body:`, req.body);
    console.log(`🔍 DEBUG: Consumption values received:`, {
      consumed: req.body.consumed,
      consumedPrimary: req.body.consumedPrimary,
      consumedSecondary: req.body.consumedSecondary,
      consumed2: req.body.consumed2,
      consumed2Primary: req.body.consumed2Primary,
      consumed2Secondary: req.body.consumed2Secondary
    });
    
    if (isNaN(numericId)) {
      console.log(`❌ DEBUG: Invalid ID format: ${req.params.id}`);
      return res.status(400).json({
        success: false,
        message: 'Invalid ID format'
      });
    }
    
    const { 
      name, openingStock, received, consumed, 
      received2, consumed2, unit, primaryUnit, customPrimaryUnit,
      secondaryUnit, quantityPerSecondaryUnit, minimumQuantity,
      receivedPrimary, receivedSecondary, consumedPrimary, consumedSecondary,
      received2Primary, received2Secondary, consumed2Primary, consumed2Secondary,
      openingStockPrimary, openingStockSecondary
    } = req.body;
    
    console.log(`🔍 DEBUG: Extracted values:`, {
      name, openingStock, received, consumed, 
      received2, consumed2, unit, primaryUnit, customPrimaryUnit,
      secondaryUnit, quantityPerSecondaryUnit, minimumQuantity,
      receivedPrimary, receivedSecondary, consumedPrimary, consumedSecondary,
      received2Primary, received2Secondary, consumed2Primary, consumed2Secondary,
      openingStockPrimary, openingStockSecondary
    });
    
    // Handle both old and new schema formats
    let processedData = {
      name,
      openingStock: openingStock || 0,
      received: received || 0,
      consumed: consumed || 0,
      received2: received2 || 0,
      consumed2: consumed2 || 0,
      unit: unit || 'kg',
      primaryUnit: primaryUnit || 'kg',
      customPrimaryUnit: customPrimaryUnit || '',
      secondaryUnit: secondaryUnit || '',
      quantityPerSecondaryUnit: quantityPerSecondaryUnit || 0,
      minimumQuantity: minimumQuantity || 0
    };

    // If this is a new schema item with split units, use those values
    if (openingStockPrimary !== undefined || openingStockSecondary !== undefined) {
      console.log(`🔍 DEBUG: Using split unit schema`);
      processedData.openingStockPrimary = openingStockPrimary || 0;
      processedData.openingStockSecondary = openingStockSecondary || 0;
      processedData.receivedPrimary = receivedPrimary || 0;
      processedData.receivedSecondary = receivedSecondary || 0;
      processedData.consumedPrimary = consumedPrimary || 0;
      processedData.consumedSecondary = consumedSecondary || 0;
      processedData.received2Primary = received2Primary || 0;
      processedData.received2Secondary = received2Secondary || 0;
      processedData.consumed2Primary = consumed2Primary || 0;
      processedData.consumed2Secondary = consumed2Secondary || 0;
      
      // Calculate totals from split units only if quantityPerSecondaryUnit is valid
      const quantityPerSecondary = parseFloat(quantityPerSecondaryUnit) || 0;
      if (quantityPerSecondary > 0) {
        console.log(`🔍 DEBUG: Calculating totals from split units with quantityPerSecondary: ${quantityPerSecondary}`);
        processedData.openingStock = (openingStockPrimary || 0) + ((openingStockSecondary || 0) * quantityPerSecondary);
        processedData.received = (receivedPrimary || 0) + ((receivedSecondary || 0) * quantityPerSecondary);
        processedData.consumed = (consumedPrimary || 0) + ((consumedSecondary || 0) * quantityPerSecondary);
        processedData.received2 = (received2Primary || 0) + ((received2Secondary || 0) * quantityPerSecondary);
        processedData.consumed2 = (consumed2Primary || 0) + ((consumed2Secondary || 0) * quantityPerSecondary);
      } else {
        console.log(`🔍 DEBUG: quantityPerSecondaryUnit is 0, using direct values`);
        // When quantityPerSecondaryUnit is 0, use the primary values directly
        processedData.openingStock = openingStockPrimary || 0;
        processedData.received = receivedPrimary || 0;
        processedData.consumed = consumedPrimary || 0;
        processedData.received2 = received2Primary || 0;
        processedData.consumed2 = consumed2Primary || 0;
      }
    } else {
      console.log(`🔍 DEBUG: Using legacy schema`);
      // Legacy schema - initialize split fields based on main values
      processedData.openingStockPrimary = openingStock || 0;
      processedData.openingStockSecondary = 0;
      processedData.receivedPrimary = received || 0;
      processedData.receivedSecondary = 0;
      processedData.consumedPrimary = consumed || 0;
      processedData.consumedSecondary = 0;
      processedData.received2Primary = received2 || 0;
      processedData.received2Secondary = 0;
      processedData.consumed2Primary = consumed2 || 0;
      processedData.consumed2Secondary = 0;
    }

    // Calculate derived fields
    processedData.total = processedData.openingStock + processedData.received;
    processedData.balance = processedData.total - processedData.consumed;
    processedData.total2 = processedData.balance + processedData.received2;
    processedData.finalStock = processedData.total2 - processedData.consumed2;
    processedData.currentStock = processedData.finalStock;

    // Calculate split balance and final stock fields
    processedData.balancePrimary = Math.max(0, processedData.openingStockPrimary + processedData.receivedPrimary - processedData.consumedPrimary);
    processedData.balanceSecondary = Math.max(0, processedData.openingStockSecondary + processedData.receivedSecondary - processedData.consumedSecondary);
    processedData.finalStockPrimary = Math.max(0, processedData.balancePrimary + processedData.received2Primary - processedData.consumed2Primary);
    processedData.finalStockSecondary = Math.max(0, processedData.balanceSecondary + processedData.received2Secondary - processedData.consumed2Secondary);
    
    console.log(`🔍 DEBUG: Processed data before database update:`, processedData);
    console.log(`🔍 DEBUG: Final consumption values being sent to database:`, {
      consumed: processedData.consumed,
      consumedPrimary: processedData.consumedPrimary,
      consumedSecondary: processedData.consumedSecondary,
      consumed2: processedData.consumed2,
      consumed2Primary: processedData.consumed2Primary,
      consumed2Secondary: processedData.consumed2Secondary
    });
    console.log(`🔍 DEBUG: Searching for item with id: ${numericId}`);
    
    const updatedItem = await Inventory.findOneAndUpdate(
      { id: numericId },
      processedData,
      { new: true, runValidators: true }
    );
    
    if (!updatedItem) {
      console.log(`❌ DEBUG: Item not found with id: ${numericId}`);
      return res.status(404).json({
        success: false,
        message: 'Inventory item not found'
      });
    }
    
    console.log(`✅ DEBUG: Successfully updated item:`, {
      id: updatedItem.id,
      name: updatedItem.name,
      consumed: updatedItem.consumed,
      balance: updatedItem.balance,
      total: updatedItem.total,
      finalStock: updatedItem.finalStock
    });
    
    // Removed automatic creation/update of next-day records per request

    console.log(`✅ DEBUG: Update completed successfully for item ${numericId}`);
    res.status(200).json({
      success: true,
      message: 'Inventory item updated successfully and prepared for next day',
      data: updatedItem
    });
  } catch (error) {
    console.error(`❌ DEBUG: Error updating inventory item:`, error);
    res.status(400).json({
      success: false,
      message: 'Failed to update inventory item',
      error: error.message
    });
  }
});

// GET /inventory/debug - Debug endpoint to check inventory items
router.get('/debug', async (req, res) => {
  try {
    console.log('🔍 GET /inventory/debug endpoint hit');
    
    const items = await Inventory.find().lean();
    console.log(`🔍 Found ${items.length} inventory items`);
    
    if (items.length > 0) {
      const sampleItem = items[0];
      console.log('🔍 Sample item structure:', {
        _id: sampleItem._id,
        _idType: typeof sampleItem._id,
        _idValid: require('mongoose').Types.ObjectId.isValid(sampleItem._id),
        name: sampleItem.name,
        openingStock: sampleItem.openingStock,
        received: sampleItem.received,
        consumed: sampleItem.consumed,
        received2: sampleItem.received2,
        consumed2: sampleItem.consumed2
      });
    }
    
    res.json({
      success: true,
      count: items.length,
      sampleItem: items.length > 0 ? {
        _id: items[0]._id,
        _idType: typeof items[0]._id,
        _idValid: require('mongoose').Types.ObjectId.isValid(items[0]._id),
        name: items[0].name,
        openingStock: items[0].openingStock,
        received: items[0].received,
        consumed: items[0].consumed,
        received2: items[0].received2,
        consumed2: items[0].consumed2
      } : null
    });
  } catch (error) {
    console.error('❌ Error in debug endpoint:', error);
    res.status(500).json({
      success: false,
      message: 'Debug endpoint error',
      error: error.message
    });
  }
});

// POST /inventory/create-record - Create inventory record for a specific date
router.post('/create-record', async (req, res) => {
  try {
    const { itemName, date, openingStock, received, consumed, unit } = req.body;
    
    if (!itemName || !date) {
      return res.status(400).json({
        success: false,
        message: 'Item name and date are required'
      });
    }
    
    const InventoryRecord = require('../models/InventoryRecord');
    
    // Parse YYYY-MM-DD in LOCAL time to avoid UTC shift to previous day
    // Example: '2025-09-10' -> new Date(2025, 8, 10, 0, 0, 0, 0)
    let targetDate;
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [y, m, d] = date.split('-').map(Number);
      targetDate = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
    } else if (date) {
      // Fallback for other formats
      targetDate = new Date(date);
      targetDate.setHours(0, 0, 0, 0);
    } else {
      // If no date provided, use today local
      const now = new Date();
      targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    }
    const nextDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate() + 1, 0, 0, 0, 0);
    
    const existingRecord = await InventoryRecord.findOne({
      itemName,
      date: {
        $gte: targetDate,
        $lt: nextDay
      }
    });
    
    if (existingRecord) {
      // Update existing record
      const updatedRecord = await InventoryRecord.findByIdAndUpdate(
        existingRecord._id,
        {
          openingStock: openingStock || existingRecord.openingStock,
          received: received || 0,
          consumed: consumed || 0,
          total: (openingStock || existingRecord.openingStock) + (received || 0),
          unit: unit || existingRecord.unit
        },
        { new: true }
      );
      
      res.status(200).json({
        success: true,
        message: 'Inventory record updated successfully',
        data: updatedRecord
      });
    } else {
      // Create new record
      const newRecord = new InventoryRecord({
        date: targetDate,
        itemName,
        openingStock: openingStock || 0,
        received: received || 0,
        consumed: consumed || 0,
        total: (openingStock || 0) + (received || 0),
        unit: unit || 'kg'
      });
      
      const savedRecord = await newRecord.save();
      
      res.status(201).json({
        success: true,
        message: 'Inventory record created successfully',
        data: savedRecord
      });
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to create inventory record',
      error: error.message
    });
  }
});

// DELETE /inventory/:id - Delete an item by numeric ID (not MongoDB _id)
router.delete('/:id', async (req, res) => {
  try {
    const numericId = parseInt(req.params.id);
    
    if (isNaN(numericId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid ID format'
      });
    }
    
    const deletedItem = await Inventory.findOneAndDelete({ id: numericId });
    
    if (!deletedItem) {
      return res.status(404).json({
        success: false,
        message: 'Inventory item not found'
      });
    }
    
    res.status(200).json({
      success: true,
      message: 'Inventory item deleted successfully',
      data: deletedItem
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to delete inventory item',
      error: error.message
    });
  }
});



module.exports = router;
