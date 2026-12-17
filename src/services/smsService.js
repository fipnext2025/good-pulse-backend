// SMS through MSG91: https://docs.msg91.com/sms/send-sms
// The delivered text comes from the DLT-approved template in MSG91, not from here.
const MSG91_URL = 'https://control.msg91.com/api/v5/flow';

const OTP_MINUTES = 5; // the approved OTP templates say 5 minutes

// Copies of the template texts, printed to the console in development
const messages = {
  otp: (otp) =>
    `${otp} is your GoodPulse verification code. It expires in ${OTP_MINUTES} minutes. ` +
    'Never share this code with anyone. - Bridge E-Commerce & Technocrats Pvt Ltd',

  resendOtp: (otp) =>
    `${otp} is your new GoodPulse verification code. Your previous code no longer works. ` +
    `It expires in ${OTP_MINUTES} minutes. Never share this code with anyone. ` +
    '- Bridge E-Commerce & Technocrats Pvt Ltd',

  welcome: (name) =>
    `Welcome to GoodPulse, ${name}! Your account is ready. ` +
    'Share good deeds, report issues nearby and earn karma points. Thank you for joining! ' +
    '- Bridge E-Commerce & Technocrats Pvt Ltd',
};

// MSG91 wants digits only, with the country code: 919XXXXXXXXX
const toMsg91Number = (phone) => {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
};

// Variable names must match the template: ##OTP## is sent as "OTP"
const sendTemplate = async (phone, templateId, variables) => {
  try {
    const authkey = process.env.MSG91_AUTH_KEY;
    if (!authkey || !templateId) throw new Error('auth key or template ID is not configured');

    const res = await fetch(MSG91_URL, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', authkey },
      body: JSON.stringify({
        template_id: templateId,
        short_url: '0',
        recipients: [{ mobiles: toMsg91Number(phone), ...variables }],
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json().catch(() => ({}));
    // Check the type as well as the status, in case an error comes back as 200
    if (!res.ok || data.type !== 'success') {
      throw new Error(`HTTP ${res.status}: ${data.message || 'unexpected response'}`);
    }

    console.log(`SMS accepted by MSG91, request ID: ${data.message}`);
    return data;
  } catch (cause) {
    console.error('MSG91 SMS error:', cause.message);
    const error = new Error('Could not send the SMS. Please try again.');
    error.statusCode = 502;
    throw error;
  }
};

// Resends use the first OTP template until the resend one is configured
const sendOTP = (phone, otp, { resend = false } = {}) => {
  const { MSG91_OTP_TEMPLATE_ID, MSG91_RESEND_OTP_TEMPLATE_ID } = process.env;
  const templateId = (resend && MSG91_RESEND_OTP_TEMPLATE_ID) || MSG91_OTP_TEMPLATE_ID;
  return sendTemplate(phone, templateId, { OTP: otp });
};

// Off until the welcome template (with a ##name## variable) is configured
const sendWelcome = async (phone, name) => {
  const templateId = process.env.MSG91_WELCOME_TEMPLATE_ID;
  if (!templateId) return null;
  return sendTemplate(phone, templateId, { name: name.trim().split(/\s+/)[0].slice(0, 20) });
};

module.exports = { sendOTP, sendWelcome, messages, OTP_MINUTES };
