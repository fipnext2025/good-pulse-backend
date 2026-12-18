// Age rule for GoodPulse accounts: 18 and over only.

const MIN_AGE = 18;

// Accepts YYYY-MM-DD only, for a real day between 1900 and today
const parseBirthDate = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  if (y < 1900 || date > new Date()) return null;
  return date;
};

// Age in whole years on the given day, in India time
const ageOn = (birthDate, now = new Date()) => {
  const today = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birthDate.getUTCMonth() ||
    (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate());
  return beforeBirthday ? age - 1 : age;
};

module.exports = { MIN_AGE, parseBirthDate, ageOn };
