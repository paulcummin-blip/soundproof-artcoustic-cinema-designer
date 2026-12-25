export const proposalVoice = {
  preferred_topics: [
    'Quiet, assured British writing. Bring a film moment to life through one precise design detail and what you see or hear from your seat. Show the care in how the cinema fits the room. Let the design speak for itself, without sales claims or hype.'
  ],
  excluded_topics: [
    'Cost, prices, budgets, investment, affordability, savings, value for money and financial trade-offs, even when mentioned in a brief, installer notes or an option comparison'
  ],
};

const commercialLanguage = /(?:[£$€¥]\s*\d|\d[\d.,]*\s*(?:pounds?|euros?|dollars?|GBP|USD|EUR)\b|\b(?:cost(?:s|ing|ly)?|pric(?:e[ds]?|ing|ier|iest|ey)|budget\w*|affordab\w*|inexpensive|expensive|cheaper|cheapest|investment|expenditure|financial\w*|value for money|best value|money|spending|outlay|savings|economical|paying|paid for)\b)/i;
export function mentionsCost(text) {
  return commercialLanguage.test(String(text || '').replace(/\s+/g,' '));
}
