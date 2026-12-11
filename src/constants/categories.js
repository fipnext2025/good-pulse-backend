// Deed / issue categories. Keep keys in sync with the mobile app
// (GoodPulse/src/constants/categories.js). Keys are stored; labels are for display.
const CATEGORIES = [
  { key: 'illegal-parking', label: 'Illegal parking & traffic indiscipline', group: 'Road & Traffic' },
  { key: 'emergency-vehicles', label: 'Not giving way to emergency vehicles', group: 'Road & Traffic' },
  { key: 'wrong-route', label: 'Wrong-route driving & footpath misuse', group: 'Road & Traffic' },
  { key: 'honking-road-rage', label: 'Unnecessary honking & road rage', group: 'Road & Traffic' },
  { key: 'queue-jumping', label: 'Queue jumping & public conflicts', group: 'Public Life' },
  { key: 'public-facilities', label: 'Irresponsible use of public facilities', group: 'Public Life' },
  { key: 'ignoring-distress', label: 'Ignoring people in distress', group: 'Public Life' },
  { key: 'lack-of-recognition', label: 'Lack of recognition for responsible citizens', group: 'Public Life' },
  { key: 'emotional-trading', label: 'Emotional / Angry Trading Decisions', group: 'Money & Mindset' },
  { key: 'gambling-betting', label: 'Habitual Gambling & Betting Behaviour', group: 'Money & Mindset' },
  { key: 'easy-money-schemes', label: 'Unrealistic Easy Money Schemes', group: 'Money & Mindset' },
  { key: 'debt-money-management', label: 'Debt Hunger & Poor Money Management', group: 'Money & Mindset' },
  { key: 'womens-safety', label: "Women's safety concerns in public spaces", group: 'Safety' },
  { key: 'harassment-bystander', label: 'Harassment & lack of bystander intervention', group: 'Safety' },
  { key: 'others', label: 'Others', group: 'Other' },
];

const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);

module.exports = { CATEGORIES, CATEGORY_KEYS };
