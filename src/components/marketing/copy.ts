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
  // ---------- Navigation ----------
  skipToContent: { en: "Skip to content", ar: "تجاوز إلى المحتوى" },
  navProduct: { en: "Product", ar: "المنتج" },
  navHow: { en: "How it works", ar: "كيف يعمل" },
  navChannels: { en: "Channels", ar: "القنوات" },
  navPricing: { en: "Pricing", ar: "الأسعار" },
  navFaq: { en: "FAQ", ar: "الأسئلة الشائعة" },
  navCta: { en: "Open NEXORA", ar: "افتح نيكسورا" },
  navMenu: { en: "Menu", ar: "القائمة" },
  languageSwitch: { en: "Language", ar: "اللغة" },
  themeToDark: { en: "Switch to dark mode", ar: "التبديل إلى الوضع الداكن" },
  themeToLight: { en: "Switch to light mode", ar: "التبديل إلى الوضع الفاتح" },
  navFootnote: { en: "Private beta · Arabic & English", ar: "نسخة تجريبية خاصة · عربي وإنجليزي" },

  // ---------- Hero ----------
  // Grounded in existing copy: pricingDesc ("runs as a private network") + ctaNote ("Riyadh").
  heroChip: { en: "Private business network · Riyadh", ar: "شبكة أعمال خاصة · الرياض" },
  heroTitle: { en: "Your next deal is already in your chats.", ar: "صفقتك القادمة موجودة بالفعل في محادثاتك." },
  // The one dressed word in the display headline — tinted italic in English,
  // tinted but never slanted in Arabic (fake italics break the script).
  heroTitleAccent: { en: "already", ar: "بالفعل" },
  heroSub: {
    en: "NEXORA listens to the WhatsApp groups, voice notes and documents you choose — and quietly turns them into clear opportunities, ready to act on.",
    ar: "نيكسورا يصغي إلى مجموعات واتساب والرسائل الصوتية والمستندات التي تختارها، ويحوّلها بهدوء إلى فرص واضحة جاهزة للتحرك.",
  },
  heroCtaPrimary: { en: "Open NEXORA", ar: "افتح نيكسورا" },
  heroCtaSecondary: { en: "See how it works", ar: "شاهد كيف يعمل" },

  trustPrivacy: { en: "You choose what we read", ar: "تختار أنت ما نقرأ" },
  trustControl: { en: "Nothing is shared without you", ar: "لا شيء يُشارك دون علمك" },
  trustLanguages: { en: "Arabic & English", ar: "عربي وإنجليزي" },

  // Hero visual — chat card
  visSample: { en: "Sample", ar: "نموذج" },
  visChatTitle: { en: "WhatsApp · Partners group", ar: "واتساب · مجموعة الشركاء" },
  visChatGroup: { en: "Partners · Riyadh", ar: "الشركاء · الرياض" },
  visVoiceLabel: { en: "Voice note", ar: "رسالة صوتية" },
  visVoiceTime: { en: "0:42", ar: "٠:٤٢" },
  visTranscript: {
    en: "“I have a serious buyer for industrial equipment in Riyadh. His budget is around SAR 800,000 and he wants to close this quarter.”",
    ar: "«عندي مشترٍ جاد لمعدات صناعية في الرياض، ميزانيته حوالي 800 ألف ريال، ويريد إتمام الصفقة هذا الربع.»",
  },
  aiUnderstood: { en: "Understood automatically", ar: "فُهمت تلقائيًا" },
  youConfirmed: { en: "You confirmed", ar: "أكدتَها أنت" },

  // Hero visual — opportunity card
  visOppTitle: { en: "New opportunity", ar: "فرصة جديدة" },
  visOppName: { en: "Industrial equipment · Riyadh", ar: "معدات صناعية · الرياض" },
  visBudget: { en: "Budget", ar: "الميزانية" },
  visBudgetValue: { en: "SAR 800,000", ar: "800,000 ريال" },
  visTiming: { en: "Timing", ar: "التوقيت" },
  visTimingValue: { en: "This quarter", ar: "هذا الربع" },
  visMatchBadge: { en: "92%", ar: "٩٢٪" },
  visMatchLine: { en: "A matching seller · Jeddah", ar: "بائع مطابق · جدة" },
  visMatchWhy: { en: "Same field, similar budget, same city", ar: "نفس المجال، وميزانية متقاربة، ونفس المدينة" },
  visConfirmChip: { en: "You confirm first", ar: "تأكيدك أولًا" },

  // ---------- Channels marquee (slim strip between hero and features) ----------
  // The inputs NEXORA really listens on (grounded in tileCaptureCopy and the
  // Showcase #channels strip) plus one honest "more soon" — nothing invented.
  marqueeLabel: { en: "Works with", ar: "يعمل مع" },
  mqWhatsapp: { en: "WhatsApp", ar: "واتساب" },
  mqTelegram: { en: "Telegram", ar: "تيليجرام" },
  mqVoice: { en: "Voice notes", ar: "الرسائل الصوتية" },
  mqDocs: { en: "Documents", ar: "المستندات" },
  mqEmail: { en: "Email", ar: "البريد الإلكتروني" },
  mqShots: { en: "Screenshots", ar: "لقطات الشاشة" },
  mqLinks: { en: "Links", ar: "الروابط" },
  mqMore: { en: "More soon", ar: "المزيد قريبًا" },

  // ---------- Principles strip ----------
  principlePrivacyTitle: { en: "Private by design", ar: "خاص بطبيعته" },
  principlePrivacyLine: { en: "Your data stays yours. Nothing leaves your system.", ar: "بياناتك تبقى لك، ولا شيء يخرج من نظامك." },
  principleControlTitle: { en: "You stay in control", ar: "أنت من يقرر" },
  principleControlLine: { en: "You pick the chats. You confirm the facts. Nothing moves without you.", ar: "تختار أنت المحادثات، وتؤكد أنت الحقائق، ولا شيء يتحرك دونك." },
  principleLangTitle: { en: "Speaks Arabic & English", ar: "يتحدث العربية والإنجليزية" },
  principleLangLine: { en: "A true right-to-left experience, built in from day one.", ar: "تجربة عربية كاملة من اليمين إلى اليسار، مبنية من الأساس." },
  principleEasyTitle: { en: "Zero busywork", ar: "لا عمل مكرر" },
  principleEasyLine: { en: "No copy-paste, no re-typing. Conversations organize themselves.", ar: "لا نسخ ولا لصق ولا إعادة كتابة. المحادثات تُنظَّم من تلقاء نفسها." },

  // ---------- Features bento ----------
  featuresEyebrow: { en: "What NEXORA does", ar: "ماذا يفعل نيكسورا" },
  featuresTitle: { en: "From a chat message to a done deal.", ar: "من رسالة عابرة إلى صفقة مكتملة." },
  featuresDesc: { en: "Everything between those two points happens on its own.", ar: "كل ما بينهما يحدث تلقائيًا." },

  tileCaptureTitle: { en: "It listens where you already talk", ar: "يصغي حيث تجري محادثاتك" },
  tileCaptureCopy: {
    en: "WhatsApp groups, Telegram, voice notes, documents, email — pick any of them and the important pieces land in one inbox.",
    ar: "مجموعات واتساب وتيليجرام والرسائل الصوتية والمستندات والبريد — اختر ما تريد، فتصل الأجزاء المهمة إلى صندوق وارد واحد.",
  },
  chipWhatsapp: { en: "WhatsApp", ar: "واتساب" },
  chipTelegram: { en: "Telegram", ar: "تيليجرام" },
  chipVoice: { en: "Voice notes", ar: "رسائل صوتية" },
  chipDocs: { en: "Documents", ar: "مستندات" },
  chipEmail: { en: "Email", ar: "بريد" },

  tileUnderstandTitle: { en: "It understands", ar: "يفهم المحتوى" },
  tileUnderstandCopy: {
    en: "Voice notes become text. Images become details. Long threads become short summaries.",
    ar: "الرسائل الصوتية تصير نصًا، والصور تصير تفاصيل، والمحادثات الطويلة تصير ملخصًا قصيرًا.",
  },

  tileMatchTitle: { en: "It finds the fit", ar: "يجد التوافق" },
  tileMatchCopy: {
    en: "When one person needs what another offers, NEXORA connects the two — and tells you why.",
    ar: "عندما يحتاج أحدهم ما يقدمه آخر، يصل نيكسورا بينهما — ويخبرك لماذا.",
  },
  tileMatchBuyer: { en: "Buyer · Riyadh", ar: "مشترٍ · الرياض" },
  tileMatchSeller: { en: "Seller · Jeddah", ar: "بائع · جدة" },
  tileMatchWhy: { en: "Why? Same field · budgets align · same country", ar: "لماذا؟ نفس المجال · ميزانيتان متقاربتان · نفس الدولة" },

  tileDealsTitle: { en: "Deals stay organized to the end", ar: "الصفقات تبقى منظمة حتى النهاية" },
  tileDealsCopy: {
    en: "Who agreed to what, how much was earned, what was paid — kept in one clean record nobody can quietly change.",
    ar: "من اتفق على ماذا، وكم تم كسبه، وكم دُفع — كل ذلك في سجل واحد نظيف لا يمكن لأحد أن يغيّره بصمت.",
  },
  ledgerAgreed: { en: "Agreed", ar: "متفق عليه" },
  ledgerAgreedNote: { en: "Commission confirmed by both partners", ar: "العمولة متفق عليها بين الشريكين" },
  ledgerEarned: { en: "Earned", ar: "مكتسب" },
  ledgerEarnedNote: { en: "Deal signed", ar: "تم توقيع الصفقة" },
  ledgerPaid: { en: "Paid", ar: "مدفوع" },
  ledgerPaidNote: { en: "First payment received", ar: "استلام الدفعة الأولى" },
  ledgerAmount1: { en: "SAR 48,000", ar: "48,000 ريال" },
  ledgerAmount2: { en: "SAR 48,000", ar: "48,000 ريال" },
  ledgerAmount3: { en: "SAR 16,000", ar: "16,000 ريال" },

  tileAskTitle: { en: "Ask your network anything", ar: "اسأل شبكتك أي شيء" },
  tileAskCopy: {
    en: "“Who can introduce me to this company?” — get an answer drawn only from your own conversations.",
    ar: "«من يعرّفني بشركة كذا؟» — جواب مأخوذ من محادثاتك أنت فقط.",
  },
  tileAskQ: { en: "Who can introduce me to Tamkeen Metals?", ar: "من يمكنه تعريفي بشركة تمكين للمعادن؟" },
  tileAskA: { en: "Fahad can — you met him at last month’s forum.", ar: "فهد يستطيع — قابلته في ملتقى الشهر الماضي." },

  tileArabicTitle: { en: "Built Arabic-first", ar: "مبني للعربية أولًا" },
  tileArabicCopy: {
    en: "Not translated afterwards. The whole experience runs right-to-left, natively.",
    ar: "ليس ترجمة أُضيفت لاحقًا. التجربة كلها تعمل من اليمين إلى اليسار أصلًا.",
  },
  tileArabicCardA: { en: "Deal room", ar: "غرفة الصفقات" },
  tileArabicCardB: { en: "Open opportunities", ar: "فرص مفتوحة" },
  tileArabicPrivate: { en: "Private", ar: "خاص" },

  // ---------- How it works ----------
  howEyebrow: { en: "How it works", ar: "كيف يعمل" },
  howTitle: { en: "Three steps. Then it runs itself.", ar: "ثلاث خطوات، ثم يعمل وحده." },
  howDesc: { en: "Setup takes minutes. After that, NEXORA quietly does the busywork.", ar: "الإعداد لا يأخذ سوى دقائق، وبعدها يتولى نيكسورا العمل المكرر بهدوء." },
  step1Title: { en: "Link", ar: "اربط" },
  step1Copy: { en: "Scan one QR code with your phone. Your WhatsApp connects in seconds.", ar: "امسح رمز QR واحد بهاتفك، فيتصل واتسابك خلال ثوانٍ." },
  step2Title: { en: "Choose", ar: "اختر" },
  step2Copy: { en: "Pick the groups and chats worth watching. Everything else stays untouched.", ar: "اختر المجموعات والمحادثات المهمة، وكل ما عداها يبقى كما هو." },
  step3Title: { en: "Act", ar: "تحرَّك" },
  step3Copy: { en: "Opportunities, matches and summaries reach you organized — you just decide.", ar: "تصل إليك الفرص والمطابقات والملخصات منظمة، وأنت تقرر فقط." },

  // ---------- Showcase ----------
  showcaseEyebrow: { en: "Inside the app", ar: "داخل التطبيق" },
  showcaseTitle: { en: "A voice note at midnight. A clear opportunity by morning.", ar: "رسالة صوتية في منتصف الليل، وفرصة واضحة في الصباح." },
  showcaseDesc: { en: "This is the whole journey — nothing gets re-typed, nothing gets lost.", ar: "هذه هي الرحلة كاملة — لا إعادة كتابة، ولا شيء يضيع." },
  showcaseCardATitle: { en: "What arrives", ar: "ما يصلك" },
  showcaseCardADesc: { en: "A voice note from a partners’ group — kept exactly as it was sent.", ar: "رسالة صوتية من مجموعة الشركاء — محفوظة كما أُرسلت تمامًا." },
  showcaseCardBTitle: { en: "What you get", ar: "ما تحصل عليه" },
  showcaseCardBDesc: { en: "One card with everything you need to move.", ar: "بطاقة واحدة فيها كل ما تحتاجه للتحرك." },
  showcaseNote: { en: "You confirm before anything becomes a fact.", ar: "تؤكد أنت قبل أن يصبح أي شيء حقيقة." },

  // ---------- Channels (inputs strip inside the Showcase section) ----------
  // The standalone Integrations section was merged into Showcase; these keys
  // now drive the compact #channels strip at the end of that section.
  channelsTitle: { en: "Works where your network already is.", ar: "يعمل حيث تكون شبكتك الآن." },
  channelsDesc: { en: "Connect once. From then on, the right pieces find you.", ar: "اربط مرة واحدة، وبعدها يصلك المهم من تلقاء نفسه." },
  statusReady: { en: "Ready", ar: "جاهز" },
  statusBeta: { en: "Beta", ar: "تجريبي" },
  statusSoon: { en: "Coming soon", ar: "قريبًا" },
  chWhatsappName: { en: "WhatsApp", ar: "واتساب" },
  chWhatsappLine: { en: "Scan a QR code and it’s connected — the groups you choose flow in.", ar: "امسح رمز QR فيتصل حسابك، وتصل المجموعات التي تختارها." },
  chTelegramName: { en: "Telegram", ar: "تيليجرام" },
  chTelegramLine: { en: "Add a bot to any group and its messages arrive here.", ar: "أضف بوتًا إلى أي مجموعة فتصل رسائلها هنا." },
  chVoiceName: { en: "Voice notes", ar: "الرسائل الصوتية" },
  chVoiceLine: { en: "Arabic or English — turned into text automatically.", ar: "عربية أو إنجليزية — تتحول إلى نص تلقائيًا." },
  chDocsName: { en: "Documents", ar: "المستندات" },
  chDocsLine: { en: "PDF and Word files, read and remembered.", ar: "ملفات PDF وWord — تُقرأ وتُحفظ." },
  chEmailName: { en: "Email", ar: "البريد" },
  chEmailLine: { en: "Forward any email and it lands in the same inbox.", ar: "حوّل أي بريد فيصل إلى الصندوق نفسه." },
  chCloudName: { en: "Official WhatsApp API", ar: "واتساب الرسمي للمؤسسات" },
  chCloudLine: { en: "The enterprise-grade path for larger teams.", ar: "المسار المؤسسي الرسمي للفرق الأكبر." },

  // ---------- Who it's for ----------
  operatorsEyebrow: { en: "Who it’s for", ar: "لمن صُمم" },
  operatorsTitle: { en: "Built by a builder and a dealmaker.", ar: "صُمم على يد تقني وصانع علاقات." },
  operatorsDesc: {
    en: "One builds the machine. One owns the relationships. NEXORA is where they meet.",
    ar: "أحدهما يبني النظام والآخر يملك العلاقات — ونيكسورا هو المكان الذي يلتقيان فيه.",
  },
  opDealmakerTitle: { en: "For the dealmaker", ar: "لصانع العلاقات" },
  opDealmakerTagline: { en: "Your network lives on WhatsApp — keep it that way.", ar: "شبكتك تعيش على واتساب — أبقها كما هي." },
  opDealmaker1: { en: "Your WhatsApp keeps working exactly as it does today.", ar: "واتسابك يستمر بالعمل كما هو تمامًا اليوم." },
  opDealmaker2: { en: "Voice notes? Just send them — they become organized facts.", ar: "الرسائل الصوتية؟ أرسلها فقط، فتصير معلومات منظمة." },
  opDealmaker3: { en: "Group noise becomes a short, useful summary.", ar: "ضجيج المجموعات يصير ملخصًا قصيرًا ومفيدًا." },
  opDealmaker4: { en: "No forms, no data entry, nothing new to learn.", ar: "لا نماذج ولا إدخال بيانات ولا شيء جديد تتعلمه." },
  opBuilderTitle: { en: "For the builder", ar: "للتقني" },
  opBuilderTagline: { en: "No black boxes. Everything checkable, everything traceable.", ar: "لا صناديق سوداء. كل شيء قابل للتحقق والتتبع." },
  opBuilder1: { en: "Every fact points to its source — check anything in one tap.", ar: "كل معلومة تشير إلى مصدرها — تحقق من أي شيء بلمسة واحدة." },
  opBuilder2: { en: "AI suggestions stay clearly separated from confirmed facts.", ar: "اقتراحات الذكاء الاصطناعي تبقى مفصولة بوضوح عن الحقائق المؤكدة." },
  opBuilder3: { en: "Deals carry a clean record from agreement to payment.", ar: "كل صفقة تحمل سجلًا نظيفًا من الاتفاق إلى الدفع." },
  opBuilder4: { en: "Ask in plain language; get answers from your own data.", ar: "اسأل بلغتك اليومية، ويجيبك النظام من بياناتك أنت." },

  // ---------- Day flow ----------
  dayEyebrow: { en: "A day with NEXORA", ar: "يوم مع نيكسورا" },
  dayTitle: { en: "What your morning looks like.", ar: "كيف يبدو صباحك." },
  dayDesc: { en: "No dashboards to babysit. The work finds you.", ar: "لا شاشات تتابعها — العمل يأتي إليك." },
  daySample: { en: "Sample day", ar: "يوم نموذجي" },
  day1: { en: "A voice note lands from the partners’ group.", ar: "تصل رسالة صوتية من مجموعة الشركاء." },
  day2: { en: "Understood, structured, and waiting in your inbox.", ar: "فُهمت ونُظمت، وتنتظرك في صندوق الوارد." },
  day3: { en: "A match: someone in Jeddah offers exactly that.", ar: "مطابقة: أحدهم في جدة يقدم الشيء نفسه." },
  day4: { en: "You approve. The deal — and its commission — are on record.", ar: "توافق، فتُسجَّل الصفقة وعمولتها على الفور." },

  // ---------- Capability stats ----------
  // Same facts as before, now bilingual. Every figure is verifiable in the
  // repository (capture channels, product modules, matching criteria,
  // introduction-path hops, release gates) — presentation only, no claims.
  statsEyebrow: { en: "What’s inside", ar: "ما بداخل النظام" },
  statsTitle: { en: "Capability, stated plainly.", ar: "قدرات النظام، بوضوح." },
  statsDesc: {
    en: "No traction numbers, no customer logos — none exist and none are claimed. These are facts of the system as it ships today.",
    ar: "لا أرقام نموّ ولا شعارات عملاء — لا شيء منها موجود، ولا نزعم وجوده. هذه حقائق النظام كما يعمل اليوم.",
  },
  statChannelsLabel: { en: "Capture channels", ar: "قنوات الالتقاط" },
  statChannelsNote: { en: "Manual, WhatsApp, voice, email, document.", ar: "يدوي، وواتساب، وصوتي، وبريد، ومستندات." },
  statModulesLabel: { en: "Product modules", ar: "وحدات المنتج" },
  statModulesNote: { en: "Command Center through Settings — all implemented.", ar: "من مركز القيادة إلى الإعدادات — كلها مُنفَّذة." },
  statCriteriaLabel: { en: "Matching criteria", ar: "معايير المطابقة" },
  statCriteriaNote: { en: "Weighted, deterministic, fully explainable.", ar: "مرجّحة، وحتمية، وقابلة للتفسير بالكامل." },
  statHopsLabel: { en: "Hops to an introduction", ar: "خطوات حتى التعريف" },
  statHopsNote: { en: "Who can introduce me — found, not guessed.", ar: "من يمكنه تعريفي — يُكتشف، ولا يُخمَّن." },
  statGatesLabel: { en: "Release gates", ar: "بوابات الإصدار" },
  statGatesNote: { en: "Mandatory, machine-run, human-approved.", ar: "إلزامية، وتُشغَّل آليًا، ويُعتمدها الإنسان." },

  // ---------- Pricing ----------
  pricingEyebrow: { en: "Pricing", ar: "الأسعار" },
  pricingTitle: { en: "Private, and by invitation.", ar: "خاص، وبالدعوة." },
  pricingDesc: {
    en: "NEXORA runs as a private network, not a public subscription. While in beta, access is free for invited partners.",
    ar: "يعمل نيكسورا كشبكة خاصة لا كاشتراك عام. وخلال الفترة التجريبية، الوصول مجاني للشركاء المدعوين.",
  },
  pricingRecommended: { en: "Recommended", ar: "الأنسب" },
  pricingFootnote: { en: "Riyadh · private deployment", ar: "الرياض · نشر خاص" },
  tierSoloName: { en: "Solo", ar: "فردي" },
  tierSoloDesc: { en: "For one person running their own network.", ar: "لشخص واحد يدير شبكته بنفسه." },
  tierSoloPrice: { en: "Free in beta", ar: "مجاني خلال التجربة" },
  tierSolo1: { en: "Capture from WhatsApp, voice notes and documents", ar: "الالتقاط من واتساب والرسائل الصوتية والمستندات" },
  tierSolo2: { en: "Organized inbox and opportunities", ar: "صندوق وارد وفرص منظمة" },
  tierSolo3: { en: "Matches with clear reasons", ar: "مطابقات بأسباب واضحة" },
  tierSolo4: { en: "Ask-your-network assistant", ar: "مساعد يجيبك من شبكتك" },
  tierPartnerName: { en: "Partnership", ar: "شراكة" },
  tierPartnerDesc: { en: "Two partners, one shared private network.", ar: "شريكان، وشبكة خاصة مشتركة." },
  tierPartnerPrice: { en: "Free in beta", ar: "مجاني خلال التجربة" },
  tierPartner1: { en: "Everything in Solo", ar: "كل ما في الخطة الفردية" },
  tierPartner2: { en: "A shared private network for two partners", ar: "شبكة خاصة مشتركة لشريكين" },
  tierPartner3: { en: "Private deal room with a clean commission record", ar: "غرفة صفقات خاصة بسجل عمولات نظيف" },
  tierPartner4: { en: "Introductions through people you both know", ar: "تعريفات عبر أشخاص تعرفونهم معًا" },
  tierOrgName: { en: "Organization", ar: "مؤسسة" },
  tierOrgDesc: { en: "Larger teams, on the official WhatsApp path.", ar: "فرق أكبر، عبر المسار الرسمي لواتساب." },
  tierOrgPrice: { en: "Talk to us", ar: "تحدث معنا" },
  tierOrg1: { en: "Everything in Partnership", ar: "كل ما في خطة الشراكة" },
  tierOrg2: { en: "Official WhatsApp connection for larger teams", ar: "ربط واتساب رسمي للفرق الأكبر" },
  tierOrg3: { en: "Onboarding and priority support", ar: "تجهيز وأولوية في الدعم" },

  // ---------- FAQ ----------
  faqEyebrow: { en: "FAQ", ar: "الأسئلة الشائعة" },
  faqTitle: { en: "Questions, answered plainly.", ar: "أسئلة، وإجابات مباشرة." },
  faqDesc: { en: "Short, honest answers — the same standard we hold inside the product.", ar: "إجابات قصيرة وصادقة — بنفس المعيار الذي نلتزم به داخل المنتج." },

  // ---------- Final CTA ----------
  ctaTitle: { en: "The next opportunity is one voice note away.", ar: "الفرصة القادمة تبعد رسالة صوتية واحدة." },
  ctaSub: {
    en: "Open the app, link your WhatsApp, and let the conversations do the work.",
    ar: "افتح التطبيق، واربط واتسابك، ودع المحادثات تقوم بالعمل.",
  },
  ctaButton: { en: "Open NEXORA", ar: "افتح نيكسورا" },
  ctaNote: { en: "Private beta · Riyadh", ar: "نسخة تجريبية خاصة · الرياض" },

  // ---------- Footer ----------
  footerTagline: { en: "Connections. Intelligence. Opportunity.", ar: "علاقات. ذكاء. فرص." },
  footerBilingual: {
    en: "The full experience, in Arabic and English.",
    ar: "التجربة كاملة، بالعربية والإنجليزية.",
  },
  footerProduct: { en: "Product", ar: "المنتج" },
  footerApp: { en: "App", ar: "التطبيق" },
  footerRequestAccess: { en: "Request access", ar: "اطلب الوصول" },
  footerAccessNote: {
    en: "Access is limited to the network’s partners.",
    ar: "الوصول محدود بشبكة الشركاء.",
  },
  footerLegal: { en: "NEXORA · Riyadh", ar: "نيكسورا · الرياض" },
} as const;

