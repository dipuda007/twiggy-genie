/** Wishes that Genie cannot fulfil. They are answered in one sentence, because silence would sound like a promise. */

const WISHES = {
  coupon: /\b(?:coupons?|promos?|promo code|vouchers?|discounts?|offers?)\b/,
  elsewhere:
    /\b(?:to|at) (?:my |the )?(?:office|work|hostel|hotel|friend|friends|mom|mother|parents|goa|jaipur|kolkata|bangalore|bengaluru|mumbai|delhi|hyderabad|chennai|pune|noida|gurgaon|gurugram|lucknow|ahmedabad|kochi|indore|surat|patna)\b/,
  alcohol: /\b(?:beers?|wines?|whiske?y|rum|vodka|alcohol|daru|liquor|cocktails?)\b/,
} as const;

export type Beyond = "later" | keyof typeof WISHES;

export function readBeyond(text: string, planned: boolean): Beyond[] {
  const named = (Object.keys(WISHES) as Array<keyof typeof WISHES>).filter((wish) => WISHES[wish].test(text));
  return planned ? ["later", ...named] : named;
}
