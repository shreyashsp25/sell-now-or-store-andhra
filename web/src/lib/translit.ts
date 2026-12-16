// Crop names as farmers type Telugu in English letters ("vari", "verusenaga"), for search and the question box.
export const ROMAN: Record<string, string[]> = {
  Paddy: ["vari", "vadlu", "dhanyam", "dhaanyam"], Rice: ["biyyam"], Maize: ["mokkajonna", "makka"], Jowar: ["jonna", "jonnalu"],
  "Bengal Gram": ["senagalu", "shanagalu", "chana"], "Black Gram": ["minumulu", "urad", "minnulu"], "Red Gram": ["kandulu", "kandi", "toor", "tur"],
  Groundnut: ["verusenaga", "verusanaga", "palli", "pallilu"], Sunflower: ["poddutirugudu", "podduthirugudu"], "Castor Seed": ["amudam", "aamudam"],
  Cotton: ["patti", "pathi", "kapas"], Turmeric: ["pasupu", "haldi"], "Dry Chillies": ["endumirchi", "endu mirapa", "mirapakaya", "mirchi", "mirapa"],
  Ajwain: ["vamu", "vaamu"], Jaggery: ["bellam"], Onion: ["ullipaya", "ulli", "ullipayalu", "nirulli"], Potato: ["bangaladumpa", "alu", "aloo"],
  Tomato: ["tamata", "tamota", "tomoto"], Brinjal: ["vankaya", "vankayalu"], "Green Chilli": ["pachimirchi", "pachi mirapa", "pachimirapa"],
  "Ridge Gourd": ["beerakaya", "birakaya"], "Cluster Beans": ["goruchikkudu"], Lemon: ["nimmakaya", "nimma"], Bajra: ["sajjalu", "sajja"],
  Cashew: ["jeedi", "jeedipappu", "jidi"], Papaya: ["boppayi", "boppaya"], Tamarind: ["chintapandu", "chinthapandu"], Coconut: ["kobbarikaya", "kobbari"],
  "Green Gram": ["pesalu", "pesarlu", "moong"], Ragi: ["ragulu"], "Raw Banana": ["aratikaya"], Sesame: ["nuvvulu", "til"], Banana: ["aratipandu", "aratipandlu"],
  "Dry Ginger": ["sonti", "shonti"], "Foxtail Millet": ["korralu"], Mango: ["mamidi", "mamidikaya"], Millets: ["chirudhanyalu", "siridhanyalu"],
  "Paddy (Fine)": ["sannavadlu", "sannalu"], "Red Chilli": ["erramirchi", "erra mirapa"], "Sweet Lime": ["battayi", "bathayi"], "Groundnut Kernels": ["pallipappu", "verusenagapappu"],
};
export const squash = (s: string) => s.toLowerCase().replace(/[^a-z\u0c00-\u0c7f]/g, "");
/** True when what the farmer typed matches the crop by English name, Telugu name or Telugu in English letters. */
export function cropMatches(q: string, name: string, te: string): boolean {
  const n = squash(q);
  if (!n) return true;
  return squash(name).includes(n) || te.replace(/\s/g, "").includes(q.replace(/\s/g, "")) || (ROMAN[name] ?? []).some((r) => squash(r).startsWith(n) || (n.length >= 4 && squash(r).includes(n)));
}