export type CopyKey = keyof typeof copy;

/** The partners’ real contact inbox — shared by pricing, final CTA and footer. */
export const ACCESS_MAILTO =
  "mailto:basem@nexora.sa?cc=ibrahem@nexora.sa&subject=NEXORA%20access%20request";

/** Convenience list structures consumed by the section components. */

export interface TrustChip {
  icon: "lock" | "eye-off" | "languages";
  label: Bi;
}

export const TRUST_CHIPS: readonly TrustChip[] = [
  { icon: "eye-off", label: copy.trustPrivacy },
  { icon: "lock", label: copy.trustControl },
  { icon: "languages", label: copy.trustLanguages },
];

export interface ChannelChipItem {
  icon: "whatsapp" | "telegram" | "voice" | "docs" | "email";
  label: Bi;
}

export const CHANNEL_CHIPS: readonly ChannelChipItem[] = [
  { icon: "whatsapp", label: copy.chipWhatsapp },
  { icon: "telegram", label: copy.chipTelegram },
  { icon: "voice", label: copy.chipVoice },
  { icon: "docs", label: copy.chipDocs },
  { icon: "email", label: copy.chipEmail },
];

export interface MarqueeItem {
  icon: "whatsapp" | "telegram" | "voice" | "docs" | "email" | "shots" | "links" | "more";
  label: Bi;
  /** The single emerald-tinted pill allowed on the strip ("more soon"). */
  accent?: boolean;
}

