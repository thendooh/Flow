// Realistic South African test messages for the simulator.
const t = () => {
  const d = new Date();
  const mon = d.toLocaleString('en-US', { month: 'short' });
  return { dm: `${d.getDate()}${mon}`, hm: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` };
};

export const SIM_PRESETS = [
  { id: 'fnb', label: 'FNB', sub: 'Pick n Pay · R437.85', kind: 'sms', make: () => { const { dm, hm } = t(); return `FNB :-) R437.85 paid from Cheq a/c..4821 @ Pick n Pay Rosebank. Avail R7,974.25. ${dm} ${hm}`; } },
  { id: 'capitec', label: 'Capitec', sub: 'KFC · R89.90', kind: 'sms', make: () => 'Capitec: Purchase of R89.90 at KFC Braamfontein from Main Account. Available balance R2,310.40' },
  { id: 'standard', label: 'Standard Bank', sub: 'Shell · R720.00', kind: 'sms', make: () => { const { hm } = t(); return `Standard Bank: Purchase R720.00 at Shell Ultra City on card ending 1234 at ${hm}. Available: R4,880.00`; } },
  { id: 'absa', label: 'Absa', sub: 'Takealot · R1,299.00', kind: 'sms', make: () => { const d = new Date(); return `Absa: CHEQ7712, Pur, ${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)} POS PURCHASE, R-1,299.00, TAKEALOT, Total Avail Bal R3,210.00`; } },
  { id: 'applepay', label: 'Apple Pay', sub: 'Vida e Caffè · R52.00', kind: 'wallet', make: () => ({ amount: 'R52.00', merchant: 'Vida e Caffe' }) },
  { id: 'otp', label: 'OTP (ignored)', sub: 'Tests the filter', kind: 'sms', make: () => 'Your FNB OTP is 482913. Never share this PIN with anyone.' },
];
