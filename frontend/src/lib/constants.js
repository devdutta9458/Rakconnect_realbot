export const CATEGORIES = [
  { id: 'All',      color: '#6b7280', bg: '#f3f4f6', border: '#e5e7eb' },
  { id: 'Accounts', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  { id: 'Cards',    color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' },
  { id: 'Loans',    color: '#d97706', bg: '#fffbeb', border: '#fde68a' },
  { id: 'General',  color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' },
];

export const QUICK_ACTIONS = [
  { icon: '🔒', label: 'Block Card',         q: 'Customer wants to block their lost debit card. Steps, verification, timelines?' },
  { icon: '📈', label: 'Credit Limit',       q: 'Customer requesting credit limit increase. Process, eligibility, docs, timeline?' },
  { icon: '💸', label: 'Balance Transfer',   q: 'Customer wants balance transfer from another bank. Process, fees, timelines?' },
  { icon: '🏦', label: 'Account Opening',    q: 'Walk-in customer wants new savings account. Step-by-step process and documents?' },
  { icon: '🔄', label: 'Transfer Issue',     q: 'Fund transfer failed but amount debited. Troubleshooting steps?' },
  { icon: '📋', label: 'KYC Update',         q: 'Customer Emirates ID expired, needs KYC update. Process and acceptable documents?' },
  { icon: '💳', label: 'Card Dispute',       q: 'Customer wants to dispute unauthorized transaction. Process, timelines, what to collect?' },
  { icon: '🏠', label: 'Loan Settlement',    q: 'Customer wants early settlement of personal loan. Process, fees, penalties?' },
  { icon: '🔑', label: 'Login Issue',        q: 'Customer locked out of RAKBANK Digital app. How to reset?' },
  { icon: '🌍', label: 'Wire Transfer',      q: 'Customer wants international SWIFT transfer. Process, fees, limits?' },
];