export const MARQUEE_ITEMS: readonly MarqueeItem[] = [
  { icon: "whatsapp", label: copy.mqWhatsapp },
  { icon: "telegram", label: copy.mqTelegram },
  { icon: "voice", label: copy.mqVoice },
  { icon: "docs", label: copy.mqDocs },
  { icon: "email", label: copy.mqEmail },
  { icon: "shots", label: copy.mqShots },
  { icon: "links", label: copy.mqLinks },
  { icon: "more", label: copy.mqMore, accent: true },
];

export interface LedgerRowItem {
  kind: Bi;
  note: Bi;
  amount: Bi;
  accent?: boolean;
}

export const LEDGER_ROWS: readonly LedgerRowItem[] = [
  { kind: copy.ledgerAgreed, note: copy.ledgerAgreedNote, amount: copy.ledgerAmount1 },
  { kind: copy.ledgerEarned, note: copy.ledgerEarnedNote, amount: copy.ledgerAmount2 },
  { kind: copy.ledgerPaid, note: copy.ledgerPaidNote, amount: copy.ledgerAmount3, accent: true },
];

export interface StepItem {
  icon: "qr" | "choose" | "act";
  title: Bi;
  copy: Bi;
}

export const STEPS: readonly StepItem[] = [
  { icon: "qr", title: copy.step1Title, copy: copy.step1Copy },
  { icon: "choose", title: copy.step2Title, copy: copy.step2Copy },
  { icon: "act", title: copy.step3Title, copy: copy.step3Copy },
];

