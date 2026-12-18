/**
 * NEXORA marketing copy — the single source of truth for every string on the
 * public site, in English and Arabic. Written in plain human language on
 * purpose: no protocol names, no internal module names, no engineering
 * jargon. If a concept can't be explained to a busy dealmaker in one
 * sentence, it doesn't belong on this page.
 *
 * Integrity rules preserved from UX-RESEARCH.md §9:
 * - No fabricated testimonials, logos, traction numbers or user quotes.
 * - Sample UI data stays tagged with the "Sample" label (IllustrativeTag).
 * - Channel statuses are stated honestly (ready / beta / coming soon).
 */

export interface Bi {
  en: string;
  ar: string;
}

export const copy = {
  skipToContent: { en: "Skip to content", ar: "تجاوز إلى المحتوى" },
  navProduct: { en: "Product", ar: "المنتج" },
  navHow: { en: "How it works", ar: "كيف يعمل" },
  navPricing: { en: "Pricing", ar: "الأسعار" },
  navFaq: { en: "FAQ", ar: "الأسئلة الشائعة" },
  navCta: { en: "Open NEXORA", ar: "افتح نيكسورا" },
  navMenu: { en: "Menu", ar: "القائمة" },
  languageSwitch: { en: "Language", ar: "اللغة" },
  themeToDark: { en: "Switch to dark mode", ar: "التبديل إلى الوضع الداكن" },
  themeToLight: { en: "Switch to light mode", ar: "التبديل إلى الوضع الفاتح" },
  navFootnote: { en: "Private beta · Arabic & English", ar: "نسخة تجريبية خاصة · عربي وإنجليزي" },
  heroTitle: { en: "Your next deal is already in your chats.", ar: "صفقتك القادمة موجودة بالفعل في محادثاتك." },
  heroSub: { en: "NEXORA reads the chats you choose and turns them into clear opportunities, ready to act on.", ar: "يقرأ نيكسورا المحادثات التي تختارها ويحوّلها إلى فرص واضحة جاهزة للتحرك." },
  heroCtaPrimary: { en: "Open NEXORA", ar: "افتح نيكسورا" },
  heroCtaSecondary: { en: "See how it works", ar: "شاهد كيف يعمل" },
  visSample: { en: "Sample", ar: "نموذج" },
  featuresEyebrow: { en: "What it does", ar: "ماذا يفعل" },
  featuresTitle: { en: "From a request to a done deal", ar: "من طلب إلى صفقة منجزة" },
  featuresDesc: { en: "NEXORA finds who fits, tells you why, and keeps the deal clean to the end.", ar: "نيكسورا تجد الطرف المناسب، وتشرح السبب، وتبقي الصفقة منظمة حتى النهاية." },
  howTitle: { en: "Start in three steps", ar: "ابدأ في ثلاث خطوات" },
  howDesc: { en: "Setup takes minutes. After that, NEXORA does the busywork.", ar: "الإعداد لا يأخذ سوى دقائق، وبعدها يتولى نيكسورا العمل المكرر." },
  step1Title: { en: "Link", ar: "اربط" },
  step1Copy: { en: "Scan one QR code with your phone. Your WhatsApp connects in seconds.", ar: "امسح رمز QR واحد بهاتفك، فيتصل واتسابك خلال ثوانٍ." },
  step2Title: { en: "Choose", ar: "اختر" },
  step2Copy: { en: "Pick the groups and chats worth watching. Everything else stays untouched.", ar: "اختر المجموعات والمحادثات المهمة، وكل ما عداها يبقى كما هو." },
  step3Title: { en: "Act", ar: "تحرَّك" },
  step3Copy: { en: "Opportunities, matches and summaries reach you organized — you just decide.", ar: "تصل إليك الفرص والمطابقات والملخصات منظمة، وأنت تقرر فقط." },
  pricingTitle: { en: "Private, and by invitation.", ar: "خاص، وبالدعوة." },
  pricingDesc: { en: "NEXORA is a private network, not a public subscription. During the beta, access is free for invited partners.", ar: "نيكسورا شبكة خاصة لا اشتراك عام. وخلال الفترة التجريبية، الوصول مجاني للشركاء المدعوين." },
  tierSolo1: { en: "Capture from WhatsApp, voice notes and documents", ar: "الالتقاط من واتساب والرسائل الصوتية والمستندات" },
  tierSolo3: { en: "Matches with clear reasons", ar: "مطابقات بأسباب واضحة" },
  tierPartner2: { en: "A shared private network for two partners", ar: "شبكة خاصة مشتركة لشريكين" },
  tierPartner3: { en: "Private deal room with a clean commission record", ar: "غرفة صفقات خاصة بسجل عمولات نظيف" },
  faqTitle: { en: "Questions, answered plainly.", ar: "أسئلة، وإجابات مباشرة." },
  faqDesc: { en: "Short, honest answers — the same standard we hold inside the product.", ar: "إجابات قصيرة وصادقة — بنفس المعيار الذي نلتزم به داخل المنتج." },
  ctaTitle: { en: "The next opportunity is one voice note away.", ar: "الفرصة القادمة تبعد رسالة صوتية واحدة." },
  ctaSub: {
    en: "Open the app, link your WhatsApp, and let the conversations do the work.",
    ar: "افتح التطبيق، واربط واتسابك، ودع المحادثات تقوم بالعمل.",
  },
  ctaButton: { en: "Open NEXORA", ar: "افتح نيكسورا" },
  footerTagline: { en: "Connections. Intelligence. Opportunity.", ar: "علاقات. ذكاء. فرص." },
  footerProduct: { en: "Product", ar: "المنتج" },
  footerRequestAccess: { en: "Request access", ar: "اطلب الوصول" },
  footerLegal: { en: "NEXORA · Riyadh", ar: "نيكسورا · الرياض" },
  heroVisualLabel: { en: "Sample list of matched opportunities", ar: "قائمة نموذجية بفرص متطابقة" },
  heroVisualTitle: { en: "Opportunities", ar: "الفرص" },
  heroRow1Title: { en: "Shifa Medical seeks cold storage", ar: "شفاء الطبية تطلب تخزينًا مبردًا" },
  heroRow1Meta: { en: "Matched · Buyer · Jeddah", ar: "متطابقة · مشترٍ · جدة" },
  heroRow1Amount: { en: "SAR 2,200,000", ar: "٢٬٢٠٠٬٠٠٠ ر.س" },
  heroRow2Title: { en: "Wasl offers cold storage", ar: "وصل تعرض تخزينًا مبردًا" },
  heroRow2Meta: { en: "Matched · Seller · Jeddah", ar: "متطابقة · بائع · جدة" },
  heroRow2Amount: { en: "SAR 2,600,000", ar: "٢٬٦٠٠٬٠٠٠ ر.س" },
  heroRow3Title: { en: "Gulf Recycling offers aluminum scrap", ar: "الخليج للتدوير تعرض خردة ألمنيوم" },
  heroRow3Meta: { en: "Open · Seller · Dammam", ar: "مفتوحة · بائع · الدمام" },
  heroRow3Amount: { en: "SAR 1,500,000", ar: "١٬٥٠٠٬٠٠٠ ر.س" },
  flowPlay: { en: "Play", ar: "تشغيل" },
  flowPause: { en: "Pause", ar: "إيقاف مؤقت" },
  pricingPrice: { en: "Free in beta", ar: "مجاني خلال التجربة" },
  pricingTeams: { en: "Larger team? Talk to us", ar: "فريق أكبر؟ تحدث معنا" },
} as const;

