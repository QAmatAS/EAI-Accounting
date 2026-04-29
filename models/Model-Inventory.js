const mongoose = require('mongoose');

const MutasiSchema = new mongoose.Schema({
    tanggal: { type: Date, default: Date.now },
    jenisMutasi: String,
    jumlahItem: Number,
    jumlahSisa: Number, 
    HPPItem: Number,
    stockAfterUpdate: Number,
}, { _id: false });

// Define the schema for the main 'SOP' collection.
const InventItemSchema = new mongoose.Schema({
  idItem: Number,
  namaBarang: String,
  gambarItem: String,
  hargaItem: Number,
  mutasi: [MutasiSchema],
  stockTotal: Number,
}, { collection: 'Inventory' });



// MIDDLEWARE

InventItemSchema.post('save', async function(doc) {
  await mongoose.model('Menu').findOneAndUpdate(
    { id: doc.idItem },
    {
      jumlahItem: doc.stockTotal,
      status: doc.stockTotal > 0
    }
  )
})

InventItemSchema.post('findOneAndUpdate', async function() {
    // Ambil dokumen yang baru saja diupdate
    const updatedDoc = await this.model.findOne(this.getQuery());
    if (updatedDoc) {
        await mongoose.model('Menu').findOneAndUpdate(
            { id: updatedDoc.idItem },
            { 
                jumlahItem: updatedDoc.stockTotal,
                status: updatedDoc.stockTotal > 0 
            }
        );
    }
});

// Create and export the SOP model based on the main schema.
const Inventory = mongoose.model('Inventory', InventItemSchema);
module.exports = Inventory;