export interface IntegrationItem {
  icon: "whatsapp" | "telegram" | "voice" | "docs" | "email" | "cloud";
  name: Bi;
  line: Bi;
  status: "ready" | "beta" | "soon";
}

export const INTEGRATIONS: readonly IntegrationItem[] = [
  { icon: "whatsapp", name: copy.chWhatsappName, line: copy.chWhatsappLine, status: "beta" },
  { icon: "telegram", name: copy.chTelegramName, line: copy.chTelegramLine, status: "ready" },
  { icon: "voice", name: copy.chVoiceName, line: copy.chVoiceLine, status: "ready" },
  { icon: "docs", name: copy.chDocsName, line: copy.chDocsLine, status: "ready" },
  { icon: "email", name: copy.chEmailName, line: copy.chEmailLine, status: "ready" },
  { icon: "cloud", name: copy.chCloudName, line: copy.chCloudLine, status: "soon" },
];

export interface OperatorCard {
  icon: "dealmaker" | "builder";
  title: Bi;
  tagline: Bi;
  points: readonly Bi[];
}

export const OPERATOR_CARDS: readonly OperatorCard[] = [
  {
    icon: "dealmaker",
    title: copy.opDealmakerTitle,
    tagline: copy.opDealmakerTagline,
    points: [
      copy.opDealmaker1,
      copy.opDealmaker2,
      copy.opDealmaker3,
      copy.opDealmaker4,
    ],
  },
  {
    icon: "builder",
    title: copy.opBuilderTitle,
    tagline: copy.opBuilderTagline,
    points: [copy.opBuilder1, copy.opBuilder2, copy.opBuilder3, copy.opBuilder4],
  },
];

