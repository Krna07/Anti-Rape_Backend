const nodemailer = require('nodemailer');

const t = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: 'taskflow2410@gmail.com', pass: 'vzrdldimmkodxwvj' }
});

t.sendMail({
  from: 'Anti-R <taskflow2410@gmail.com>',
  to:   'taskflow2410@gmail.com',
  subject: 'Anti-R OTP Test',
  text: 'Your test OTP is: 123456. Valid for 10 minutes.'
}, (err, info) => {
  if (err) console.error('SEND FAILED:', err.message);
  else     console.log('SENT OK:', info.messageId);
  process.exit(0);
});