/** The partners’ real contact inbox — shared by pricing, final CTA and footer. */
export const ACCESS_MAILTO =
  "mailto:basem@nexora.sa?cc=ibrahem@nexora.sa&subject=NEXORA%20access%20request";

/** Convenience list structures consumed by the section components. */

export interface StepItem {
  title: Bi;
  copy: Bi;
}

export const STEPS: readonly StepItem[] = [
  { title: copy.step1Title, copy: copy.step1Copy },
  { title: copy.step2Title, copy: copy.step2Copy },
  { title: copy.step3Title, copy: copy.step3Copy },
];

/** The one plan: shown as a short checklist in the pricing section. */
export const PRICING_FEATURES: readonly Bi[] = [
  copy.tierSolo1,
  copy.tierSolo3,
  copy.tierPartner2,
  copy.tierPartner3,
];

/** Feature flow: four steps and the coded mini screens beside them. */
export const FLOW = {
  steps: [
    { title: { en: "Add a request in seconds", ar: "أضف طلبًا في ثوانٍ" }, copy: { en: "Three fields. Shared with your partner by default.", ar: "ثلاثة حقول فقط. مشترك مع شريكك تلقائيًا." } },
    { title: { en: "See who fits, and why", ar: "اعرف من يناسب، ولماذا" }, copy: { en: "Every match shows its reasons. No black box.", ar: "كل تطابق يعرض أسبابه. بلا غموض." } },
    { title: { en: "Reach out in one tap", ar: "تواصل بضغطة واحدة" }, copy: { en: "A ready WhatsApp message, then mark the answer.", ar: "رسالة واتساب جاهزة، ثم سجّل الرد." } },
    { title: { en: "Close and split the fee", ar: "أغلق واقسم العمولة" }, copy: { en: "One sheet records the fee and each partner’s share.", ar: "نموذج واحد يسجل العمولة وحصة كل شريك." } },
  ],
  screens: {
    reqTitle: { en: "New request", ar: "طلب جديد" },
    reqState: { en: "Shared", ar: "مشترك" },
    reqNeed: { en: "What do they need?", ar: "ما المطلوب؟" },
    reqNeedValue: { en: "Refrigerated warehouse, Jeddah", ar: "مستودع مبرد في جدة" },
    reqWho: { en: "Who asked?", ar: "من الطالب؟" },
    reqSave: { en: "Save request", ar: "احفظ الطلب" },
    budget: { en: "Budget", ar: "الميزانية" },
    amount: { en: "SAR 800,000", ar: "٨٠٠٬٠٠٠ ر.س" },
    buyer: { en: "Shifa Medical Group", ar: "مجموعة شفاء الطبية" },
    buyerInitials: { en: "SM", ar: "ش م" },
    buyerNote: { en: "Needs a refrigerated warehouse", ar: "تحتاج مستودعًا مبردًا" },
    seller: { en: "Wasl Cold Storage", ar: "وصل للتخزين المبرد" },
    sellerInitials: { en: "WC", ar: "وص" },
    sellerNote: { en: "Offers warehouses in Jeddah", ar: "تعرض مستودعات في جدة" },
    matchTitle: { en: "Strong match", ar: "تطابق قوي" },
    matchState: { en: "7 of 7 reasons", ar: "٧ من ٧ أسباب" },
    matchScore: { en: "100", ar: "١٠٠" },
    matchWhy: { en: "Why they fit", ar: "لماذا يتطابقان" },
    why1: { en: "Same category", ar: "نفس الفئة" },
    why2: { en: "Budget fits", ar: "الميزانية مناسبة" },
    why3: { en: "Same city", ar: "نفس المدينة" },
    notNow: { en: "Not now", ar: "ليس الآن" },
    accept: { en: "Accept", ar: "اقبل" },
    waTitle: { en: "WhatsApp message", ar: "رسالة واتساب" },
    waState: { en: "Sent", ar: "أُرسلت" },
    waText: { en: "Hello — I have a buyer for your Jeddah warehouse. Interested?", ar: "مرحبًا — لدي مشترٍ لمستودعكم في جدة. هل يهمكم؟" },
    waTime: { en: "9:41", ar: "٩:٤١" },
    waYes: { en: "Interested", ar: "مهتم" },
    waNo: { en: "Not interested", ar: "غير مهتم" },
    doneTitle: { en: "Deal done", ar: "تمت الصفقة" },
    doneState: { en: "Won", ar: "ناجحة" },
    doneFee: { en: "Fee earned", ar: "العمولة المكتسبة" },
    doneTotal: { en: "SAR 48,000", ar: "٤٨٬٠٠٠ ر.س" },
    doneA: { en: "Ibrahem · 60%", ar: "إبراهيم · ٦٠٪" },
    doneAAmount: { en: "SAR 28,800", ar: "٢٨٬٨٠٠ ر.س" },
    doneB: { en: "Basem · 40%", ar: "باسم · ٤٠٪" },
    doneBAmount: { en: "SAR 19,200", ar: "١٩٬٢٠٠ ر.س" },
  },
} as const;