export interface DayEvent {
  time: string;
  icon: "mic" | "sparkles" | "match" | "check";
  text: Bi;
}

export const DAY_EVENTS: readonly DayEvent[] = [
  { time: "07:30", icon: "mic", text: copy.day1 },
  { time: "07:31", icon: "sparkles", text: copy.day2 },
  { time: "09:12", icon: "match", text: copy.day3 },
  { time: "11:00", icon: "check", text: copy.day4 },
];

export interface Tier {
  id: "solo" | "partner" | "org";
  name: Bi;
  desc: Bi;
  price: Bi;
  features: readonly Bi[];
  cta: Bi;
  featured?: boolean;
}

export const TIERS: readonly Tier[] = [
  {
    id: "solo",
    name: copy.tierSoloName,
    desc: copy.tierSoloDesc,
    price: copy.tierSoloPrice,
    features: [copy.tierSolo1, copy.tierSolo2, copy.tierSolo3, copy.tierSolo4],
    cta: copy.navCta,
  },
  {
    id: "partner",
    name: copy.tierPartnerName,
    desc: copy.tierPartnerDesc,
    price: copy.tierPartnerPrice,
    features: [
      copy.tierPartner1,
      copy.tierPartner2,
      copy.tierPartner3,
      copy.tierPartner4,
    ],
    cta: copy.navCta,
    featured: true,
  },
  {
    id: "org",
    name: copy.tierOrgName,
    desc: copy.tierOrgDesc,
    price: copy.tierOrgPrice,
    features: [copy.tierOrg1, copy.tierOrg2, copy.tierOrg3],
    cta: copy.footerRequestAccess,
  },
];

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
