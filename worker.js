const amqp = require('amqplib');
const mongoose = require('mongoose');
require('dotenv').config();

// --- 1. REGISTRASI MODEL (WAJIB) ---
// Mengimpor semua model agar Mongoose mengenali skemanya saat proses save/find
const Inventory = require('./models/Model-Inventory');
const TransactionHistory = require('./models/Model-Transaction');
const Menu = require('./models/Model-Menu'); 

// --- 2. KONFIGURASI RABBITMQ (Update sesuai Java Config) ---
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://localhost';
const EXCHANGE_NAME = 'exchange_utama'; 
const EXCHANGE_TYPE = 'topic'; // Tetap 'topic' sesuai pengecekan server sebelumnya
const QUEUE_NAME = 'inventory_logs'; // Sesuai QUEUE_LOG
const ROUTING_KEY = 'routing_log';   // Sesuai ROUTING_KEY_LOG

async function startSubscriber() {
    try {
        // Koneksi MongoDB
        await mongoose.connect(process.env.MONGODB_URI);
        console.log('[Worker Log]: Worker connected to MongoDB...');

        const connection = await amqp.connect(RABBITMQ_URL);
        const channel = await connection.createChannel();

        // Assert Exchange & Queue
        await channel.assertExchange(EXCHANGE_NAME, EXCHANGE_TYPE, { durable: true });
        const q = await channel.assertQueue(QUEUE_NAME, { durable: true });
        
        // Binding ke Routing Key 'routing_log'
        await channel.bindQueue(q.queue, EXCHANGE_NAME, ROUTING_KEY);

        channel.prefetch(1);
        console.log(`[Worker Log]: Menunggu pesan di Queue: ${QUEUE_NAME} (Key: ${ROUTING_KEY})`);

        channel.consume(q.queue, async (msg) => {
            if (msg !== null) {
                const transaksi = JSON.parse(msg.content.toString());
                const { kodeTransaksi, daftarItem } = transaksi;

                console.log(`[x] Memproses Transaksi Log: ${kodeTransaksi}`);

                try {
                    // Proses Update Inventory (Logika FIFO)
                    for (const item of daftarItem) {
                        const inventory = await Inventory.findOne({ idItem: item.idItem });
                        
                        if (!inventory) {
                            console.error(` [!] Item ${item.idItem} tidak ditemukan.`);
                            continue;
                        }

                        let jumlahDibutuhkan = item.jumlah;
                        let totalHPPUntukItemIni = 0;

                        // Filter mutasi "Masuk" yang masih memiliki sisa stok (FIFO)
                        let mutasiMasuk = inventory.mutasi.filter(m => 
                            m.jenisMutasi.toLowerCase().includes('masuk') && (m.jumlahSisa > 0)
                        ).sort((a, b) => a.tanggal - b.tanggal);

                        for (let m of mutasiMasuk) {
                            if (jumlahDibutuhkan <= 0) break;
                            let diambil = Math.min(m.jumlahSisa, jumlahDibutuhkan);
                            totalHPPUntukItemIni += (diambil * m.HPPItem);
                            m.jumlahSisa -= diambil;
                            jumlahDibutuhkan -= diambil;
                        }

                        let stokBaru = Number(inventory.stockTotal) - item.jumlah;
                        inventory.stockTotal = stokBaru.toString();

                        inventory.mutasi.push({
                            tanggal: new Date(),
                            jenisMutasi: `Penjualan via ${ROUTING_KEY} (${kodeTransaksi})`,
                            jumlahItem: item.jumlah,
                            HPPItem: totalHPPUntukItemIni / item.jumlah,
                            stockAfterUpdate: stokBaru
                        });

                        await inventory.save(); 
                    }

                    // Simpan Histori Transaksi (Gunakan findOneAndUpdate agar Idem-poten)
                    await TransactionHistory.findOneAndUpdate(
                        { kodeTransaksi: kodeTransaksi },
                        { 
                            daftarItem: daftarItem,
                            tanggalProses: new Date(),
                            status: 'Processed'
                        },
                        { upsert: true, new: true }
                    );

                    console.log(` [v] Transaksi ${kodeTransaksi} Berhasil Diarsipkan.`);
                    channel.ack(msg);

                } catch (err) {
                    console.error(' [Worker Error]:', err.message);
                    // Jika error, kembalikan ke antrian (requeue: true)
                    channel.nack(msg, false, true); 
                }
            }
        });

    } catch (error) {
        console.error('[Worker Fatal Error]:', error);
    }
}

startSubscriber();