const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const { sendOTP, sendWelcome, messages, OTP_MINUTES } = require('../services/smsService');
const { MIN_AGE, parseBirthDate, ageOn } = require('../services/ageCheck');

// In-memory OTP store (use Redis in production)
const otpStore = new Map();

// Google and Apple reviewers cannot receive our SMS. When both are set in .env, this one
// number signs in with a fixed code. Use a number nobody owns, and an account with no admin role.
const { REVIEW_PHONE, REVIEW_OTP } = process.env;
const isReviewer = (phone) => Boolean(REVIEW_PHONE && /^\d{6}$/.test(REVIEW_OTP || '') && phone === REVIEW_PHONE);

const RESEND_WAIT_MS = 30 * 1000;

// Generate a 6-digit OTP
const generateOTP = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

// What the app gets about the signed-in user
const userJson = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  avatar: user.avatar,
  location: user.location,
  isRegistered: user.isRegistered,
  ageConfirmed: Boolean(user.birthDate),
  createdAt: user.createdAt,
});

// Checks the date of birth and sets it on user. Returns an error { status, message } or null.
const applyAge = (user, { birthDate }) => {
  const date = parseBirthDate(birthDate);
  if (!date) return { status: 400, message: 'Please enter a valid date of birth.' };
  if (ageOn(date) < MIN_AGE) {
    return { status: 403, underAge: true, message: `GoodPulse is only for people aged ${MIN_AGE} and over.` };
  }
  user.birthDate = date;
  return null;
};

// An unfinished sign-up by someone under the minimum age is not kept
const refuse = async (res, user, error) => {
  if (error.underAge && !user.isRegistered) await User.deleteOne({ _id: user._id });
  return res.status(error.status).json({ message: error.message, underAge: Boolean(error.underAge) });
};

// Users who signed up before the age check: date of birth on its own
exports.confirmAge = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const error = applyAge(user, req.body);
    if (error) return refuse(res, user, error);
    await user.save();
    res.json({ message: 'Thank you. Your age is confirmed.', user: userJson(user) });
  } catch (error) {
    next(error);
  }
};

// Send OTP to phone number
exports.sendOtp = async (req, res, next) => {
  try {
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({ message: 'Phone number is required' });
    }

    // A code that is still valid means this is a resend
    const previous = otpStore.get(phone);
    const resend = Boolean(previous && Date.now() < previous.expiresAt);

    // Wait between resends, to limit SMS costs and abuse
    if (resend && Date.now() - previous.sentAt < RESEND_WAIT_MS) {
      const retryAfter = Math.ceil((previous.sentAt + RESEND_WAIT_MS - Date.now()) / 1000);
      return res.status(429).json({
        message: `Please wait ${retryAfter} seconds before requesting a new code.`,
        retryAfter,
      });
    }

    const otp = isReviewer(phone) ? REVIEW_OTP : generateOTP();

    // Store OTP with expiry; a new code replaces the previous one
    otpStore.set(phone, {
      otp,
      sentAt: Date.now(),
      expiresAt: Date.now() + OTP_MINUTES * 60 * 1000,
    });

    // Send OTP via MSG91 in production, log in dev
    if (isReviewer(phone)) {
      console.log('Store reviewer sign-in: no SMS sent');
    } else if (process.env.NODE_ENV === 'production') {
      try {
        await sendOTP(phone, otp, { resend });
      } catch (error) {
        otpStore.delete(phone); // not sent, so let the user retry right away
        throw error;
      }
    } else {
      console.log(`[DEV] SMS to ${phone}: ${resend ? messages.resendOtp(otp) : messages.otp(otp)}`);
    }

    res.json({
      message: resend ? 'A new verification code has been sent.' : 'Verification code sent.',
      resend,
      expiresIn: OTP_MINUTES * 60,
      retryAfter: RESEND_WAIT_MS / 1000,
      devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    });
  } catch (error) {
    next(error);
  }
};

