// Bun loads .env automatically
const axios = require('axios');

async function testWuzapi() {
    console.log('⏳ Mencoba menghubungi Wuzapi...');
    console.log(`🔗 Target URL: ${process.env.WUZAPI_URL}`);
    
    try {
        // Kita mencoba mengirim request HTTP GET sederhana ke Wuzapi
        const response = await axios.get(process.env.WUZAPI_URL, {
            headers: {
                'token': process.env.WUZAPI_TOKEN
            }
        });
        
        console.log('✅ KONEKSI BERHASIL! Node.js sukses mengobrol dengan Golang.');
        console.log(`Status Respon: ${response.status}`);
        
    } catch (error) {
        // Jika server merespon dengan error HTTP (seperti 404 Not Found), 
        // koneksi sebenarnya BERHASIL karena server Golang-nya membalas.
        if (error.response) {
            console.log('✅ KONEKSI BERHASIL! Node.js sukses mengobrol dengan Golang.');
            console.log(`(Catatan: Wuzapi membalas dengan status ${error.response.status}, ini normal untuk endpoint root)`);
        } else {
            // Jika tidak ada respon sama sekali, berarti server mati atau port salah
            console.log('❌ KONEKSI GAGAL! Wuzapi tidak membalas ketukan pintu.');
            console.error('Pesan Error:', error.message);
        }
    }
}

testWuzapi();
