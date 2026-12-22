// Realistic South African test messages across every capture channel for the simulator.
const t = () => {
  const d = new Date();
  const mon = d.toLocaleString('en-US', { month: 'short' });
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return {
    dm: `${d.getDate()}${mon}`,
    iso,
    hm: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
  };
};

export const SIM_PRESETS = [
  {
    id: 'fnb',
    label: 'FNB SMS',
    sub: 'Pick n Pay · R437.85',
    kind: 'sms',
    make: () => {
      const { dm, hm } = t();
      return `FNB :-) R437.85 paid from Cheq a/c..4821 @ Pick n Pay Rosebank. Avail R7,974.25. ${dm} ${hm}`;
    },
  },
  {
    id: 'standard_email',
    label: 'Bank Email',
    sub: 'Woolworths · R312.40',
    kind: 'email',
    make: () => {
      const { iso, hm } = t();
      return `Subject: Standard Bank MyUpdates - Purchase alert\nFrom: MyUpdates <alerts@standardbank.co.za>\nDear Customer, a purchase of R312.40 was made at Woolworths Food on card ending 4821 on ${iso} at ${hm}.\nAvailable balance: R6,480.20\nUnsubscribe`;
    },
  },
  {
    id: 'ubereats_email',
    label: 'Uber Eats Receipt',
    sub: 'Nando\'s · R189.50',
    kind: 'email',
    make: () => {
      const { iso } = t();
      return `Subject: Your Uber Eats order receipt\nFrom: Uber Receipts <noreply@uber.com>\nThanks for ordering from Nando's\nSubtotal: R159.50\nDelivery fee: R20.00\nTip: R10.00\nTotal charged: R189.50\nDate: ${iso}`;
    },
  },
  {
    id: 'applepay',
    label: 'Apple Pay',
    sub: 'Dis-Chem · R250.98',
    kind: 'pay',
    // Uses NBSP and decimal comma like real iOS Wallet tap input
    make: () => 'R\u00a0250,98at Dis-Chem Douglasdale',
  },
  {
    id: 'ocr_notif',
    label: 'Screenshot OCR',
    sub: 'Takealot · R420.00',
    kind: 'ocr',
    make: () => {
      const { hm } = t();
      return `${hm}\n5G\n88%\nStandard Bank  now\nVirtual card purchase of R420.00 at Takealot on card ending 1234. Avail R3,100.00`;
    },
  },
  {
    id: 'quick',
    label: 'Siri Quick Log',
    sub: 'Vida e Caffe · R65',
    kind: 'quick',
    make: () => 'R65 Vida e Caffe cash',
  },
  {
    id: 'otp',
    label: 'OTP (ignored)',
    sub: 'Tests the filter',
    kind: 'sms',
    make: () => 'Your FNB OTP is 482913. Never share this PIN with anyone.',
  },
];
