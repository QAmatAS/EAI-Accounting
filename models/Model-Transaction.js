const mongoose = require('mongoose');

const TransactionSchema = new mongoose.Schema({
    kodeTransaksi: { type: String, required: true, unique: true },
    daftarItem: Array,
    tanggalProses: { type: Date, default: Date.now },
    status: { type: String, default: 'Success' }
});

module.exports = mongoose.model('TransactionHistory', TransactionSchema);