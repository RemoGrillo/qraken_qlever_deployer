import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';

const app = express();

// Load port from environment or use default from meta_npm.json
const PORT = process.env.PORT || process.env.BACKEND_PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Ensure data directory exists
const dataDir = path.join(__dirname, '..', 'data');
const indicesDir = path.join(dataDir, 'indices');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(indicesDir)) {
  fs.mkdirSync(indicesDir, { recursive: true });
}

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// API routes
import controlRoutes from './routes/control';
import queryRoutes from './routes/query';
import historyRoutes from './routes/history';
import uploadRoutes from './routes/upload';
import instancesRoutes from './routes/instances';

// Import instance sync
import { syncInstancesWithDocker } from './services/instance-manager';

// Legacy routes (for backward compatibility)
app.use('/api/endpoint', controlRoutes);
app.use('/api/query', queryRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/upload', uploadRoutes);

// New multi-instance routes
app.use('/api/instances', instancesRoutes);

// Sync instances with Docker on startup
syncInstancesWithDocker().catch(err => {
  console.error('❌ Failed to sync instances with Docker:', err);
});

app.listen(PORT, () => {
  console.log(`✅ QRAKEN QLever Deployer Backend running on http://localhost:${PORT}`);
  console.log(`📁 Data directory: ${dataDir}`);
  console.log(`🚀 Multi-instance support enabled`);
  if (process.env.FRONTEND_PORT) {
    console.log(`🌐 Frontend expected at: http://localhost:${process.env.FRONTEND_PORT}`);
  }
});
