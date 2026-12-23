/** Hindi script, mapped to the Hinglish words the parser already knows. Voice input in Hindi arrives like this. */
import { findAllergens } from "../../domain/allergens";

const HINGLISH = `
  मुझे:mujhe मुझको:mujhe मैं:main मै:main मेरा:mera मेरी:meri मेरे:mere हम:hum हमें:hume हमको:hume आप:aap
  है:hai हैं:hain हूँ:hoon हूं:hoon हो:ho था:tha थी:thi से:se का:ka की:ki के:ke को:ko में:mein पर:par और:aur या:ya भी:bhi तो:toh ही:hi
  लेकिन:lekin मगर:magar एलर्जी:allergy ऐलर्जी:allergy अलर्जी:allergy एलर्जिक:allergy शाकाहारी:vegetarian मांसाहारी:nonveg मांस:nonveg गोश्त:nonveg
  वेज:veg नॉनवेज:nonveg नॉन:non जैन:jain नहीं:nahi नही:nahi ना:na मत:mat बिना:bina बगैर:bina
  खाता:khata खाती:khati खाते:khate खाना:khana खाने:khane चाहिए:chahiye चाहिये:chahiye चाहता:chahta चाहती:chahti चलेगा:chalega
  हाँ:haan हां:haan जी:ji ठीक:theek ऑर्डर:order आर्डर:order कर:kar करो:karo करें:karo कीजिए:karo कीजिये:karo
  दो:do दे:de दीजिए:dijiye दीजिये:dijiye भेजो:bhejo भेज:bhej मंगवा:mangwa मंगाओ:mangao लाओ:lao डालो:dalo डालना:dalna रद्द:cancel कैंसिल:cancel कैंसल:cancel केंसल:cancel बंद:band बुक:booked
  कुछ:kuch तीखा:spicy तीखी:spicy मसालेदार:spicy कम:kam मीठा:meetha मिठाई:meetha सस्ता:sasta जल्दी:jaldi ज्यादा:zyada बहुत:bahut
  एक:ek तीन:teen चार:chaar पांच:paanch पाँच:paanch छह:chhe सात:saat आठ:aath दस:das प्लेट:plate रुपये:rs रुपए:rs रुपया:rs मिनट:minute अंदर:andar तक:tak
  मसाला:masala डोसा:dosa दोसा:dosa इडली:idli सांभर:sambar सांबर:sambar वड़ा:vada वडा:vada पाव:pav भाजी:bhaji भेल:bhel पूरी:puri पुरी:puri पानी:pani
  बिरयानी:biryani चिकन:chicken मटन:mutton अंडा:egg अंडे:egg पनीर:paneer मछली:fish झींगा:prawn केकड़ा:crab प्याज:onion प्याज़:onion लहसुन:garlic
  बटर:butter दाल:dal मखनी:makhani चावल:rice जीरा:jeera आलू:aloo पराठा:paratha परांठा:paratha छोले:chole भटूरे:bhature नूडल्स:noodles फ्राइड:fried राइस:rice
  गुलाब:gulab जामुन:jamun रसमलाई:rasmalai खिचड़ी:khichdi थाली:thali रोल:roll दूध:dairy मूंगफली:peanut मूँगफली:peanut
  तबियत:tabiyat तबीयत:tabiyat खुजली:khujli उल्टी:ulti गया:gaya गयी:gayi गई:gayi दिया:diya दी:di रहा:raha रही:rahi आ:aa आपका:aapka आपकी:aapki अभी:abhi कितना:kitna कितने:kitne कितनी:kitni देर:der समय:time
  कार्ट:cart दिखाओ:dikhao कहाँ:kahan कहां:kahan कब:kab क्या:kya इसमें:isme यह:ye ये:ye भाई:bhai प्लीज:please प्लीज़:please
`;
const WORDS = new Map(
  HINGLISH.trim()
    .split(/\s+/)
    .map((pair) => pair.normalize("NFKC").split(":") as [string, string]),
);

/** Words we do not know stay as they are, which later marks the message as not fully understood. */
export function readDevanagari(text: string): string {
  return text
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - "०".charCodeAt(0)))
    .replace(/।/g, ".")
    .replace(/[\p{Script=Devanagari}]+/gu, (word) => {
      const allergens = findAllergens(word).join(" ").replace("tree_nut", "treenut");
      return WORDS.get(word) ?? (allergens || word);
    });
}
