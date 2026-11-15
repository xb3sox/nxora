/** NEXORA i18n — English (LTR) and Arabic (RTL), native support, not superficial. */
export type Lang = "en" | "ar";

const dict = {
  // Navigation
  commandCenter: { en: "Command Center", ar: "مركز القيادة" },
  inbox: { en: "Inbox", ar: "صندوق الوارد" },
  opportunities: { en: "Opportunities", ar: "الفرص" },
  network: { en: "Network", ar: "الشبكة" },
  connections: { en: "Connections", ar: "الاتصالات" },
  dealRoom: { en: "Deal Room", ar: "غرفة الصفقات" },
  actionCenter: { en: "Action Center", ar: "مركز الإجراءات" },
  evidence: { en: "Evidence", ar: "الأدلة" },
  nexoraAI: { en: "Nexora AI", ar: "نيكسورا الذكي" },
  settings: { en: "Settings", ar: "الإعدادات" },

  // Common
  search: { en: "Search", ar: "بحث" },
  searchPlaceholder: { en: "Search people, opportunities, deals…", ar: "ابحث عن أشخاص وفرص وصفقات…" },
  quickCapture: { en: "Quick Capture", ar: "التقاط سريع" },
  newContact: { en: "New contact", ar: "جهة اتصال جديد" },
  newOpportunity: { en: "New opportunity", ar: "فرصة جديدة" },
  newTask: { en: "New task", ar: "مهمة جديدة" },
  newDeal: { en: "New deal", ar: "صفقة جديدة" },
  signOut: { en: "Sign out", ar: "تسجيل الخروج" },
  save: { en: "Save", ar: "حفظ" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  create: { en: "Create", ar: "إنشاء" },
  owner: { en: "Owner", ar: "المالك" },
  shared: { en: "Shared", ar: "مشترك" },
  private: { en: "Private", ar: "خاص" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  emptyTitle: { en: "Nothing here yet", ar: "لا يوجد شيء بعد" },
  errorTitle: { en: "Something went wrong", ar: "حدث خطأ ما" },
  retry: { en: "Retry", ar: "إعادة المحاولة" },
  delete: { en: "Delete", ar: "حذف" },
  close: { en: "Close", ar: "إغلاق" },
  status: { en: "Status", ar: "الحالة" },
  priority: { en: "Priority", ar: "الأولوية" },
  due: { en: "Due", ar: "الاستحقاق" },
  overdue: { en: "Overdue", ar: "متأخرة" },
  dueSoon: { en: "Due soon", ar: "تستحق قريبًا" },
  today: { en: "Today", ar: "اليوم" },
  askAnything: { en: "Ask Nexora AI anything about your network…", ar: "اسأل نيكسورا الذكي عن شبكتك…" },

  // Command Center
  goodMorning: { en: "Welcome back", ar: "مرحبًا بعودتك" },
  ccSubtitle: { en: "Here is what deserves your attention.", ar: "إليك ما يستحق اهتمامك." },
  openOpportunities: { en: "Open opportunities", ar: "فرص مفتوحة" },
  pendingFollowUps: { en: "Pending follow-ups", ar: "متابعات معلقة" },
  newInbox: { en: "New captures", ar: "التقاطات جديدة" },
  activeDeals: { en: "Active deals", ar: "صفقات نشطة" },
  suggestedMatches: { en: "Suggested matches", ar: "مطابقات مقترحة" },
  priorityOpportunities: { en: "Priority opportunities", ar: "فرص ذات أولوية" },
  followUps: { en: "Follow-ups", ar: "المتابعات" },
  recentCaptures: { en: "Recent captures", ar: "أحدث الالتقاطات" },
  commissionSummary: { en: "Commission summary", ar: "ملخص العمولات" },
  myEarnedCommissions: { en: "My earned commissions", ar: "عمولاتي المكتسبة" },
  openDealRoom: { en: "Open Deal Room", ar: "فتح غرفة الصفقات" },
  aiInsight: { en: "AI insight", ar: "رؤية ذكية" },

  // Network
  people: { en: "People", ar: "الأشخاص" },
  companies: { en: "Companies", ar: "الشركات" },
  addContact: { en: "Add contact", ar: "إضافة جهة اتصال" },
  name: { en: "Name", ar: "الاسم" },
  jobTitle: { en: "Job title", ar: "المسمى الوظيفي" },
  company: { en: "Company", ar: "الشركة" },
  email: { en: "Email", ar: "البريد الإلكتروني" },
  phone: { en: "Phone", ar: "الهاتف" },
  city: { en: "City", ar: "المدينة" },
  notes: { en: "Private notes", ar: "ملاحظات خاصة" },
  tags: { en: "Tags", ar: "الوسوم" },
  visibility: { en: "Visibility", ar: "الظاهر لـ" },
  relationships: { en: "Relationships", ar: "العلاقات" },
  whoCanIntroduce: { en: "Who can introduce you", ar: "من يمكنه تعريفك" },
  requestIntro: { en: "Request introduction", ar: "طلب تعريف" },
  viewProfile: { en: "View profile", ar: "عرض الملف" },
  onlyYouSee: { en: "Only you can see this record", ar: "أنت فقط من يرى هذا السجل" },
  partnerSeesToo: { en: "Visible to both partners", ar: "مرئي للشريكين" },
  evidenceNotes: { en: "Evidence", ar: "الأدلة" },

  // Opportunities
  category: { en: "Category", ar: "الفئة" },
  budget: { en: "Budget", ar: "الميزانية" },
  location: { en: "Location", ar: "الموقع" },
  timeline: { en: "Timeline", ar: "الإطار الزمني" },
  description: { en: "Description", ar: "الوصف" },
  requirements: { en: "Requirements", ar: "المتطلبات" },
  offer: { en: "Offer", ar: "العرض" },
  source: { en: "Source", ar: "المصدر" },
  shareWithPartner: { en: "Share with partner", ar: "المشاركة مع الشريك" },
  buyer: { en: "Buyer", ar: "مشترٍ" },
  seller: { en: "Seller", ar: "بائع" },
  investor: { en: "Investor", ar: "مستثمر" },
  partnership: { en: "Partnership", ar: "شراكة" },
  intermediary: { en: "Intermediary", ar: "وسيط" },
  other: { en: "Other", ar: "أخرى" },

  // Connections
  matchingEngine: { en: "Deterministic matching engine", ar: "محرك المطابقة الحتمي" },
  whyMatch: { en: "Why it matches", ar: "لماذا تطابق" },
  missingInfo: { en: "Missing information", ar: "معلومات ناقصة" },
  nextAction: { en: "Recommended next action", ar: "الإجراء التالي المقترح" },
  acceptMatch: { en: "Accept match", ar: "قبول المطابقة" },
  dismiss: { en: "Dismiss", ar: "تجاهل" },
  confidenceNote: { en: "A match is a suggestion, not a confirmed business fact.", ar: "المطابقة اقتراح وليست حقيقة عمل مؤكدة." },

  // Inbox
  captureContent: { en: "What did you hear, read or discuss?", ar: "ماذا سمعت أو قرأت أو ناقشت؟" },
  channel: { en: "Channel", ar: "القناة" },
  sender: { en: "Sender", ar: "المرسل" },
  extractWithAI: { en: "Extract with AI", ar: "استخراج بالذكاء الاصطناعي" },
  markProcessed: { en: "Mark processed", ar: "وضع علامة معالج" },
  archive: { en: "Archive", ar: "أرشفة" },
  whatsapp: { en: "WhatsApp", ar: "واتساب" },
  voice: { en: "Voice", ar: "صوت" },
  document: { en: "Document", ar: "مستند" },
  manual: { en: "Manual", ar: "يدوي" },
  emailChannel: { en: "Email", ar: "بريد" },

  // Deal Room
  dealValue: { en: "Deal value", ar: "قيمة الصفقة" },
  participants: { en: "Participants", ar: "المشاركون" },
  commissionAgreements: { en: "Commission agreements", ar: "اتفاقيات العمولة" },
  ledger: { en: "Transaction ledger", ar: "سجل المعاملات" },
  appendEntry: { en: "Append entry", ar: "إضافة قيد" },
  earned: { en: "Earned", ar: "مكتسبة" },
  collected: { en: "Collected", ar: "مُحصّلة" },
  outstanding: { en: "Outstanding", ar: "متبقية" },
  entitled: { en: "Entitled", ar: "المستحق" },
  immutableNote: { en: "Ledger entries are immutable and fully auditable.", ar: "قيود السجل غير قابلة للتغيير وقابلة للتدقيق بالكامل." },
  counterparty: { en: "Counterparty", ar: "الطرف المقابل" },

  // Evidence
  origin: { en: "Origin", ar: "المصدر" },
  aiExtracted: { en: "AI-extracted", ar: "مستخرج بالذكاء" },
  userProvided: { en: "User-provided", ar: "مقدم من المستخدم" },
  unverified: { en: "Unverified", ar: "غير موثق" },
  verified: { en: "Verified", ar: "موثق" },
  disputed: { en: "Disputed", ar: "متنازع عليه" },
  outdated: { en: "Outdated", ar: "قديم" },
  aiConfidenceNotVerification: {
    en: "AI confidence is not verification. A human must confirm.",
    ar: "ثقة الذكاء الاصطناعي ليست توثيقًا. يجب تأكيد الإنسان.",
  },
  markVerified: { en: "Mark verified", ar: "توثيق" },
  markDisputed: { en: "Mark disputed", ar: "منازعة" },

  // AI
  aiIntro: {
    en: "I can search your network, summarize conversations, find matches and recommend follow-ups. I only see what you are allowed to see, and I never invent facts.",
    ar: "أستطيع البحث في شبكتك، وتلخيص المحادثات، وإيجاد المطابقات، واقتراح المتابعات. أرى فقط ما يُسمح لك برؤيته، ولا أخترع الحقائق أبدًا.",
  },
  aiDisclaimer: {
    en: "Nexora AI distinguishes facts from assumptions and cites your data. It never approves deals or financial commitments.",
    ar: "نيكسورا الذكي يميز الحقائق عن الافتراضات ويستشهد ببياناتك. لا يوافق على الصفقات أو الالتزامات المالية أبدًا.",
  },

  // Settings
  session: { en: "Session", ar: "الجلسة" },
  switchPartner: { en: "Switch partner", ar: "تبديل الشريك" },
  auditTrail: { en: "Audit trail", ar: "سجل التدقيق" },
  appearance: { en: "Appearance", ar: "المظهر" },
  language: { en: "Language", ar: "اللغة" },
  themeLight: { en: "Light", ar: "فاتح" },
  themeDark: { en: "Dark", ar: "داكن" },
  dataPolicies: { en: "Data policies", ar: "سياسات البيانات" },
  retentionNote: {
    en: "Private records stay private. Ledger entries are append-only. All access is audited.",
    ar: "السجلات الخاصة تبقى خاصة. قيود السجل تُضاف فقط. كل الوصول مسجل للتدقيق.",
  },
} as const;

export type DictKey = keyof typeof dict;

export function makeT(lang: Lang) {
  return (key: DictKey): string => dict[key][lang];
}

export const langMeta: Record<Lang, { label: string; dir: "ltr" | "rtl" }> = {
  en: { label: "English", dir: "ltr" },
  ar: { label: "العربية", dir: "rtl" },
};
