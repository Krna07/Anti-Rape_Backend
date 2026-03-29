/**
 * Factory middleware: requireVerification(minLevel)
 * Assumes `protect` has already run (req.user is populated).
 */
const requireVerification = (minLevel) => (req, res, next) => {
  const { verification, verificationLevel } = req.user;

  if (verification?.status === 'banned') {
    return res.status(403).json({ message: 'This account has been permanently suspended.' });
  }

  if (verification?.status === 'locked') {
    return res.status(403).json({
      message: 'Your account has been locked due to repeated verification failures. Please contact support.',
    });
  }

  if (verificationLevel < minLevel) {
    return res.status(403).json({
      message: 'Your account is pending verification. SOS is unavailable until approved.',
      requiredLevel: minLevel,
    });
  }

  next();
};

module.exports = requireVerification;
