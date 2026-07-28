import type { Locale } from ".";

type LocalText = Record<Locale, string>;

export type DuroodEntry = {
  id: string;
  slug: string;
  title: LocalText;
  summary: LocalText;
  arabic: string;
  transliteration: string;
  meaning: LocalText;
  minutes: number;
  reviewed: boolean;
  audioUrl?: string;
};

export const duroods: DuroodEntry[] = [
  {
    id: "durood-ibrahim",
    slug: "durood-ibrahim",
    title: {
      en: "Durood Ibrahim",
      ur: "درودِ ابراہیمی",
      ar: "الصلاة الإبراهيمية",
      hi: "दुरूद-ए-इब्राहीम",
    },
    summary: {
      en: "The well-known salawat recited in the final sitting of prayer.",
      ur: "نماز کے آخری قعدے میں پڑھی جانے والی معروف صلوٰۃ۔",
      ar: "الصلاة المشهورة التي تُقرأ في التشهد الأخير.",
      hi: "नमाज़ के आख़िरी क़ायदे में पढ़ी जाने वाली मशहूर सलवात।",
    },
    arabic:
      "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ، اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ إِنَّكَ حَمِيدٌ مَجِيدٌ",
    transliteration:
      "Allahumma salli ‘ala Muhammadin wa ‘ala ali Muhammadin kama sallaita ‘ala Ibrahima wa ‘ala ali Ibrahima innaka Hamidum Majid. Allahumma barik ‘ala Muhammadin wa ‘ala ali Muhammadin kama barakta ‘ala Ibrahima wa ‘ala ali Ibrahima innaka Hamidum Majid.",
    meaning: {
      en: "O Allah, send grace and blessings upon Muhammad and the family of Muhammad, as You sent grace and blessings upon Ibrahim and the family of Ibrahim. Surely You are Praiseworthy, Glorious.",
      ur: "اے اللہ! محمد ﷺ اور آلِ محمد پر رحمت و برکت نازل فرما، جیسے تو نے ابراہیم اور آلِ ابراہیم پر نازل فرمائی۔ بے شک تو قابلِ حمد، بزرگی والا ہے۔",
      ar: "اللهم أنزل صلاتك وبركتك على محمد وآل محمد كما أنزلتها على إبراهيم وآل إبراهيم، إنك حميد مجيد.",
      hi: "ऐ अल्लाह! मुहम्मद ﷺ और आले मुहम्मद पर रहमत और बरकत नाज़िल फ़रमा, जैसे तूने इब्राहीम और आले इब्राहीम पर नाज़िल फ़रमाई। बेशक तू क़ाबिले-हम्द, बुज़ुर्गी वाला है।",
    },
    minutes: 2,
    reviewed: false,
  },
  {
    id: "short-salawat",
    slug: "short-salawat",
    title: {
      en: "Short Salawat",
      ur: "مختصر درود",
      ar: "صلاة قصيرة",
      hi: "मुख़्तसर दुरूद",
    },
    summary: {
      en: "A concise salawat for a calm, repeatable recitation.",
      ur: "آسانی سے بار بار پڑھنے کے لیے مختصر صلوٰۃ۔",
      ar: "صيغة موجزة للصلاة والسلام بتؤدة وتكرار.",
      hi: "इत्मीनान से बार-बार पढ़ने के लिए छोटा सलवात।",
    },
    arabic: "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ",
    transliteration: "Allahumma salli wa sallim ‘ala nabiyyina Muhammad.",
    meaning: {
      en: "O Allah, send Your grace and peace upon our Prophet Muhammad.",
      ur: "اے اللہ! ہمارے نبی محمد ﷺ پر رحمت اور سلام نازل فرما۔",
      ar: "اللهم أنزل صلاتك وسلامك على نبينا محمد.",
      hi: "ऐ अल्लाह! हमारे नबी मुहम्मद ﷺ पर रहमत और सलाम नाज़िल फ़रमा।",
    },
    minutes: 1,
    reviewed: false,
  },
];

export function findDurood(slug: string) {
  return duroods.find((durood) => durood.slug === slug);
}