export interface FaqEntry {
  question: Bi;
  answer: Bi;
}

export const FAQ: readonly FaqEntry[] = [
  {
    question: { en: "Is my data private?", ar: "هل بياناتي خاصة؟" },
    answer: {
      en: "Yes. NEXORA runs as your own private system. What’s between you and your partner stays between you.",
      ar: "نعم. يعمل نيكسورا كنظام خاص بك، وما بينك وبين شريكك يبقى بينكما.",
    },
  },
  {
    question: { en: "How does WhatsApp linking work?", ar: "كيف يتم ربط واتساب؟" },
    answer: {
      en: "You scan a QR code once, like linking WhatsApp to a new phone. Only the chats you choose are read — everything else is untouched. An official enterprise connection is on the way.",
      ar: "تمسح رمز QR مرة واحدة، تمامًا كربط واتساب بهاتف جديد. تُقرأ فقط المحادثات التي تختارها، وكل ما عداها لا يُمس. والمسار الرسمي للمؤسسات قادم قريبًا.",
    },
  },
  {
    question: { en: "Do voice notes really work?", ar: "هل الرسائل الصوتية تعمل فعلًا؟" },
    answer: {
      en: "Yes — Arabic and English. A voice note becomes text, then an organized opportunity, and the original audio is always kept.",
      ar: "نعم، بالعربية والإنجليزية. تتحول الرسالة إلى نص ثم إلى فرصة منظمة، ويبقى الصوت الأصلي محفوظًا دائمًا.",
    },
  },
  {
    question: { en: "Is Arabic really first-class?", ar: "هل العربية مدعومة فعلًا؟" },
    answer: {
      en: "Yes. The whole experience was built right-to-left from day one — not translated afterwards.",
      ar: "نعم. التجربة كلها بُنيت من اليمين إلى اليسار منذ اليوم الأول، ولم تُترجم لاحقًا.",
    },
  },
  {
    question: { en: "Can I trust what the AI says?", ar: "هل أثق بما يقوله الذكاء الاصطناعي؟" },
    answer: {
      en: "Nothing the AI extracts becomes a fact on its own. You review and confirm — and every item keeps a link to its source.",
      ar: "لا شيء يستخرجه الذكاء الاصطناعي يصبح حقيقة من تلقاء نفسه. أنت تراجع وتؤكد، وكل عنصر يحتفظ برابط لمصدره.",
    },
  },
  {
    question: { en: "Who is NEXORA for?", ar: "لمن صُمم نيكسورا؟" },
    answer: {
      en: "For people whose best opportunities come through relationships — and whose relationships live on WhatsApp.",
      ar: "للأشخاص الذين تأتيهم أفضل فرصهم عبر العلاقات، وعلاقاتهم تعيش على واتساب.",
    },
  },
];
