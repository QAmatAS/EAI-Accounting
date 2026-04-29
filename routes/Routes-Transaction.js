const express = require('express');
const router = express.Router();
const ExcelJS = require('exceljs');
const axios = require('axios');
const TransactionHistory = require('../models/Model-Transaction');

router.get('/export-today-xlsx', async (req, res) => {
    try {
        // Ambil JWT dari header request yang memanggil API ini
        const authHeader = req.headers['authorization'];
        if (!authHeader) return res.status(401).json({ message: "Unauthorized: Token diperlukan" });

        // 1. Ambil Data Menu dari API (Port 3001)
        const responseMenu = await axios.get('http://localhost:3001/admin/menu', {
            headers: { 'Authorization': authHeader }
        });
        const daftarMenu = Array.isArray(responseMenu.data) ? responseMenu.data : (responseMenu.data.data || []);

        // 2. Mapping Menu (Sesuaikan field: id, namaItem, hargaItem)
        const menuLookup = {};
        daftarMenu.forEach(m => {
            const idKey = String(m.id).trim(); 
            menuLookup[idKey] = m;
        });

        // 3. Ambil Transaksi Hari Ini
        const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);

        const transactions = await TransactionHistory.find({
            tanggalProses: { $gte: startOfDay, $lte: endOfDay }
        }).lean();

        if (!transactions.length) return res.status(404).json({ message: "Tidak ada transaksi hari ini." });

        // 4. Buat File Excel
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Laporan Penjualan');

        worksheet.columns = [
            { header: 'Kode Transaksi', key: 'kode', width: 25 },
            { header: 'Tanggal', key: 'tanggal', width: 15 },
            { header: 'ID Item', key: 'idItem', width: 10 },
            { header: 'Nama Item', key: 'nama', width: 35 },
            { header: 'Qty', key: 'qty', width: 8 },
            { header: 'Harga Satuan', key: 'harga', width: 15 },
            { header: 'Total Penjualan', key: 'total', width: 18 }
        ];

        // Header Styling
        worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
        worksheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1B5E20' } };

        transactions.forEach(trx => {
            trx.daftarItem.forEach(item => {
                const idSearch = String(item.idItem).trim();
                const matched = menuLookup[idSearch];

                worksheet.addRow({
                    kode: trx.kodeTransaksi,
                    tanggal: trx.tanggalProses.toLocaleDateString('id-ID'),
                    idItem: idSearch,
                    nama: matched ? matched.namaItem : 'Item Tidak Ditemukan',
                    qty: item.jumlah,
                    harga: matched ? Number(matched.hargaItem) : 0,
                    total: item.jumlah * (matched ? Number(matched.hargaItem) : 0)
                });
            });
        });

        worksheet.getColumn('harga').numFmt = '#,##0';
        worksheet.getColumn('total').numFmt = '#,##0';

        // 5. Penamaan File dengan Waktu (Timestamp)
        const sekarang = new Date();
        const tgl = sekarang.toISOString().split('T')[0];
        const waktu = `${sekarang.getHours()}-${sekarang.getMinutes()}-${sekarang.getSeconds()}`;
        const namaFile = `Laporan_${tgl}_${waktu}.xlsx`;

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=${namaFile}`);

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error("Export Error:", error.message);
        res.status(500).json({ message: "Gagal export", error: error.message });
    }
});

module.exports = router;