/**
 * server.js
 * Smart Battery Recycling Reward System - Express server entrypoint.
 */
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');

const { admin } = require('./firebaseAdmin');
const depositRoutes = require('./routes/deposit');
const historyRoutes = require('./routes/history');
const authRoutes = require('./routes/auth');
const { router: rewardsRoutes } = require('./routes/rewards');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static frontend
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api', depositRoutes);   // exposes /api/deposit and /api/sensor-data, /api/points
app.use('/api/history', historyRoutes);
app.use('/api/rewards', rewardsRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'battery-recycling-api', time: Date.now() });
});

// Fallback to index.html for unknown routes (simple SPA-ish behavior)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[ERROR]', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Error'
  });
});

app.listen(PORT, () => {
  console.log(`🔋 Battery Recycling server running on http://localhost:${PORT}`);
  console.log(`Firebase project: ${admin.app().options.projectId || '(from credentials)'}`);
});
