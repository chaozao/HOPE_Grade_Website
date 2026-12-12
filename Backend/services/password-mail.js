const nodemailer = require('nodemailer');

function configurationError() {
  return Object.assign(new Error('Password email configuration is invalid.'), { code: 'MAIL_CONFIG' });
}

function createPasswordMail(env = process.env, createTransport = nodemailer.createTransport) {
  // Explicit SMTP settings take precedence as a group; never mix mailbox
  // credentials with old Gmail settings when a hosting setting is missing.
  const customSMTP = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD']
    .some(key => env[key] !== undefined);
  const host = customSMTP ? (env.SMTP_HOST || '').trim() : 'smtp.gmail.com';
  const user = (customSMTP ? env.SMTP_USER || '' : env.GMAIL_USER || '').trim();
  // Preserve mailbox passwords exactly. Only Gmail app passwords omit spaces.
  const pass = customSMTP ? env.SMTP_PASSWORD || '' : (env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
  const port = Number((customSMTP ? env.SMTP_PORT : env.GMAIL_SMTP_PORT) || 465);
  let frontend;
  try {
    frontend = new URL((env.FRONTEND_URL || '').trim());
    if (!['https:', 'http:'].includes(frontend.protocol) || frontend.username || frontend.password || frontend.search || frontend.hash) throw configurationError();
  } catch {
    throw configurationError();
  }
  if (!host || /[\s/:@]/.test(host) || !user || !pass || ![465, 587].includes(port)) throw configurationError();
  const transport = createTransport({
    host, port, secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
  });
  return {
    verify: () => transport.verify(),
    send(email, token) {
      const link = new URL('reset-password.html', frontend.href.replace(/\/+$/, '') + '/');
      link.searchParams.set('token', token);
      return transport.sendMail({
        from: { name: 'Hope Grade Website', address: user }, to: email,
        subject: 'Reset your password',
        text: 'Reset your password using this link (expires in 15 minutes):\n' + link.href +
          '\nIf you did not request this, you can ignore this email.'
      });
    }
  };
}

function logMailError(error) {
  const allowed = ['MAIL_CONFIG', 'EAUTH', 'ETIMEDOUT', 'ECONNECTION', 'ECONNREFUSED', 'ECONNRESET', 'EDNS', 'ESOCKET', 'ETLS', 'EENVELOPE', 'EMESSAGE'];
  const details = [];
  // Use allowlisted metadata only: SMTP messages can contain addresses or credentials.
  const systemCodes = ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH',
    'EACCES', 'EPERM', 'ENOTFOUND', 'EAI_AGAIN', 'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID',
    'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'ERR_TLS_CERT_ALTNAME_INVALID', 'ERR_SSL_WRONG_VERSION_NUMBER'];
  const originalCode = [error.originalCode, error.cause?.code, error.errno].find(code => systemCodes.includes(code));
  if (originalCode) details.push('cause=' + originalCode);
  if (['CONN', 'EHLO', 'HELO', 'STARTTLS', 'AUTH', 'AUTH LOGIN', 'AUTH PLAIN', 'AUTH XOAUTH2', 'MAIL FROM', 'RCPT TO', 'DATA'].includes(error.command)) {
    details.push('stage=' + error.command);
  }
  if (Number.isInteger(error.responseCode) && error.responseCode >= 100 && error.responseCode <= 599) {
    details.push('smtpStatus=' + error.responseCode);
  }
  console.error('[password-mail]', allowed.includes(error.code) ? error.code : 'MAIL_FAILED', ...details);
}

module.exports = { createPasswordMail, logMailError };
