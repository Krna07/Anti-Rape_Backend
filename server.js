require('dotenv').config();
const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const mongoose   = require('mongoose');
const cors       = require('cors');
const jwt        = require('jsonwebtoken');

const User  = require('./models/User');
const Alert = require('./models/Alert');
const SafeZone = require('./models/SafeZone');
const { fuzzLocation } = require('./utils/fuzzLocation');
const { protect, JWT_SECRET } = require('./middleware/auth');
const requireVerification     = require('./middleware/requireVerification');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());

// ── DB ───────────────────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGO_URI).then(() => console.log('✅ MongoDB connected'))
 .catch(err => console.error('❌ MongoDB error:', err.message));

// ── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth',   require('./routes/auth'));
app.use('/api/users',  require('./routes/users'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/kyc',       require('./routes/kyc'));
app.use('/api/safezones', require('./routes/safezones'));

// ── In-memory SOS rate limit (max 3/day per user) ────────────────────────────
const sosLog = {};

// ── SOS Trigger ──────────────────────────────────────────────────────────────
app.post('/api/sos', protect, requireVerification(2), async (req, res) => {
  try {
    const { lat, lng, screenshotUrl, alertType } = req.body;
    if (!lat || !lng) return res.status(400).json({ message: 'Location required' });

    if (req.user.isSuspended || req.user.trustScore < 40) return res.status(403).json({ message: 'Account suspended' });

    const uid = req.user._id.toString();
    const now = Date.now();
    sosLog[uid] = (sosLog[uid] || []).filter(t => now - t < 86400000);
    // Temporary: removed 3/day limit for trail phase
    // if (sosLog[uid].length >= 3) {
    //   return res.status(429).json({ message: 'Max 3 SOS alerts per day' });
    // }
    sosLog[uid].push(now);

    // Create alert
    const alert = await Alert.create({
      victim:     req.user._id,
      victimName: req.user.name,
      location:   { type: 'Point', coordinates: [lng, lat] },
      status:     'active'
    });

    alert.evidence = { locationLogs: [{ lat, lng, timestamp: new Date() }] };
    if (screenshotUrl) alert.evidence.screenshotUrl = screenshotUrl;
    await alert.save();

    await User.findByIdAndUpdate(req.user._id, {
      location:   { type: 'Point', coordinates: [lng, lat] },
      lastActive: new Date(),
      $inc:       { alertsTriggered: 1 }
    });

    let roleFilter = {};
    if (alertType === 'police') roleFilter = { role: 'police' };
    else if (alertType === 'ambulance') roleFilter = { role: 'ambulance' };

    // Find nearby users within 3km (changed from 5km)
    const nearby = await User.find({
      _id:      { $ne: req.user._id },
      isOnline: true,
      ...roleFilter,
      location: {
        $near: {
          $geometry:    { type: 'Point', coordinates: [lng, lat] },
          $maxDistance: 50000   // 50 km for testing
        }
      }
    }).select('socketId name');

    const fuzzy = fuzzLocation(lat, lng);

    const payload = {
      alertId:   alert._id,
      location:  { lat: fuzzy.lat, lng: fuzzy.lng },
      timestamp: new Date()
    };

    let notified = 0;
    for (const u of nearby) {
      if (u.socketId) { io.to(u.socketId).emit('EMERGENCY_NEARBY', payload); notified++; }
    }

    console.log(`SOS: ${req.user.name} → ${notified} notified (3km radius)`);

    // ── Auto-expire after 5 minutes ──────────────────────────────────────────
    setTimeout(async () => {
      try {
        const fresh = await Alert.findById(alert._id);
        if (fresh && fresh.status === 'active') {
          fresh.status      = 'expired';
          fresh.autoExpired = true;
          fresh.resolvedAt  = new Date();
          fresh.helpRequests.forEach(r => { if (r.status === 'pending') r.status = 'expired'; });
          await fresh.save();
          io.emit('ALERT_RESOLVED', { alertId: alert._id, reason: 'expired' });
          console.log(`⏰ Alert ${alert._id} auto-expired after 5 min`);
        }
      } catch (e) { console.error('Auto-expire error:', e.message); }
    }, 5 * 60 * 1000); // 5 minutes

    res.json({ alert, notified });
  } catch (err) {
    console.error('SOS error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ── Socket.io auth ────────────────────────────────────────────────────────────
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('No token'));
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user) return next(new Error('User not found'));
    socket.userId   = user._id.toString();
    socket.userName = user.name;
    next();
  } catch { next(new Error('Auth failed')); }
});

io.on('connection', async (socket) => {
  console.log(`🔌 ${socket.userName} connected`);
  await User.findByIdAndUpdate(socket.userId, {
    isOnline: true, socketId: socket.id, lastActive: new Date()
  });

  socket.on('UPDATE_LOCATION', async ({ lat, lng }) => {
    await User.findByIdAndUpdate(socket.userId, {
      location:   { type: 'Point', coordinates: [lng, lat] },
      lastActive: new Date()
    });
    // Append to active alert's evidence locationLogs
    try {
      const activeAlert = await Alert.findOne({ victim: socket.userId, status: 'active' });
      if (activeAlert) {
        activeAlert.evidence.locationLogs.push({ lat, lng, timestamp: new Date() });
        await activeAlert.save();
      }
    } catch (e) { console.error('locationLog error:', e.message); }
  });

  socket.on('REQUEST_HELP', async ({ alertId }) => {
    try {
      const user = await User.findById(socket.userId).select('verificationLevel trustScore');
      if (!user || user.verificationLevel < 2) {
        return socket.emit('ERROR', { message: 'Verification required to request help' });
      }
      const alert = await Alert.findById(alertId);
      if (!alert || alert.status !== 'active') {
        return socket.emit('ERROR', { message: 'Alert not active' });
      }
      const alreadyRequested = alert.helpRequests.find(r => r.user.toString() === socket.userId);
      if (alreadyRequested) return;
      alert.helpRequests.push({
        user: socket.userId, name: socket.userName,
        trustScore: user.trustScore, status: 'pending'
      });
      await alert.save();
      const victim = await User.findById(alert.victim).select('socketId');
      if (victim?.socketId) {
        io.to(victim.socketId).emit('HELP_REQUEST_RECEIVED', {
          alertId, requesterId: socket.userId,
          requesterName: socket.userName,
          trustScore: user.trustScore,
          verificationBadge: true
        });
      }
    } catch (err) { console.error('REQUEST_HELP error:', err); }
  });

  socket.on('APPROVE_HELP', async ({ alertId, requesterId }) => {
    try {
      const alert = await Alert.findById(alertId);
      if (!alert || alert.victim.toString() !== socket.userId) return;
      const req = alert.helpRequests.find(r => r.user.toString() === requesterId);
      if (!req || req.status !== 'pending') return;
      req.status = 'approved';
      if (!alert.responders.find(r => r.user.toString() === requesterId)) {
        alert.responders.push({ user: requesterId, name: req.name });
      }
      await alert.save();
      const [lng, lat] = alert.location.coordinates;
      const safeZone = await SafeZone.findOne({
        location: { $near: { $geometry: { type: 'Point', coordinates: [lng, lat] }, $maxDistance: 2000 } }
      });
      const requester = await User.findById(requesterId).select('socketId');
      if (requester?.socketId) {
        io.to(requester.socketId).emit('HELP_APPROVED', {
          alertId,
          location: { lat, lng },
          safeZone: safeZone ? { name: safeZone.name, category: safeZone.category, coordinates: safeZone.location.coordinates } : undefined
        });
      }
      io.emit('ALERT_UPDATED', { alertId, responders: alert.responders.length });
    } catch (err) { console.error('APPROVE_HELP error:', err); }
  });

  socket.on('REJECT_HELP', async ({ alertId, requesterId }) => {
    try {
      const alert = await Alert.findById(alertId);
      if (!alert || alert.victim.toString() !== socket.userId) return;
      const req = alert.helpRequests.find(r => r.user.toString() === requesterId);
      if (!req || req.status !== 'pending') return;
      req.status = 'rejected';
      await alert.save();
      const requester = await User.findById(requesterId).select('socketId');
      if (requester?.socketId) {
        io.to(requester.socketId).emit('HELP_REJECTED', { alertId });
      }
    } catch (err) { console.error('REJECT_HELP error:', err); }
  });

  socket.on('VOLUNTEER_HELP', async ({ alertId }) => {
    try {
      const alert = await Alert.findById(alertId);
      if (!alert || alert.status !== 'active') return;
      if (!alert.responders.find(r => r.user.toString() === socket.userId)) {
        alert.responders.push({ user: socket.userId, name: socket.userName });
        await alert.save();
      }
      const victim = await User.findById(alert.victim).select('socketId');
      if (victim?.socketId) {
        io.to(victim.socketId).emit('RESPONDER_JOINED', {
          alertId, responderName: socket.userName, total: alert.responders.length
        });
      }
      io.emit('ALERT_UPDATED', { alertId, responders: alert.responders.length });
    } catch (err) { console.error(err); }
  });

  socket.on('MARK_SAFE', async ({ alertId }) => {
    try {
      const alert = await Alert.findById(alertId);
      if (!alert || alert.victim.toString() !== socket.userId) return;
      alert.status     = 'resolved';
      alert.resolvedAt = new Date();
      alert.helpRequests.forEach(r => { if (r.status === 'pending') r.status = 'expired'; });
      await alert.save();
      for (const r of alert.responders) {
        await User.findByIdAndUpdate(r.user, {
          $inc: { heroPoints: 10, savedCount: 1, alertsResponded: 1 }
        });
      }
      io.emit('ALERT_RESOLVED', { alertId });
    } catch (err) { console.error(err); }
  });

  socket.on('CANCEL_SOS', async ({ alertId }) => {
    try {
      const alert = await Alert.findById(alertId);
      if (!alert || alert.victim.toString() !== socket.userId) return;
      if (alert.status !== 'active') return;
      alert.status     = 'false_alarm';
      alert.resolvedAt = new Date();
      alert.helpRequests.forEach(r => { if (r.status === 'pending') r.status = 'expired'; });
      await alert.save();
      io.emit('ALERT_RESOLVED', { alertId });
    } catch (err) { console.error(err); }
  });

  socket.on('disconnect', async () => {
    await User.findByIdAndUpdate(socket.userId, { isOnline: false, lastActive: new Date() });
    console.log(`🔌 ${socket.userName} disconnected`);
  });
});

const PORT = 5000;
server.listen(PORT, () => console.log(`🚀 Server on port ${PORT}`));