// Verify OTP and login/identify user
exports.verifyOtp = async (req, res, next) => {
  try {
    const { phone, otp } = req.body;

    if (!phone || !otp) {
      return res.status(400).json({ message: 'Phone number and OTP are required' });
    }

    const storedOtpData = otpStore.get(phone);

    if (!storedOtpData) {
      return res.status(400).json({ message: 'OTP expired or not found. Please request a new OTP.' });
    }

    if (Date.now() > storedOtpData.expiresAt) {
      otpStore.delete(phone);
      return res.status(400).json({ message: 'OTP has expired. Please request a new OTP.' });
    }

    if (storedOtpData.otp !== otp) {
      return res.status(400).json({ message: 'Invalid OTP. Please try again.' });
    }

    // OTP verified - clear it
    otpStore.delete(phone);

    // Check if user exists
    let user = await User.findOne({ phone });
    let isNewUser = false;

    if (!user) {
      // Create a new user with just the phone number (not fully registered yet)
      user = await User.create({ phone, isRegistered: false });
      isNewUser = true;
    }

    const token = generateToken(user._id);

    res.json({
      token,
      isNewUser: !user.isRegistered,
      user: userJson(user),
    });
  } catch (error) {
    next(error);
  }
};

// Complete registration for new users (add name and email)
exports.completeRegistration = async (req, res, next) => {
  try {
    const { name, email, area, city, district, state, country } = req.body;
    const userId = req.user._id;

    if (!name) {
      return res.status(400).json({ message: 'Full name is required' });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Check if email is already taken by another user
    if (email) {
      const existingUser = await User.findOne({ email, _id: { $ne: userId } });
      if (existingUser) {
        return res.status(409).json({ message: 'Email already registered to another account' });
      }
    }

    // Checked whenever it is sent. Older app versions send none: they sign up with no date,
    // and the current app asks for it (ageConfirmed: false) before letting them in.
    if (req.body.birthDate !== undefined) {
      const error = applyAge(user, req.body);
      if (error) return refuse(res, user, error);
    }

    const firstRegistration = !user.isRegistered;

    user.name = name;
    if (email) user.email = email;
    if (area) user.location.area = area;
    if (city) user.location.city = city;
    if (district) user.location.district = district;
    if (state) user.location.state = state;
    if (country) user.location.country = country;
    user.isRegistered = true;
    await user.save();

    // Welcome SMS once, on first registration. A failed SMS doesn't fail registration.
    if (firstRegistration) {
      if (process.env.NODE_ENV === 'production') {
        sendWelcome(user.phone, user.name).catch(() => {});
      } else {
        console.log(`[DEV] SMS to ${user.phone}: ${messages.welcome(user.name)}`);
      }
    }

    res.json({
      message: 'Registration completed successfully',
      user: userJson(user),
    });
  } catch (error) {
    next(error);
  }
};

// ============================================================
// COMMENTED OUT - Email/Password login (future use)
// ============================================================

// exports.signup = async (req, res, next) => {
//   try {
//     const { name, email, password } = req.body;
//
//     const existingUser = await User.findOne({ email });
//     if (existingUser) {
//       return res.status(409).json({ message: 'Email already registered' });
//     }
//
//     const user = await User.create({ name, email, password });
//     const token = generateToken(user._id);
//
//     res.status(201).json({
//       token,
//       user: {
//         id: user._id,
//         name: user.name,
//         email: user.email,
//         avatar: user.avatar,
//         createdAt: user.createdAt,
//       },
//     });
//   } catch (error) {
//     next(error);
//   }
// };

// exports.login = async (req, res, next) => {
//   try {
//     const { email, password } = req.body;
//
//     const user = await User.findOne({ email }).select('+password');
//     if (!user || !user.password) {
//       return res.status(401).json({ message: 'Invalid email or password' });
//     }
//
//     const isMatch = await user.comparePassword(password);
//     if (!isMatch) {
//       return res.status(401).json({ message: 'Invalid email or password' });
//     }
//
//     const token = generateToken(user._id);
//
//     res.json({
//       token,
//       user: {
//         id: user._id,
//         name: user.name,
//         email: user.email,
//         avatar: user.avatar,
//         createdAt: user.createdAt,
//       },
//     });
//   } catch (error) {
//     next(error);
//   }
// };

// ============================================================
// COMMENTED OUT - Social login (future use)
// ============================================================

// exports.socialLogin = async (req, res, next) => {
//   try {
//     const { provider, token: socialToken, name, email } = req.body;
//
//     let user = await User.findOne({ email });
//
//     if (!user) {
//       user = await User.create({
//         name,
//         email,
//         socialProvider: provider,
//         socialId: socialToken,
//       });
//     }
//
//     const token = generateToken(user._id);
//
//     res.json({
//       token,
//       user: {
//         id: user._id,
//         name: user.name,
//         email: user.email,
//         avatar: user.avatar,
//         createdAt: user.createdAt,
//       },
//     });
//   } catch (error) {
//     next(error);
//   }
// };
