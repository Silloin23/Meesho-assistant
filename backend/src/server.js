import 'dotenv/config';
import { initDatabase } from './db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);
const config = {
  youpiApiUrl: (process.env.YOUPI_API_URL || 'http://localhost:6100').replace(/\/+$/, ''),
  youpiMerchantId: process.env.YOUPI_MERCHANT_ID || '00000000-0000-0000-0000-000000000001',
  youpiMerchantKey: process.env.YOUPI_MERCHANT_KEY || '',
  youpiAdminToken: process.env.YOUPI_ADMIN_TOKEN || '',
  webhookSecret: process.env.YOUPI_WEBHOOK_SECRET || ''
};

const db = initDatabase(process.env.DB_PATH || './data/license.sqlite');
const app = createApp({ db, config });

app.listen(PORT, '127.0.0.1', () => {
  console.log(`License Backend listening on http://127.0.0.1:${PORT}`);
});
