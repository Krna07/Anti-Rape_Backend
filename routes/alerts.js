const router = require('express').Router();
const Alert  = require('../models/Alert');
const User   = require('../models/User');
const { protect } = require('../middleware/auth');

// GET /api/alerts/history/me  — MUST be before /:id
router.get('/history/me', protect, async (req, res) => {
  try {
    const triggered = await Alert.find({ victim: req.user._id }).sort({ createdAt: -1 }).limit(20);
    const responded = await Alert.find({ 'responders.user': req.user._id }).sort({ createdAt: -1 }).limit(20);
    res.json({ triggered, responded });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /api/alerts/active
router.get('/active', protect, async (req, res) => {
  try {
    const alerts = await Alert.find({ status: 'active' })
      .populate('victim', 'name phone trustScore')
      .populate('responders.user', 'name')
      .sort({ createdAt: -1 });
    res.json(alerts);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /api/alerts/victim/:userId/feedback
router.get('/victim/:userId/feedback', protect, async (req, res) => {
  try {
    const alerts = await Alert.find({
      victim: req.params.userId,
      'feedback.0': { $exists: true }
    }).select('feedback createdAt status').sort({ createdAt: -1 }).limit(10);
    const all = alerts.flatMap(a => a.feedback);
    res.json(all);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /api/alerts/:id
router.get('/:id', protect, async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id)
      .populate('victim', 'name phone trustScore')
      .populate('responders.user', 'name heroPoints')
      .populate('feedback.reporter', 'name');
    if (!alert) return res.status(404).json({ message: 'Alert not found' });
    res.json(alert);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /api/alerts/:id/respond
router.post('/:id/respond', protect, async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert || alert.status !== 'active') return res.status(400).json({ message: 'Alert not active' });
    const already = alert.responders.find(r => r.user.toString() === req.user._id.toString());
    if (already) return res.status(400).json({ message: 'Already responding' });
    alert.responders.push({ user: req.user._id, name: req.user.name });
    await alert.save();
    res.json(alert);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /api/alerts/:id/resolve
router.post('/:id/resolve', protect, async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) return res.status(404).json({ message: 'Not found' });
    if (alert.victim.toString() !== req.user._id.toString())
      return res.status(403).json({ message: 'Only victim can resolve' });
    alert.status = 'resolved';
    alert.resolvedAt = new Date();
    await alert.save();
    for (const r of alert.responders) {
      await User.findByIdAndUpdate(r.user, { $inc: { heroPoints: 10, savedCount: 1, alertsResponded: 1 } });
    }
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /api/alerts/:id/cancel
router.post('/:id/cancel', protect, async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) return res.status(404).json({ message: 'Not found' });
    if (alert.victim.toString() !== req.user._id.toString())
      return res.status(403).json({ message: 'Only victim can cancel' });
    if (alert.status !== 'active') return res.status(400).json({ message: 'Alert not active' });
    alert.status = 'false_alarm';
    alert.resolvedAt = new Date();
    await alert.save();
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /api/alerts/:id/false-report  — report + optional feedback
router.post('/:id/false-report', protect, async (req, res) => {
  try {
    const { comment } = req.body;
    const alert = await Alert.findById(req.params.id);
    if (!alert) return res.status(404).json({ message: 'Not found' });

    const uid = req.user._id.toString();
    if (!alert.falseReports.map(id => id.toString()).includes(uid)) {
      alert.falseReports.push(req.user._id);
    }

    if (comment && comment.trim()) {
      const hasFeedback = alert.feedback.find(f => f.reporter.toString() === uid);
      if (!hasFeedback) {
        alert.feedback.push({
          reporter:     req.user._id,
          reporterName: req.user.name,
          comment:      comment.trim().slice(0, 200)
        });
      }
    }

    await alert.save();

    if (alert.falseReports.length >= 3) {
      const victim = await User.findByIdAndUpdate(
        alert.victim, { $inc: { trustScore: -10 } }, { new: true }
      );
      if (victim && victim.trustScore < 40) {
        await User.findByIdAndUpdate(alert.victim, { isSuspended: true });
      }
    }

    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// PATCH /api/alerts/:id/evidence — victim only, update screenshotUrl / audioUrl
router.patch('/:id/evidence', protect, async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) return res.status(404).json({ message: 'Not found' });
    if (alert.victim.toString() !== req.user._id.toString())
      return res.status(403).json({ message: 'Only victim can update evidence' });
    const { screenshotUrl, audioUrl } = req.body;
    if (screenshotUrl) alert.evidence.screenshotUrl = screenshotUrl;
    if (audioUrl)      alert.evidence.audioUrl      = audioUrl;
    await alert.save();
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST /api/alerts/:id/feedback  — standalone feedback after alert ends
router.post('/:id/feedback', protect, async (req, res) => {
  try {
    const { comment } = req.body;
    if (!comment || !comment.trim()) return res.status(400).json({ message: 'Comment required' });
    const alert = await Alert.findById(req.params.id);
    if (!alert) return res.status(404).json({ message: 'Not found' });
    const uid = req.user._id.toString();
    if (alert.feedback.find(f => f.reporter.toString() === uid))
      return res.status(400).json({ message: 'Already submitted feedback' });
    alert.feedback.push({ reporter: req.user._id, reporterName: req.user.name, comment: comment.trim().slice(0, 200) });
    await alert.save();
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
