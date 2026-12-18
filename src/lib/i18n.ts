/** NEXORA i18n — English (LTR) and Arabic (RTL), native support, not superficial. */
import { harajListingUrl } from "@/lib/listings/haraj-url";

export type Lang = "en" | "ar";

const dict = {
  // Navigation
  commandCenter: { en: "Command Center", ar: "مركز القيادة" },
  inbox: { en: "Inbox", ar: "صندوق الوارد" },
  opportunities: { en: "Opportunities", ar: "الفرص" },
  network: { en: "People", ar: "الأشخاص" },
  dealRoom: { en: "Deals", ar: "الصفقات" },
  actionCenter: { en: "Follow-ups", ar: "المتابعات" },
  nexoraAI: { en: "Nexora AI", ar: "نيكسورا الذكي" },
  settings: { en: "Settings", ar: "الإعدادات" },
  mainNav: { en: "Main navigation", ar: "التنقل الرئيسي" },
  toggleSidebar: { en: "Toggle sidebar", ar: "إظهار أو طيّ القائمة" },

  // Common
  search: { en: "Search", ar: "بحث" },
  searchPlaceholder: { en: "Search people, opportunities, deals…", ar: "ابحث عن أشخاص وفرص وصفقات…" },
  quickCapture: { en: "Quick Capture", ar: "التقاط سريع" },
  newContact: { en: "New contact", ar: "جهة اتصال جديد" },
  newOpportunity: { en: "New opportunity", ar: "فرصة جديدة" },
  newTask: { en: "New task", ar: "مهمة جديدة" },
  newTaskDesc: { en: "Add a title, due date and priority.", ar: "أضف عنوانًا وتاريخ استحقاق وأولوية." },
  newDeal: { en: "New deal", ar: "صفقة جديدة" },
  signOut: { en: "Sign out", ar: "تسجيل الخروج" },
  save: { en: "Save", ar: "حفظ" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  create: { en: "Create", ar: "إنشاء" },
  owner: { en: "Owner", ar: "المالك" },
  shared: { en: "Shared", ar: "مشترك" },
  private: { en: "Private", ar: "خاص" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  // Cursor pagination (register #9) — Load more + honest window count.
  loadMore: { en: "Load more", ar: "تحميل المزيد" },
  /* #25 — view empty states: one line on what the view is for. */
  emptyCommand: { en: "Matches appear here when two opportunities fit each other.", ar: "تظهر المطابقات هنا عندما تتوافق فرصتان." },
  emptyInbox: { en: "Messages, notes and files you capture land here for review.", ar: "تصل هنا الرسائل والملاحظات والملفات التي تلتقطها لتراجعها." },
  emptyOpps: { en: "Every opportunity you capture or create is tracked here.", ar: "هنا تتابع كل فرصة تلتقطها أو تنشئها." },
  emptyDeals: { en: "Deals and the commissions they earn are tracked here.", ar: "هنا تتابع الصفقات والعمولات التي تحققها." },
  emptyActions: { en: "Your follow-ups and tasks are listed here.", ar: "هنا تجد متابعاتك ومهامك." },
  emptyPeople: { en: "Keep the people you do business with here.", ar: "احفظ هنا الأشخاص الذين تتعامل معهم." },
  emptyCompanies: { en: "Companies appear here once you add people who work there.", ar: "تظهر الشركات هنا عندما تضيف أشخاصًا يعملون فيها." },
  emptyAi: { en: "Ask about your network, deals and follow-ups.", ar: "اسأل عن شبكتك وصفقاتك ومتابعاتك." },
  emptyAiCta: { en: "Review my priorities", ar: "راجع أولوياتي" },
  emptyAudit: { en: "Every change to your records is logged here.", ar: "يُسجَّل هنا كل تغيير على سجلاتك." },
  refreshList: { en: "Refresh", ar: "تحديث" },
  errorTitle: { en: "Something went wrong", ar: "حدث خطأ ما" },
  retry: { en: "Retry", ar: "إعادة المحاولة" },
  close: { en: "Close", ar: "إغلاق" },
  status: { en: "Status", ar: "الحالة" },
  priority: { en: "Priority", ar: "الأولوية" },
  due: { en: "Due", ar: "الاستحقاق" },
  overdue: { en: "Overdue", ar: "متأخرة" },
  // Ops alert routing (D32) — surfaces server errors from the MC error log.
  opsErrorsAlert: { en: "Server errors in the last 24h", ar: "أخطاء خادم خلال ٢٤ ساعة" },
  opsErrorsSub: { en: "Open Mission Control → Error log", ar: "افتح مركز التحكم → سجل الأخطاء" },
  dueSoon: { en: "Due soon", ar: "تستحق قريبًا" },
  // Follow-ups rhythm — future-dated tasks beyond the 3-day "due soon" window
  // (the same threshold DueChip uses). Honest label: a due date is scheduled,
  // not necessarily soon.
  scheduled: { en: "Scheduled", ar: "مجدولة" },
  askAnything: { en: "Ask Nexora AI anything about your network…", ar: "اسأل نيكسورا الذكي عن شبكتك…" },

  // Command Center
  openOpportunities: { en: "Open opportunities", ar: "فرص مفتوحة" },
  pendingFollowUps: { en: "Pending follow-ups", ar: "متابعات معلقة" },
  newInbox: { en: "New captures", ar: "التقاطات جديدة" },
  activeDeals: { en: "Active deals", ar: "صفقات نشطة" },
  suggestedMatches: { en: "Suggested matches", ar: "مطابقات مقترحة" },
  priorityOpportunities: { en: "Priority opportunities", ar: "فرص ذات أولوية" },
  followUps: { en: "Follow-ups", ar: "المتابعات" },
  commissionSummary: { en: "Commission summary", ar: "ملخص العمولات" },
  noOpenOpportunities: { en: "No open opportunities right now.", ar: "لا توجد فرص مفتوحة حاليًا." },
  noPendingFollowUps: { en: "No pending follow-ups.", ar: "لا توجد متابعات معلقة." },
  noCommissionEntries: { en: "No commission entries yet.", ar: "لا توجد قيود عمولات بعد." },

  // Command Center — focused redesign
  ccFocus: { en: "Today's focus", ar: "تركيز اليوم" },
  ccMatchesSub: { en: "Accept to link both sides.", ar: "اقبل لربط الطرفين." },
  ccMatchAccepted: { en: "Match accepted — both opportunities linked", ar: "تم قبول المطابقة — رُبطت الفرصتان" },
  ccMatchDismissed: { en: "Match dismissed", ar: "تم تجاهل المطابقة" },
  ccTaskDone: { en: "Follow-up completed", ar: "تمت المتابعة" },
  ccTaskMarkDone: { en: "Mark follow-up complete", ar: "وضع علامة إتمام المتابعة" },
  ccTaskFailed: { en: "Could not update the follow-up", ar: "تعذر تحديث المتابعة" },
  ccCommissionsByCurrency: { en: "My earned commissions", ar: "عمولاتي المكتسبة" },
  viewAll: { en: "View all", ar: "عرض الكل" },
  // Command Center — daily brief (D54)
  briefTitle: { en: "Today's brief", ar: "موجز اليوم" },
  briefEmpty: { en: "Nothing needs you today.", ar: "لا شيء ينتظرك اليوم." },
  briefMatchLabel: { en: "Top new match", ar: "أفضل مطابقة جديدة" },
  briefDealLabel: { en: "Stalled open deal", ar: "صفقة مفتوحة متوقفة" },
  briefTaskLabel: { en: "Most overdue follow-up", ar: "أقدم متابعة متأخرة" },
  ccSummaryOne: { en: "1 thing needs you today.", ar: "أمر واحد يحتاجك اليوم." },
  ccSummaryMany: { en: "{n} things need you today.", ar: "{n} أمور تحتاجك اليوم." },
  ccNotNow: { en: "Not now", ar: "ليس الآن" },
  ccAccept: { en: "Accept", ar: "اقبل" },
  ccMoreReasons: { en: "+{n} more", ar: "+{n} أخرى" },
  ccReasonsFit: { en: "{matched} of {total} reasons fit", ar: "تحققت {matched} من {total} أسباب" },
  ccShowAll: { en: "Show all ({n})", ar: "عرض الكل ({n})" },
  ccMatchesTitle: { en: "Matches", ar: "التطابقات" },
  ccDetails: { en: "Details", ar: "التفاصيل" },
  ccViewDeals: { en: "View deals", ar: "عرض الصفقات" },
  ccDoNext: { en: "Do next", ar: "التالي" },
  ccMoreMatches: { en: "More matches", ar: "تطابقات أخرى" },
  ccAtGlance: { en: "At a glance", ar: "نظرة سريعة" },
  briefActReview: { en: "Review", ar: "راجع" },
  briefActOpenDeal: { en: "Open deal", ar: "افتح الصفقة" },
  briefActOpen: { en: "Open", ar: "افتح" },
  briefHarajLabel: { en: "New on Haraj", ar: "جديد في حراج" },
  briefWhyMatch: { en: "score {score} · {matched} of {total} criteria met", ar: "الدرجة {score} · تحققت {matched} من {total} معايير" },
  briefWhyDeal: { en: "last activity {time}", ar: "آخر نشاط {time}" },
  briefWhyTask: { en: "was due {time}", ar: "كان موعدها {time}" },

  // Settings — anchor tabs (D23)
  tabAccount: { en: "Account", ar: "الحساب" },
  tabAutomation: { en: "Automation", ar: "الأتمتة" },
  tabData: { en: "Data & audit", ar: "البيانات والسجل" },
  settingsTabsAria: { en: "Settings sections", ar: "أقسام الإعدادات" },

  // Inbox — AI draft review
  inboxExtractedDraft: { en: "AI-extracted draft", ar: "مسودة مستخرجة بالذكاء" },
  inboxDraftSummary: { en: "Summary", ar: "الملخص" },
  inboxDraftPerson: { en: "Person", ar: "الشخص" },
  inboxDraftTasks: { en: "Suggested follow-ups", ar: "متابعات مقترحة" },
  inboxDraftConsumed: { en: "Draft loaded — review and save", ar: "حُمّلت المسودة — راجعها واحفظها" },
  inboxDraftNoSignals: { en: "No opportunity signals found in this capture.", ar: "لا توجد مؤشرات فرصة في هذا الالتقاط." },
  inboxOppHeading: { en: "Opportunity", ar: "الفرصة" },
  inboxOppTitle: { en: "Title", ar: "العنوان" },
  inboxOppContact: { en: "Contact", ar: "جهة الاتصال" },
  inboxOppNoContact: { en: "No contact", ar: "بدون جهة اتصال" },
  inboxCreateOpportunity: { en: "Create opportunity", ar: "إنشاء الفرصة" },
  inboxOpportunityCreated: { en: "Opportunity created", ar: "تم إنشاء الفرصة" },
  inboxOpenOpportunity: { en: "Open", ar: "فتح" },
  inboxMoreActions: { en: "More actions", ar: "إجراءات أخرى" },
  inboxOpenFullForm: { en: "Edit in full form", ar: "التعديل في النموذج الكامل" },
  inboxOppPrivateHint: { en: "Saved as private to you. The draft stays unverified until you verify it.", ar: "تُحفظ خاصةً بك، وتبقى المسودة غير موثّقة إلى أن توثّقها بنفسك." },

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
  openOnHaraj: { en: "Open on Haraj", ar: "فتح في حراج" },
  // One-tap message about a Haraj ad (D69) — {name} is the linked contact.
  harajSendWhatsApp: { en: "Send to {name} on WhatsApp", ar: "إرسال إلى {name} عبر واتساب" },
  harajCopyMessage: { en: "Copy message for {name}", ar: "نسخ الرسالة إلى {name}" },
  harajMessageCopied: { en: "Message copied", ar: "تم نسخ الرسالة" },
  // Outreach status on a match (D72) — recorded by a partner, never by the engine.
  outreachSent: { en: "Sent", ar: "أُرسلت" },
  outreachInterested: { en: "Interested", ar: "مهتم" },
  outreachNotInterested: { en: "Not interested", ar: "غير مهتم" },
  outreachAnswer: { en: "The contact's answer", ar: "ردّ العميل" },
  // New request sheet (D71) — one form: who asks, what they want, budget, city.
  newRequest: { en: "New request", ar: "طلب جديد" },
  newOffer: { en: "New offer", ar: "عرض جديد" },
  newRequestSub: {
    en: "Write what someone is looking for. Ads that fit show up on their own.",
    ar: "اكتب ما يبحث عنه شخص، وتظهر الإعلانات المناسبة تلقائيًا.",
  },
  requestWho: { en: "Who is asking?", ar: "من صاحب الطلب؟" },
  requestWhoPlaceholder: { en: "Type a name", ar: "اكتب الاسم" },
  requestNewPerson: { en: "New person — saved to People with this request.", ar: "شخص جديد — يُحفظ في الأشخاص مع هذا الطلب." },
  requestChangePerson: { en: "Change", ar: "تغيير" },
  requestPhoneHint: { en: "Optional. Needed to message them on WhatsApp.", ar: "اختياري. لازم لمراسلته عبر واتساب." },
  requestWant: { en: "What do they want?", ar: "ماذا يريد؟" },
  requestWantPlaceholder: { en: "e.g. Toyota Camry", ar: "مثال: تويوتا كامري" },
  requestWantHint: {
    en: "Only the few words an ad must contain. Every word has to be in the ad.",
    ar: "اكتب فقط الكلمات التي يجب أن تكون في الإعلان. كل كلمة يجب أن ترد فيه.",
  },
  requestWantRequired: { en: "Write what they want.", ar: "اكتب ما يريده." },
  requestNameRequired: { en: "Pick a person or type a name.", ar: "اختر شخصًا أو اكتب اسمًا." },
  requestBudgetInvalid: { en: "The budget must be a number.", ar: "الميزانية يجب أن تكون رقمًا." },
  requestBudget: { en: "Budget in SAR (optional)", ar: "الميزانية بالريال (اختياري)" },
  requestCity: { en: "City (optional)", ar: "المدينة (اختياري)" },
  requestSharedNote: { en: "Both partners can see this request.", ar: "هذا الطلب يراه الشريكان." },
  requestSave: { en: "Save request", ar: "حفظ الطلب" },
  requestSaved: { en: "Request saved", ar: "تم حفظ الطلب" },
  requestSavedSub: { en: "Ads that fit are listed under Matches.", ar: "الإعلانات المناسبة تظهر في قسم المطابقات." },
  // Haraj status card in Settings (D71) — read-only.
  harajStatusTitle: { en: "Haraj ads", ar: "إعلانات حراج" },
  harajStatusSub: {
    en: "NEXORA looks on Haraj for ads that fit your open requests.",
    ar: "يبحث نيكسورا في حراج عن إعلانات تناسب طلباتك المفتوحة.",
  },
  harajStatusOn: { en: "On", ar: "يعمل" },
  harajStatusOff: { en: "Off", ar: "متوقف" },
  harajStatusLastRun: { en: "Last run", ar: "آخر تشغيل" },
  harajStatusNoRun: { en: "It has not run yet.", ar: "لم يعمل بعد." },
  harajStatusCreated: { en: "New ads saved in the last run", ar: "إعلانات جديدة حُفظت في آخر تشغيل" },
  harajStatusStopped: { en: "Last stopped by an error", ar: "آخر توقف بسبب خطأ" },
  harajStatusServerHint: {
    en: "It is turned on from the server settings, not from this screen.",
    ar: "يُشغَّل من إعدادات الخادم، وليس من هذه الشاشة.",
  },
  harajStatusFailed: { en: "Could not load the Haraj status.", ar: "تعذّر تحميل حالة حراج." },
  shareWithPartner: { en: "Share with partner", ar: "المشاركة مع الشريك" },
  buyer: { en: "Buyer", ar: "مشترٍ" },
  seller: { en: "Seller", ar: "بائع" },
  investor: { en: "Investor", ar: "مستثمر" },
  partnership: { en: "Partnership", ar: "شراكة" },
  intermediary: { en: "Intermediary", ar: "وسيط" },
  other: { en: "Other", ar: "أخرى" },

  // Connections
  whyMatch: { en: "Why it matches", ar: "لماذا تطابق" },
  missingInfo: { en: "Missing information", ar: "معلومات ناقصة" },
  nextAction: { en: "Recommended next action", ar: "الإجراء التالي المقترح" },
  acceptMatch: { en: "Accept match", ar: "قبول المطابقة" },
  dismiss: { en: "Dismiss", ar: "تجاهل" },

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
  commissionAgreements: { en: "Commission agreements", ar: "اتفاقيات العمولة" },
  ledger: { en: "Transaction ledger", ar: "سجل المعاملات" },
  appendEntry: { en: "Append entry", ar: "إضافة قيد" },
  earned: { en: "Earned", ar: "مكتسبة" },
  collected: { en: "Collected", ar: "مُحصّلة" },
  immutableNote: { en: "Ledger entries are immutable and fully auditable.", ar: "قيود السجل غير قابلة للتغيير وقابلة للتدقيق بالكامل." },
  counterparty: { en: "Counterparty", ar: "الطرف المقابل" },

  // Evidence
  aiExtracted: { en: "AI-extracted", ar: "مستخرج بالذكاء" },
  userProvided: { en: "User-provided", ar: "مقدم من المستخدم" },
  verified: { en: "Verified", ar: "موثق" },
  disputed: { en: "Disputed", ar: "متنازع عليه" },
  aiConfidenceNotVerification: {
    en: "AI confidence is not verification. A human must confirm.",
    ar: "ثقة الذكاء الاصطناعي ليست توثيقًا. يجب تأكيد الإنسان.",
  },
  markVerified: { en: "Mark verified", ar: "توثيق" },
  markDisputed: { en: "Mark disputed", ar: "منازعة" },

  // AI
  aiDisclaimer: {
    en: "Grounded in your opportunities, deals and follow-ups.",
    ar: "مستند إلى فرصك وصفقاتك ومتابعاتك.",
  },

  // Settings
  security: { en: "Security", ar: "الأمان" },
  auditTrail: { en: "Audit trail", ar: "سجل التدقيق" },
  appearance: { en: "Appearance", ar: "المظهر" },
  language: { en: "Language", ar: "اللغة" },
  themeLight: { en: "Light", ar: "فاتح" },
  themeDark: { en: "Dark", ar: "داكن" },
  dataPolicies: { en: "Data policies", ar: "سياسات البيانات" },

  // Task 2-c additions
  allStatuses: { en: "All statuses", ar: "كل الحالات" },
  allCategories: { en: "All categories", ar: "كل الفئات" },
  captureNote: { en: "Minimal capture — enrich later.", ar: "التقاط موجز — الإثراء لاحقًا." },
  titleRequired: { en: "Title is required", ar: "العنوان مطلوب" },
  relatedPerson: { en: "Related person", ar: "شخص مرتبط" },
  currency: { en: "Currency", ar: "العملة" },
  confidenceShort: { en: "conf", ar: "ثقة" },
  all: { en: "All", ar: "الكل" },
  openStatus: { en: "Open", ar: "مفتوحة" },
  doneStatus: { en: "Done", ar: "منجزة" },
  noDueDate: { en: "No due date", ar: "بدون تاريخ استحقاق" },
  completed: { en: "Completed", ar: "مكتملة" },
  taskTitlePlaceholder: { en: "Call Fahad about the candidate list", ar: "اتصل بفهد بخصوص قائمة المرشحين" },
  noEntries: { en: "No entries yet.", ar: "لا توجد قيود بعد." },
  entryType: { en: "Type", ar: "النوع" },
  amount: { en: "Amount", ar: "المبلغ" },
  note: { en: "Note", ar: "ملاحظة" },
  ledgerNotePlaceholder: { en: "Second client payment received", ar: "استلام الدفعة الثانية من العميل" },
  total: { en: "Total", ar: "الإجمالي" },
  splitSaved: { en: "Split saved", ar: "تم حفظ تقسيم العمولة" },
  // shortcut: restored for views not yet re-synced from local bb82f65; drop once they use the U2 keys.
  entryRecorded: { en: "recorded — immutable", ar: "تم تسجيله — غير قابل للتغيير" },
  send: { en: "Send", ar: "إرسال" },
  aiFootnote: { en: "Permission-aware · grounded in your workspace data · requires human approval for consequential actions", ar: "يراعي الصلاحيات · مستند إلى بيانات مساحتك · يتطلب موافقة بشرية للإجراءات الجوهرية" },
  suggestIntro: { en: "Who in my network can introduce me to Tamkeen Metals?", ar: "من في شبكتي يمكنه تعريفي بشركة تمكين للمعادن؟" },
  suggestPriority: { en: "Summarize my open opportunities by priority", ar: "لخِّص فرصي المفتوحة حسب الأولوية" },
  suggestCommissions: { en: "What deals have outstanding commissions?", ar: "ما الصفقات التي لديها عمولات متبقية؟" },
  suggestFollowUps: { en: "What should I follow up on this week?", ar: "على ماذا ينبغي أن أتابع هذا الأسبوع؟" },
  oppTitlePlaceholder: { en: "What is the opportunity?", ar: "ما هي الفرصة؟" },
  requirementsPlaceholder: { en: "Structured: what is needed", ar: "منظَّم: ما هو مطلوب" },
  offerPlaceholder: { en: "Structured: what is provided", ar: "منظَّم: ما هو مقدَّم" },

  // Task 2-a additions — automatic pipeline & integrations
  processing: { en: "Processing", ar: "قيد المعالجة" },
  rerunExtraction: { en: "Re-run extraction", ar: "إعادة الاستخراج" },
  integrations: { en: "Integrations", ar: "التكاملات" },
  integrationsSub: { en: "Feed NEXORA from any source. Captures are deduplicated and AI-processed automatically.", ar: "اجلب البيانات إلى نيكسورا من أي مصدر. تُزال التكرارات وتُعالَج الالتقاطات آليًا." },
  channelActive: { en: "Active", ar: "نشط" },
  channelSetupRequired: { en: "Setup required", ar: "يتطلب إعدادًا" },
  chManual: { en: "Manual capture", ar: "الالتقاط اليدوي" },
  chManualDesc: { en: "Quick capture from anywhere in the app.", ar: "التقاط سريع من أي مكان في التطبيق." },
  chWebhook: { en: "Webhook API", ar: "واجهة الويب هوك" },
  chWebhookDesc: { en: "One webhook URL for n8n, Make, Zapier and other automation tools.", ar: "رابط ويب هوك واحد لـ n8n وMake وZapier وأدوات الأتمتة الأخرى." },
  chVoice: { en: "Voice notes", ar: "الملاحظات الصوتية" },
  chVoiceDesc: { en: "Audio is transcribed automatically (Arabic & English) and captured with its original reference.", ar: "يُنسَّخ الصوت تلقائيًا (عربي وإنجليزي) ويُلتقط مع مرجعه الأصلي." },
  chDocument: { en: "Documents", ar: "المستندات" },
  chDocumentDesc: { en: "PDF, DOCX and text files are parsed and preserved — original first, extraction second.", ar: "تُحلَّل ملفات PDF وDOCX والنصوص وتُحفظ — الأصل أولًا ثم الاستخراج." },
  webhookUrl: { en: "Webhook endpoint", ar: "نقطة نهاية الويب هوك" },
  copyEndpoint: { en: "Copy endpoint", ar: "نسخ نقطة النهاية" },
  copyHeader: { en: "Copy header", ar: "نسخ الترويسة" },
  copy: { en: "Copy", ar: "نسخ" },
  copied: { en: "Copied to clipboard", ar: "تم النسخ إلى الحافظة" },
  copyFailed: { en: "Could not copy. Select the code and copy it manually.", ar: "تعذّر النسخ. حدّد الرمز وانسخه يدويًا." },
  rotate: { en: "Rotate", ar: "تجديد الرمز" },
  rotateConfirmTitle: { en: "Rotate token?", ar: "تجديد الرمز؟" },
  rotateConfirmBody: { en: "The current token stops working immediately and every automation using it must be updated.", ar: "يتوقف الرمز الحالي فورًا، ويجب تحديث كل الأتمتة التي تستخدمه." },
  rotateDone: { en: "Token rotated", ar: "تم تجديد الرمز" },
  rotateDoneBody: { en: "Copy the new Bearer header — automations on the old token stay signed out until updated.", ar: "انسخ ترويسة Bearer الجديدة — تبقى الأتمتة على الرمز القديم خارج الخدمة حتى يتم تحديثها." },
  reveal: { en: "Reveal", ar: "إظهار" },
  hide: { en: "Hide", ar: "إخفاء" },
  uploading: { en: "Uploading", ar: "جارٍ الرفع" },
  captureIngested: { en: "Captured — AI processing started", ar: "تم الالتقاط — بدأت المعالجة الآلية" },
  captureDeduped: { en: "Already captured — duplicate ignored", ar: "مُلتقط مسبقًا — تم تجاهل التكرار" },
  uploadFailed: { en: "Upload failed", ar: "فشل الرفع" },
  audioTooLarge: { en: "Audio too large (max 20 MB)", ar: "الصوت كبير جدًا (الحد ٢٠ م.ب)" },
  fileTooLarge: { en: "File too large (max 15 MB)", ar: "الملف كبير جدًا (الحد ١٥ م.ب)" },

  // Task 3-b additions — connector channels (WhatsApp / Telegram linking)
  channelsSection: { en: "Channels", ar: "القنوات" },
  channelsSub: {
    en: "Link WhatsApp or Telegram — messages arrive on their own.",
    ar: "اربط واتساب أو تيليجرام — تصل الرسائل من تلقاء نفسها.",
  },
  statWatched: { en: "Watched chats", ar: "المحادثات المرصودة" },
  telegram: { en: "Telegram", ar: "تيليجرام" },

  statusLinking: { en: "Linking…", ar: "جارٍ الربط…" },
  lastSync: { en: "Last sync", ar: "آخر مزامنة" },
  never: { en: "Never", ar: "أبدًا" },
  linkedAs: { en: "Linked as", ar: "مرتبط بـ" },

  chWhatsappDesc: {
    en: "Your WhatsApp as a linked device — chosen chats flow into the Inbox.",
    ar: "حساب واتساب كجهاز مرتبط — المحادثات التي تختارها تصل إلى صندوق الوارد.",
  },
  chTelegramDesc: {
    en: "A @BotFather bot. Add it to a chat and mark it watched.",
    ar: "بوت من @BotFather. أضفه إلى محادثة وعلّمها كمرصودة.",
  },
  connect: { en: "Connect", ar: "ربط" },
  continueLabel: { en: "Continue", ar: "متابعة" },
  reconnect: { en: "Reconnect", ar: "إعادة الربط" },
  disconnect: { en: "Disconnect", ar: "إلغاء الربط" },
  disconnectConfirmTitle: { en: "Disconnect this channel?", ar: "إلغاء ربط هذه القناة؟" },
  disconnectConfirmBody: {
    en: "Watched chats stop flowing into NEXORA immediately. Your linked session stays on file, so reconnecting later needs no new QR scan.",
    ar: "تتوقف المحادثات المرصودة فورًا عن الوصول إلى نيكسورا. تبقى بيانات الربط محفوظة، فلن تحتاج إلى مسح رمز جديد عند الربط لاحقًا.",
  },

  waLinkTitle: { en: "Link WhatsApp", ar: "ربط واتساب" },
  waQrTab: { en: "Scan QR code", ar: "امسح رمز QR" },
  waPhoneTab: { en: "Link with phone number", ar: "الربط برقم الهاتف" },
  waQrHint: {
    en: "On your phone, open WhatsApp, then Settings, then Linked devices — point the camera at this code.",
    ar: "على هاتفك، افتح واتساب، ثم الإعدادات، ثم الأجهزة المرتبطة — وجّه الكاميرا نحو هذا الرمز.",
  },
  waQrWaiting: { en: "Generating the code…", ar: "جارٍ توليد الرمز…" },
  qrExpired: { en: "Code expired — a fresh one is coming", ar: "انتهت صلاحية الرمز — يتم توليد رمز جديد" },
  qrExpiresIn: { en: "Expires in", ar: "تنتهي الصلاحية خلال" },
  secondsShort: { en: "s", ar: "ث" },
  waPhoneLabel: { en: "Phone number with country code", ar: "رقم الهاتف مع رمز الدولة" },
  waPhonePlaceholder: { en: "+966 5X XXX XXXX", ar: "+966 5X XXX XXXX" },
  getPairingCode: { en: "Get pairing code", ar: "أرسل رمز الاقتران" },
  pairingCodeLabel: { en: "Type this code on your phone", ar: "أدخل هذا الرمز على هاتفك" },
  waStep1: { en: "Open WhatsApp on your phone.", ar: "افتح واتساب على هاتفك." },
  waStep2: { en: "Go to Settings, then Linked devices.", ar: "انتقل إلى الإعدادات، ثم الأجهزة المرتبطة." },
  waStep3: {
    en: "Tap Link with phone number instead and enter the code shown here.",
    ar: "اختر «الربط برقم الهاتف بدلًا من ذلك» وأدخل الرمز المعروض هنا.",
  },
  waLinkedTitle: { en: "WhatsApp linked", ar: "تم ربط واتساب" },
  waLinkedBody: {
    en: "NEXORA now reads WhatsApp through your account as a linked device. Sync the watched list below and choose the chats that matter.",
    ar: "يقرأ نيكسورا واتساب الآن عبر حسابك كجهاز مرتبط. زامن قائمة المحادثات أدناه واختر ما يهمك منها.",
  },
  done: { en: "Done", ar: "تم" },

  tgLinkTitle: { en: "Link Telegram bot", ar: "ربط بوت تيليجرام" },
  tgStep1: { en: "Open @BotFather in Telegram.", ar: "افتح @BotFather في تيليجرام." },
  tgStep2: { en: "Send /newbot and follow its prompts.", ar: "أرسل الأمر /newbot واتبع تعليماته." },
  tgStep3: {
    en: "Copy the HTTP API token it sends you and paste it below.",
    ar: "انسخ رمز الـ HTTP API الذي يرسله لك والصقه هنا.",
  },
  tgTokenLabel: { en: "BotFather token", ar: "رمز BotFather" },
  tgTokenPlaceholder: { en: "123456789:AAEx…", ar: "123456789:AAEx…" },
  linkBot: { en: "Link bot", ar: "ربط البوت" },
  tgLinkedTitle: { en: "Bot linked", ar: "تم ربط البوت" },
  tgLinkedBody: {
    en: "Add the bot to any group or send it a direct message, then sync below so the chat shows up here.",
    ar: "أضف البوت إلى أي مجموعة أو أرسل له رسالة خاصة، ثم زامن القائمة أدناه لتظهر المحادثة هنا.",
  },

  watchedTitle: { en: "Watched sources", ar: "المصادر المرصودة" },
  watchedSub: {
    en: "Only chats you switch on are read.",
    ar: "تُقرأ فقط المحادثات التي تفعّلها.",
  },
  syncChats: { en: "Sync chats", ar: "مزامنة المحادثات" },
  syncing: { en: "Syncing…", ar: "جارٍ المزامنة…" },
  filterChats: { en: "Filter chats…", ar: "تصفية المحادثات…" },
  typeGroup: { en: "Group", ar: "مجموعة" },
  typeDm: { en: "Direct", ar: "مباشرة" },
  modeAll: { en: "All messages", ar: "كل الرسائل" },
  modeMentions: { en: "Mentions only", ar: "الإشارات فقط" },
  modeSummary: { en: "Summary only", ar: "الملخص فقط" },
  modeLabel: { en: "Capture mode", ar: "وضع الالتقاط" },
  lastMessage: { en: "Last message", ar: "آخر رسالة" },
  watchedEmptyWa: {
    en: "No chats yet. Send a message in a chat, then press Sync chats.",
    ar: "لا محادثات بعد. أرسل رسالة في محادثة، ثم اضغط «مزامنة المحادثات».",
  },
  watchedEmptyTg: {
    en: "No chats yet. Add the bot to a group, then press Sync chats.",
    ar: "لا محادثات بعد. أضف البوت إلى مجموعة، ثم اضغط «مزامنة المحادثات».",
  },
  watchedEmptyFiltered: { en: "No chat matches this filter.", ar: "لا توجد محادثة مطابقة للتصفية." },
  sourcesLoadFailed: { en: "Could not load the chat list.", ar: "تعذر تحميل قائمة المحادثات." },

  serviceOfflineTitle: { en: "Connector service is offline", ar: "خدمة الربط متوقفة عن العمل" },
  serviceOfflineMsg: {
    en: "Linking and live message flow are paused. Nothing was lost — check the service and retry.",
    ar: "توقفت عملية الربط وتدفق الرسائل المباشر. لم يُفقد شيء — تحقق من الخدمة ثم أعد المحاولة.",
  },
  disconnectedToast: { en: "Channel disconnected", ar: "تم إلغاء ربط القناة" },

  // Task 2-a additions — honest connector-pipe feedback (live chips, listening
  // state, honest sync outcomes, relink hints)
  listeningNoMessages: { en: "Listening — no messages yet", ar: "بانتظار الرسائل — لا رسائل بعد" },
  liveChip: { en: "Live", ar: "نشط" },
  lastActivity: { en: "last activity", ar: "آخر نشاط" },
  liveNoActivity: { en: "Live · no activity yet", ar: "نشط · لا نشاط بعد" },
  watchingChats: { en: "watching {n} chats", ar: "يراقب {n} محادثات" },
  showLess: { en: "Show less", ar: "عرض أقل" },
  reconnectNeeded: { en: "Reconnect needed", ar: "مطلوب إعادة الربط" },
  serviceOnlineChip: { en: "Connector service online", ar: "خدمة الربط تعمل" },
  serviceOfflineChip: { en: "Connector service offline", ar: "خدمة الربط متوقفة" },
  manageInChannels: { en: "Manage in Channels", ar: "إدارة في القنوات" },
  connectOfflineHint: {
    en: "Connecting is paused until the connector service is back.",
    ar: "الربط متوقف إلى أن تعود خدمة الربط.",
  },
  checkConnection: { en: "Check connection", ar: "فحص الاتصال" },
  checkNoRuntime: { en: "No live link — reconnect the channel", ar: "لا يوجد ربط مباشر — أعد ربط القناة" },
  syncDoneTitle: { en: "Chats synced", ar: "تمت مزامنة المحادثات" },
  syncFailedTitle: { en: "Chat sync failed", ar: "فشلت مزامنة المحادثات" },
  ownPhoneNotCaptured: {
    en: "Messages sent from the linked phone itself are not captured — test from a different phone or number.",
    ar: "الرسائل المُرسلة من الهاتف المرتبط نفسه لا تُلتقط — جرّب الإرسال من هاتف أو رقم آخر.",
  },
  errConnectorRestarted: { en: "Connector restarted — relink required", ar: "أُعيد تشغيل خدمة الربط — أعد الربط من جديد" },

  // Task T-i18n additions — app shell & global search
  notifications: { en: "Notifications", ar: "الإشعارات" },
  allClear: { en: "All clear", ar: "لا توجد إشعارات" },
  // Match notifications in the bell (#36, D58)
  newMatchNotice: { en: "New match · score {score}", ar: "مطابقة جديدة · الدرجة {score}" },
  profile: { en: "Profile", ar: "الملف الشخصي" },
  lightMode: { en: "Light mode", ar: "الوضع الفاتح" },
  darkMode: { en: "Dark mode", ar: "الوضع الداكن" },
  searchDialogDescription: {
    en: "Search people, companies, opportunities, deals, tasks and inbox items",
    ar: "ابحث في الأشخاص والشركات والفرص والصفقات والمهام وعناصر صندوق الوارد",
  },
  noResults: { en: "No results.", ar: "لا توجد نتائج." },
  // #18 / #23 / #52 / #54 — global search states, mobile More nav, sign-in gate, MC entry
  searching: { en: "Searching…", ar: "جارٍ البحث…" },
  searchFailed: { en: "Search didn't go through. Try again.", ar: "تعذّر البحث. حاول مرة أخرى." },
  moreViews: { en: "More", ar: "المزيد" },
  missionControl: { en: "Mission Control", ar: "مركز التحكم" },
  signInPartnerGroup: { en: "Partner", ar: "الشريك" },
  signInAs: { en: "Sign in as {name}", ar: "الدخول باسم {name}" },
  quickActions: { en: "Quick actions", ar: "إجراءات سريعة" },
  tasks: { en: "Tasks", ar: "المهام" },
  deals: { en: "Deals", ar: "الصفقات" },
  referenceOptional: { en: "Reference (optional)", ar: "مرجع (اختياري)" },
  referencePlaceholder: { en: "Optional — auto-filled for WhatsApp and documents", ar: "اختياري — يُملأ تلقائيًا لواتساب والمستندات" },
  captureDialogSub: { en: "Paste or type what you heard, read, or received — it lands in your inbox and extraction runs automatically.", ar: "الصق أو اكتب ما سمعته أو قرأته أو استلمته — يصل إلى صندوق الوارد وتعمل المعالجة الآلية تلقائيًا." },

  // Task T-i18n additions — Network
  networkSub: {
    en: "See who knows them and who can introduce you.",
    ar: "اعرف من يعرفهم ومن يستطيع تعريفك بهم.",
  },
  introRequests: { en: "Introduction requests", ar: "طلبات التعريف" },
  viaLabel: { en: "via", ar: "عبر" },
  viaConnection: { en: "via connection", ar: "عبر وسيط" },
  moreContacts: { en: "more", ar: "آخرون" },
  noRelationships: { en: "No recorded relationships yet.", ar: "لا توجد علاقات مسجلة بعد." },
  directConnection: { en: "Direct connection", ar: "اتصال مباشر" },
  twoHops: { en: "2 hops", ar: "عبر وسيطين" },
  strengthLabel: { en: "strength", ar: "قوة العلاقة" },
  nameRequired: { en: "Name is required", ar: "الاسم مطلوب" },
  nameOnlyHint: { en: "Only a name is mandatory — enrich later.", ar: "الاسم فقط هو الإلزامي — أكمل بقية التفاصيل لاحقًا." },

  // Task T-i18n additions — Inbox & Opportunities
  originalContentPreserved: { en: "Original content (preserved)", ar: "المحتوى الأصلي (محفوظ)" },
  refShort: { en: "Ref", ar: "مرجع" },
  partnerShort: { en: "partner", ar: "الشريك" },
  fileReadFailed: { en: "Could not read the file", ar: "تعذّر قراءة الملف" },

  // Task T-i18n additions — Settings
  theme: { en: "Theme", ar: "السمة" },
  themeDarkHint: { en: "Dark surfaces with the same layout", ar: "أسطح داكنة بالتخطيط نفسه" },
  languageDirectionNote: { en: "English LTR · Arabic RTL", ar: "الإنجليزية LTR · العربية RTL" },
  policyPrivateRecords: {
    en: "PRIVATE records are visible only to their owner — enforced at the API, search, AI and export layers.",
    ar: "السجلات الخاصة لا يراها إلا مالكها — ويُفرض ذلك على مستوى الواجهة البرمجية والبحث والذكاء الاصطناعي والتصدير.",
  },
  policyLedgerAppendOnly: {
    en: "Ledger entries are append-only; financial history is never overwritten.",
    ar: "قيود السجل تُضاف فقط دون تعديل أو حذف؛ ولا يُكتب فوق التاريخ المالي أبدًا.",
  },
  policyAiUnverified: {
    en: "AI-extracted information is stored as UNVERIFIED evidence until a human confirms it.",
    ar: "المعلومات المستخرجة بالذكاء الاصطناعي تُحفظ كأدلة غير موثّقة إلى أن يؤكدها الإنسان.",
  },
  policyAuditTrail: {
    en: "All consequential actions (sharing, verification, ledger writes) are recorded in the audit trail.",
    ar: "كل الإجراءات الجوهرية (المشاركة والتوثيق والكتابة في السجل) تُسجَّل في سجل التدقيق.",
  },
  auditSub: { en: "Last 50 actions", ar: "آخر ٥٠ إجراءً" },
  auditFetchFailed: { en: "Could not load the audit trail. Try refreshing.", ar: "تعذّر تحميل سجل التدقيق. جرّب التحديث." },
  auditLoadMoreFailed: { en: "Could not load older actions. Try again.", ar: "تعذّر تحميل الإجراءات الأقدم. حاول مجددًا." },
  setupRequired: { en: "Link a channel first to get a token", ar: "اربط قناة أولاً للحصول على رمز" },
  tokenFetchFailed: { en: "Could not load the token. Try again.", ar: "تعذّر تحميل الرمز. حاول مجددًا." },
  automationNote: {
    en: "Use the Bearer header (tokens in URLs leak into logs). POST JSON: { content, channel, senderName, originalRef }.",
    ar: "استخدم ترويسة Bearer (الرموز في الروابط تتسرب إلى السجلات). أرسل POST بمحتوى JSON: ‏{ content, channel, senderName, originalRef }.",
  },

  // D19 — automation-first preferences (auto-save)
  // D37 setup card keys — still used by command-center.tsx until it is re-synced to U2 onboarding.
  setupCardTitle: { en: "Let NEXORA work for you", ar: "دع نيكسورا تعمل لأجلك" },
  setupCardSub: {
    en: "Connect WhatsApp or Telegram — watching, capture and extraction run on their own.",
    ar: "اربط واتساب أو تيليجرام — فالمتابعة والالتقاط والاستخراج تعمل من تلقاء نفسها.",
  },
  setupStep1: { en: "Link a channel", ar: "اربط قناة" },
  setupStep2: { en: "Chats are watched automatically", ar: "تُراقب المحادثات تلقائيًا" },
  setupStep3: { en: "Captures structure themselves", ar: "تُهيكل الالتقاطات نفسها" },
  setupCta: { en: "Connect a channel", ar: "اربط قناة" },
  setupDismiss: { en: "Dismiss", ar: "إخفاء" },
  prefsSection: { en: "Preferences", ar: "التفضيلات" },
  prefsSub: {
    en: "Saved automatically — every change applies instantly.",
    ar: "تُحفظ تلقائيًا — وكل تغيير يُطبَّق فورًا.",
  },
  prefAutoSync: { en: "Sync channels automatically", ar: "مزامنة القنوات تلقائيًا" },
  prefAutoSyncDesc: {
    en: "Chats and groups are discovered after linking and kept fresh — no button to press.",
    ar: "تُكتشف المحادثات والمجموعات بعد الربط ويُحدَّث تلقائيًا — دون أي زر.",
  },
  prefWatchMode: { en: "Watch mode for new chats", ar: "وضع المتابعة للمحادثات الجديدة" },
  prefWatchModeDesc: {
    en: "Applied to every chat discovered from your channels.",
    ar: "يُطبَّق على كل محادثة تُكتشف من قنواتك.",
  },
  prefAutoContacts: { en: "Create people from messages", ar: "إنشاء الأشخاص من الرسائل" },
  prefAutoContactsDesc: {
    en: "Senders on WhatsApp and Telegram are matched and added to People automatically — your channels are the source of truth.",
    ar: "يُطابَق مرسلو واتساب وتيليجرام ويُضافون إلى الأشخاص تلقائيًا — قنواتك هي مصدر الحقيقة.",
  },
  prefDefaultChannel: { en: "Default capture channel", ar: "قناة الالتقاط الافتراضية" },
  prefDefaultChannelDesc: {
    en: "The channel Quick Capture opens with.",
    ar: "القناة التي يبدأ بها الالتقاط السريع.",
  },
  prefsNotifications: { en: "Notifications", ar: "الإشعارات" },
  prefNotifyOverdue: { en: "Overdue follow-ups", ar: "المتابعات المتأخرة" },
  prefNotifyOverdueDesc: {
    en: "Show overdue follow-ups in the bell menu.",
    ar: "إظهار المتابعات المتأخرة في قائمة الجرس.",
  },
  prefNotifyCaptures: { en: "New captures", ar: "الالتقاطات الجديدة" },
  prefNotifyCapturesDesc: {
    en: "Show fresh captures in the bell menu.",
    ar: "إظهار الالتقاطات الجديدة في قائمة الجرس.",
  },
  prefSaving: { en: "Saving…", ar: "جارٍ الحفظ…" },
  prefSaved: { en: "Saved", ar: "تم الحفظ" },
  prefSaveFailed: {
    en: "Couldn't save — the previous value was restored.",
    ar: "تعذّر الحفظ — أُعيدت القيمة السابقة.",
  },
  prefLoadFailed: { en: "Could not load your preferences.", ar: "تعذّر تحميل تفضيلاتك." },
  // U2 — first-run onboarding checklist (supersedes the D37 setup card)

  // Journey/core-loop remediation (T3-A)
  matchesSection: { en: "Matches", ar: "المطابقات" },
  matchesEmptySheet: {
    en: "Nothing fits yet. New ads and requests are checked on their own.",
    ar: "لا شيء مناسب بعد. تُفحص الإعلانات والطلبات الجديدة تلقائيًا.",
  },
  createDealFromMatch: { en: "Create deal", ar: "إنشاء صفقة" },
  // "Deal done" sheet (D72) — one short form over the existing deal and ledger routes.
  dealDone: { en: "Deal done", ar: "تمّت الصفقة" },
  dealDoneSub: { en: "Record the sale and your fee in one step.", ar: "سجّل البيع وعمولتك في خطوة واحدة." },
  dealDonePrice: { en: "Sale price", ar: "سعر البيع" },
  dealDoneFee: { en: "Your fee", ar: "عمولتك" },
  dealDoneFeeRequired: { en: "Enter your fee: a number above zero.", ar: "أدخل عمولتك: رقم أكبر من صفر." },
  dealDonePriceInvalid: { en: "The sale price must be a number.", ar: "سعر البيع يجب أن يكون رقمًا." },
  dealDoneReceived: { en: "Fee received", ar: "تم استلام العمولة" },
  dealDoneReceivedHint: { en: "Turn on only if the money is already with you.", ar: "فعّله فقط إذا وصلك المبلغ." },
  dealDoneWho: { en: "Who gets the fee?", ar: "لمن العمولة؟" },
  dealDoneMe: { en: "Me 100%", ar: "أنا ١٠٠٪" },
  dealDoneHalf: { en: "Split 50/50 with my partner", ar: "مناصفة ٥٠/٥٠ مع شريكي" },
  dealDoneCannotUndo: { en: "Saved amounts cannot be changed or deleted.", ar: "المبالغ المحفوظة لا يمكن تعديلها أو حذفها." },
  dealDoneDetails: { en: "Details", ar: "التفاصيل" },
  dealDoneSavedSub: { en: "Marked as won. The fee is recorded.", ar: "حُدّدت ناجحة. وسُجّلت العمولة." },
  dealDoneStopped: { en: "Stopped: one step failed", ar: "توقّف الحفظ: فشلت خطوة" },
  dealDoneStoppedNote: {
    en: "Steps marked Done are recorded and cannot be undone. Nothing was tried again. Finish the rest in Details.",
    ar: "الخطوات التي عليها «تم» مسجَّلة ولا يمكن التراجع عنها. لم تُعَد أي محاولة. أكمل الباقي من التفاصيل.",
  },
  dealDoneStepDeal: { en: "Create the deal", ar: "إنشاء الصفقة" },
  dealDoneStepSplit: { en: "Set who gets the fee", ar: "تحديد لمن العمولة" },
  dealDoneStepEarned: { en: "Record the fee as earned", ar: "تسجيل العمولة كمكتسبة" },
  dealDoneStepPayment: { en: "Record the fee as received", ar: "تسجيل استلام العمولة" },
  dealDoneStepWon: { en: "Mark the deal as won", ar: "تحديد الصفقة كناجحة" },
  dealDoneStateDone: { en: "Done", ar: "تم" },
  dealDoneStateFailed: { en: "Failed", ar: "فشلت" },
  dealDoneStatePending: { en: "Not done", ar: "لم تُنفَّذ" },
  matchAcceptedDealHint: {
    en: "Next step: open either opportunity and create the deal from its Matches section.",
    ar: "الخطوة التالية: افتح إحدى الفرصتين وأنشئ الصفقة من قسم المطابقات فيها.",
  },
  linkOpportunity: { en: "Source opportunity (optional)", ar: "الفرصة المصدر (اختياري)" },
  selectOpportunityNone: { en: "No linked opportunity", ar: "بدون فرصة مرتبطة" },
  dealLinkedToast: { en: "Deal created and linked to the opportunity", ar: "أُنشئت الصفقة ورُبطت بالفرصة" },
  deleteTitle: { en: "Delete", ar: "حذف" },
  deleteTaskBody: { en: "The follow-up is removed permanently. This cannot be undone.", ar: "تُحذف المتابعة نهائيًا. لا يمكن التراجع عن هذا الإجراء." },
  deleteOpportunityTitle: { en: "Delete this opportunity?", ar: "حذف هذه الفرصة؟" },
  deleteOpportunityBody: {
    en: "The opportunity is removed permanently, together with its match suggestions and decisions. Linked deals keep their ledger — only the source link is cleared.",
    ar: "تُحذف الفرصة نهائيًا مع مقترحات المطابقة وقراراتها المتعلقة بها. تحتفظ الصفقات المرتبطة بسجلها — يُزال ربط الفرصة فقط.",
  },
  deleteContactTitle: { en: "Delete this contact?", ar: "حذف جهة الاتصال هذه؟" },
  deleteContactBody: {
    en: "The contact and their recorded relationships are removed permanently. Opportunities and captures keep their records — only the link is cleared.",
    ar: "تُحذف جهة الاتصال وعلاقاتها المسجلة نهائيًا. تحتفظ الفرص والالتقاطات بسجلاتها — يُزال الربط فقط.",
  },
  opportunityDeleted: { en: "Opportunity deleted", ar: "تم حذف الفرصة" },
  contactDeleted: { en: "Contact deleted", ar: "تم حذف جهة الاتصال" },
  captureRequired: { en: "Add a note first — what did you hear, read or discuss?", ar: "أضف ملاحظة أولًا — ماذا سمعت أو قرأت أو ناقشت؟" },
  capturePlaceholder: {
    en: "e.g. Fahad is looking for a logistics partner in Jeddah",
    ar: "مثال: فهد يبحث عن شريك لوجستي في جدة",
  },
  draftPersonChip: { en: "From the capture", ar: "من الالتقاط" },
  draftPersonUnlinked: {
    en: "Not in your people yet — add them from People to link this opportunity.",
    ar: "ليس ضمن أشخاصك بعد — أضفه من قسم الأشخاص لربط هذه الفرصة.",
  },
  relatedOpportunity: { en: "Related opportunity (optional)", ar: "فرصة مرتبطة (اختياري)" },
  draftVerified: { en: "Verified", ar: "موثّقة" },

  // D42 int-file-storage — original capture file download (inbox detail sheet)
  downloadOriginalFile: { en: "Download the original file", ar: "تنزيل الملف الأصلي" },
  fileDownloadFailed: { en: "Could not download the file", ar: "تعذّر تنزيل الملف" },
  unitBytes: { en: "B", ar: "ب" },
  unitKb: { en: "KB", ar: "ك.ب" },
  unitMb: { en: "MB", ar: "م.ب" },

  // Bulk selection (design audit #8 — Origin-UI row-selection pattern)
  selectMode: { en: "Select", ar: "تحديد" },
  selectDone: { en: "Done", ar: "تم" },
  // Opportunities: mobile filter sheet + form disclosure (#57, #59)
  filtersLabel: { en: "Filters", ar: "التصفية" },
  moreDetails: { en: "More details", ar: "المزيد من التفاصيل" },
  fewerDetails: { en: "Fewer details", ar: "تفاصيل أقل" },
  priorityLabelAria: { en: "Priority", ar: "الأولوية" },
  rowActions: { en: "Actions", ar: "إجراءات" },
  openLinkedOpportunity: { en: "Open linked opportunity", ar: "فتح الفرصة المرتبطة" },
  selectAll: { en: "Select all", ar: "تحديد الكل" },
  archiveSelected: { en: "Archive", ar: "أرشفة" },
  deleteSelected: { en: "Delete", ar: "حذف" },
  bulkDeleteTitle: { en: "Delete the selected opportunities?", ar: "حذف الفرص المحددة؟" },
  bulkDeleteBody: {
    en: "They are removed permanently, together with their match suggestions. Linked deals keep their ledger — only the source links are cleared.",
    ar: "تُحذف نهائيًا مع مقترحات المطابقة الخاصة بها. تحتفظ الصفقات المرتبطة بسجلها — يُزال الربط بالفرصة فقط.",
  },

  // Keyboard shortcuts (U1) — app-wide j/k roving, / search, g+digit views, ? sheet
  shortcutsTitle: { en: "Keyboard shortcuts", ar: "اختصارات لوحة المفاتيح" },
  shortcutsDesc: {
    en: "Move through NEXORA with the keyboard — shortcuts pause while you type.",
    ar: "تنقّل في نيكسورا بلوحة المفاتيح — وتتوقف الاختصارات أثناء الكتابة.",
  },
  shortcutsNavSection: { en: "Navigation", ar: "التنقل" },
  shortcutsSearchSection: { en: "Search", ar: "البحث" },
  shortcutsViewsSection: { en: "Views", ar: "الواجهات" },
  scNextItem: { en: "Next item", ar: "العنصر التالي" },
  scPrevItem: { en: "Previous item", ar: "العنصر السابق" },
  scOpenItem: { en: "Open the selected item", ar: "فتح العنصر المحدد" },
  scDialogs: { en: "Close dialogs and menus", ar: "إغلاق الحوارات والقوائم" },
  scSearch: { en: "Open search", ar: "فتح البحث" },
  scViewSwitch: { en: "Go to a view", ar: "الانتقال إلى واجهة" },
  scThen: { en: "then", ar: "ثم" },
} as const;

export type DictKey = keyof typeof dict;

/** Stable per-language translator cache. `makeT` used to return a fresh
 *  closure per call, which made any `useEffect` keyed on `t` re-fire on
 *  every render (the TopBar notification effect became a ~22 req/s
 *  fetch loop). With the cache, `makeT(lang)` returns the SAME function
 *  reference for a given language, so `[t]` deps are stable. */
const T_CACHE = new Map<Lang, (key: DictKey) => string>();

export function makeT(lang: Lang): (key: DictKey) => string {
  let fn = T_CACHE.get(lang);
  if (!fn) {
    fn = (key: DictKey): string => dict[key][lang];
    T_CACHE.set(lang, fn);
  }
  return fn;
}

/** Arabic-Indic digits — the display-script counterpart of money.ts's ar-SA
 *  Intl formatting (ر.س ٤٬٠٠٠, never SAR 4000 next to ر.س ٤٬٠٠٠). Raw JSX
 *  numbers rendered in Arabic views must go through this so a view never
 *  mixes digit scripts. DISPLAY ONLY: never ids, input values, or payloads. */
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function localDigits(lang: Lang, value: number | string): string {
  const s = String(value);
  if (lang !== "ar") return s;
  return s.replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

/** Localized percent — Arabic-Indic digits with the Arabic percent sign (٪),
 *  never a Latin % beside Arabic digits. */
export function localPercent(lang: Lang, value: number | string): string {
  return `${localDigits(lang, value)}${lang === "ar" ? "٪" : "%"}`;
}

export const langMeta: Record<Lang, { label: string; dir: "ltr" | "rtl" }> = {
  en: { label: "English", dir: "ltr" },
  ar: { label: "العربية", dir: "rtl" },
};

/** Bilingual record-content pick (D23). Records may carry an Arabic mirror
 *  column (titleAr, nameAr…) next to the captured original. In AR views the
 *  mirror wins when present; otherwise the original shows as captured —
 *  user data is never machine-translated, and `dir="auto"` handles script
 *  alignment at the render site. Null-safe on both sides. */
export function biText(
  lang: Lang,
  base: string | null | undefined,
  ar: string | null | undefined,
): string | null {
  if (lang === "ar" && ar) return ar;
  return base ?? ar ?? null;
}

/* ---------------- bilingual vocabularies (seed-authored values) ---------------- */

/**
 * Curated word-level vocabularies for values the seed authors in a small
 * closed set (places, tags). Bidirectional: a value stored in either language
 * resolves to the requested one, so the mixed-language seed (Riyadh / جدة)
 * renders natively everywhere. Anything outside the map passes through
 * verbatim — user-entered data is never machine-translated (same contract
 * as biText). Word-level curation only; sentences are never mapped.
 */
const PLACE_VOCAB: { en: string; ar: string }[] = [
  { en: "Riyadh", ar: "الرياض" },
  { en: "Jeddah", ar: "جدة" },
  { en: "Dammam", ar: "الدمام" },
  { en: "Khobar", ar: "الخبر" },
  { en: "Jubail", ar: "الجبيل" },
  { en: "Dubai", ar: "دبي" },
  { en: "GCC", ar: "الخليج" },
];

/** Company industries — seed-authored closed set. */
const INDUSTRY_VOCAB: { en: string; ar: string }[] = [
  { en: "Business Intermediation", ar: "الوساطة التجارية" },
  { en: "Cold Chain Logistics", ar: "لوجستيات سلسلة التبريد" },
  { en: "Construction", ar: "الإنشاءات" },
  { en: "Financial Technology", ar: "التقنية المالية" },
  { en: "Food Manufacturing", ar: "الصناعات الغذائية" },
  { en: "General Trading", ar: "التجارة العامة" },
  { en: "Healthcare", ar: "الرعاية الصحية" },
  { en: "IT Services & Consulting", ar: "خدمات واستشارات تقنية المعلومات" },
  { en: "Legal Services", ar: "الخدمات القانونية" },
  { en: "Logistics & Supply Chain", ar: "الخدمات اللوجستية وسلسلة الإمداد" },
  { en: "Metals Trading", ar: "تجارة المعادن" },
  { en: "Real Estate", ar: "العقارات" },
  { en: "Retail", ar: "التجزئة" },
  { en: "Venture Capital", ar: "رأس المال المخاطر" },
];

const TAG_VOCAB: { en: string; ar: string }[] = [
  { en: "advisor", ar: "مستشار" },
  { en: "buyer", ar: "مشترٍ" },
  { en: "cold-chain", ar: "سلسلة تبريد" },
  { en: "compliance", ar: "امتثال" },
  { en: "construction", ar: "إنشاءات" },
  { en: "customs", ar: "جمارك" },
  { en: "decision-maker", ar: "صانع قرار" },
  { en: "distributor", ar: "موزّع" },
  { en: "fintech", ar: "تقنية مالية" },
  { en: "fmcg", ar: "سلع استهلاكية" },
  { en: "food", ar: "أغذية" },
  { en: "food-export", ar: "تصدير أغذية" },
  { en: "gcc", ar: "دول الخليج" },
  { en: "healthcare", ar: "رعاية صحية" },
  { en: "intermediary", ar: "وسيط" },
  { en: "investor", ar: "مستثمر" },
  { en: "itservices", ar: "خدمات تقنية" },
  { en: "key-account", ar: "حساب رئيسي" },
  { en: "legal", ar: "شؤون قانونية" },
  { en: "logistics", ar: "لوجستيات" },
  { en: "marketing", ar: "تسويق" },
  { en: "metals", ar: "معادن" },
  { en: "operations", ar: "عمليات" },
  { en: "payments", ar: "مدفوعات" },
  { en: "procurement", ar: "مشتريات" },
  { en: "realestate", ar: "عقارات" },
  { en: "recycling", ar: "تدوير" },
  { en: "retail", ar: "تجزئة" },
  { en: "saas", ar: "برمجيات كخدمة" },
  { en: "uae", ar: "الإمارات" },
  { en: "vc", ar: "رأس مال مخاطر" },
  { en: "warehouse", ar: "مستودع" },
  { en: "warehousing", ar: "تخزين" },
];

function vocabLabel(value: string, lang: Lang, table: { en: string; ar: string }[]): string {
  const v = value.trim();
  if (!v) return value;
  const hit = table.find((e) => e.en.toLowerCase() === v.toLowerCase() || e.ar === v);
  return hit ? (lang === "ar" ? hit.ar : hit.en) : value;
}

/** Place names (city fields) — bidirectional, verbatim fallback. */
export function placeLabel(value: string, lang: Lang): string {
  return vocabLabel(value, lang, PLACE_VOCAB);
}

/** Multi-token place strings ("Riyadh / Dammam") — each token maps through
 *  the place vocabulary independently; unmatched tokens stay verbatim. */
export function placeListLabel(value: string, lang: Lang): string {
  return value
    .split(/\s*\/\s*/)
    .map((tok) => vocabLabel(tok, lang, PLACE_VOCAB))
    .join(" / ");
}

/** Company industries — bidirectional, verbatim fallback. */
export function industryLabel(value: string, lang: Lang): string {
  return vocabLabel(value, lang, INDUSTRY_VOCAB);
}

/** Tag chips (contact tags) — bidirectional, verbatim fallback. */
export function tagLabel(value: string, lang: Lang): string {
  return vocabLabel(value, lang, TAG_VOCAB);
}

/** Capture/opportunity sources. Stored values are lowercase English keys
 *  ("whatsapp", "referral"…); raw keys read as leaks inside the Arabic UI, so
 *  known sources get their bilingual label and anything else stays verbatim
 *  (free-text sources are user data, never mangled). Shared by the
 *  opportunities view and the CSV export (B2) — one vocabulary, two surfaces. */
const SOURCE_VOCAB: Record<string, { en: string; ar: string }> = {
  whatsapp: { en: "WhatsApp", ar: "واتساب" },
  telegram: { en: "Telegram", ar: "تيليجرام" },
  email: { en: "Email", ar: "بريد إلكتروني" },
  voice: { en: "Voice note", ar: "رسالة صوتية" },
  document: { en: "Document", ar: "مستند" },
  manual: { en: "Manual", ar: "إدخال يدوي" },
  referral: { en: "Referral", ar: "إحالة" },
};

/** Source cell — "—" for absent, bilingual label for known keys, verbatim otherwise. */
export function sourceLabel(value: string | null | undefined, lang: Lang): string {
  if (!value) return "—";
  // A collected Haraj listing stores its pointer URL as the source (D67).
  if (harajListingUrl(value)) return lang === "ar" ? "حراج" : "Haraj";
  const known = SOURCE_VOCAB[value.trim().toLowerCase()];
  return known ? known[lang] : value;
}

/* ---------------- opportunity timeline (canonical keys, D25) ---------------- */

/**
 * Opportunity timelines use canonical keys (IMMEDIATE, ROLLING, Q1_2027,
 * H1_2027, FY_2027) authored by the form Select and the seed. This renderer
 * localizes the canonical set — legacy seed spellings resolve through the
 * alias table so persisted Match params stay bilingual until the next engine
 * recompute. Anything outside the map is free text (captured AI extraction or
 * user input) and passes through verbatim — same contract as biText.
 */
const TIMELINE_ALIASES: Record<string, string> = {
  Immediate: "IMMEDIATE",
  Rolling: "ROLLING",
  "Q1 2027": "Q1_2027",
  "H1 2027": "H1_2027",
  "2027": "FY_2027",
  "الربع الأول 2027": "Q1_2027",
};

/** Canonical timeline keys the form Select authors (order = display order). */
export const TIMELINE_OPTIONS = ["IMMEDIATE", "ROLLING", "Q1_2027", "H1_2027", "FY_2027"] as const;

const QUARTER_NAMES_AR = ["الأول", "الثاني", "الثالث", "الرابع"];

export function timelineLabel(value: string, lang: Lang): string {
  const v = value.trim();
  if (!v) return value;
  const key = TIMELINE_ALIASES[v] ?? v;
  if (key === "IMMEDIATE") return lang === "ar" ? "فوري" : "Immediate";
  if (key === "ROLLING") return lang === "ar" ? "مستمر" : "Rolling";
  const m = /^(Q[1-4]|H[12]|FY)_(\d{4})$/.exec(key);
  if (m) {
    const yr = localDigits(lang, m[2]);
    if (lang === "ar") {
      if (m[1].startsWith("Q")) return `الربع ${QUARTER_NAMES_AR[Number(m[1][1]) - 1]} ${yr}`;
      if (m[1] === "FY") return `عام ${yr}`;
      return `${m[1] === "H1" ? "النصف الأول" : "النصف الثاني"} ${yr}`;
    }
    return m[1] === "FY" ? m[2] : `${m[1]} ${m[2]}`;
  }
  return value;
}

/* ---------------- server error messages (client-side i18n) ---------------- */

/**
 * The 403 message the CSRF double-submit guard throws (D45). Exported as the
 * single client-side literal: SERVER_ERRORS localizes it and api-client
 * matches it to trigger its one-shot re-fetch-and-retry self-heal. Must stay
 * identical to CSRF_ERROR in src/lib/session.ts (pinned by unit test).
 */
export const CSRF_ERROR = "Invalid CSRF token";

/**
 * KNOWN server/API error strings → bilingual. The server speaks English (API
 * contract); AR users see these localized at the client boundary (api-client,
 * the AI stream consumer and the sign-in gate route through this). Unknown
 * messages pass through unchanged — never guess at a translation.
 */
const SERVER_ERRORS: Record<string, { en: string; ar: string }> = {
  "Too many attempts. Try again in a few minutes.": {
    en: "Too many attempts. Try again in a few minutes.",
    ar: "محاولات كثيرة جدًا. حاول مجددًا بعد بضع دقائق.",
  },
  "Connector service is offline": {
    en: "Connector service is offline",
    ar: "خدمة الربط متوقفة عن العمل",
  },
  "WhatsApp is not connected": {
    en: "WhatsApp is not connected",
    ar: "واتساب غير متصل",
  },
  "No active runtime for this connection": {
    en: "No active runtime for this connection",
    ar: "لا يوجد اتصال مباشر لهذه القناة",
  },
  "Unknown user": { en: "Unknown user", ar: "مستخدم غير معروف" },
  "Message required": { en: "Message required", ar: "الرسالة مطلوبة" },
  "I could not process that. Please try again.": {
    en: "I could not process that. Please try again.",
    ar: "لم أتمكن من معالجة ذلك. حاول مرة أخرى.",
  },
  "Stream unavailable": { en: "Stream unavailable", ar: "البث غير متاح" },
  "Invalid status": { en: "Invalid status", ar: "حالة غير صالحة" },
  "Request failed": { en: "Request failed", ar: "فشل الطلب" },
  // Rate limiting / transport
  "Too many requests — slow down.": {
    en: "Too many requests — slow down.",
    ar: "طلبات كثيرة — تمهّل قليلًا.",
  },
  "Internal server error": { en: "Internal server error", ar: "خطأ داخلي في الخادم" },
  // Same-origin CSRF guard (D39)
  "Cross-origin request rejected": {
    en: "Cross-origin request rejected",
    ar: "طلب من مصدر غير موثوق — تم رفضه.",
  },
  // CSRF double-submit guard (D45) — must equal CSRF_ERROR in
  // src/lib/session.ts (the thrown 403 message) and the match key in
  // api-client's self-heal; pinned by tests/csrf-token.test.ts.
  [CSRF_ERROR]: {
    en: CSRF_ERROR,
    ar: "رمز الحماية غير صالح — حدّث الصفحة وأعد المحاولة.",
  },
  // Document / voice ingestion
  "Transcription returned no text": {
    en: "Transcription returned no text",
    ar: "لم يُرجع تحويل الصوت أي نص",
  },
  "Legacy .doc is not supported — save as .docx or PDF": {
    en: "Legacy .doc is not supported — save as .docx or PDF",
    ar: "صيغة .doc القديمة غير مدعومة — احفظ الملف بصيغة .docx أو PDF",
  },
  // Deal ledger / commissions
  "Deal has financial history. Close it instead of deleting — ledger entries are immutable.": {
    en: "Deal has financial history. Close it instead of deleting — ledger entries are immutable.",
    ar: "للصفقة سجل مالي. أغلقها بدلًا من حذفها — قيود السجل المالي غير قابلة للتغيير.",
  },
  "Define a commission agreement before recording earned commissions": {
    en: "Define a commission agreement before recording earned commissions",
    ar: "حدّد اتفاقية العمولة قبل تسجيل العمولات المكتسبة",
  },
  "Commission percentages exceed 100%": {
    en: "Commission percentages exceed 100%",
    ar: "نسب العمولة تتجاوز ١٠٠٪",
  },
  "Amount must be positive": { en: "Amount must be positive", ar: "يجب أن يكون المبلغ موجبًا" },
  // Request validation (D51) — every 400 the shared body parser can answer
  "Invalid JSON body": { en: "The request could not be read. Try again.", ar: "تعذّرت قراءة الطلب. حاول مرة أخرى." },
  "Invalid request body": { en: "Some of the details entered are not valid", ar: "بعض البيانات المدخلة غير صالحة" },
  "Title is required": { en: "Title is required", ar: "العنوان مطلوب" },
  "Name is required": { en: "Name is required", ar: "الاسم مطلوب" },
  "Invalid value": { en: "Enter a valid deal value", ar: "أدخل قيمة صحيحة للصفقة" },
  "Invalid budget": { en: "Enter a valid budget", ar: "أدخل ميزانية صحيحة" },
  "Invalid amount": { en: "Enter a valid amount", ar: "أدخل مبلغًا صحيحًا" },
  "Amount required": { en: "Amount is required", ar: "المبلغ مطلوب" },
  "Amount exceeds the maximum of 21,474,836.47": {
    en: "Amount exceeds the maximum of 21,474,836.47",
    ar: "المبلغ يتجاوز الحد الأقصى المسموح به: ٢١٬٤٧٤٬٨٣٦٫٤٧",
  },
  "Invalid ledger type": { en: "Choose a valid entry type", ar: "اختر نوع قيد صالحًا" },
  "Ledger currency must match the deal currency": {
    en: "Ledger entries must use the deal's currency",
    ar: "يجب أن تكون قيود السجل بعملة الصفقة نفسها",
  },
  "Splits required": { en: "Add at least one partner share", ar: "أضف حصة شريك واحد على الأقل" },
  "Invalid percent": { en: "Each share must be a whole number from 0 to 100", ar: "يجب أن تكون كل حصة عددًا صحيحًا من ٠ إلى ١٠٠" },
  "Invalid split partner": { en: "That partner is not part of this workspace", ar: "هذا الشريك ليس ضمن مساحة العمل" },
  "Duplicate split partner": { en: "Each partner can appear only once in the split", ar: "لا يمكن إدراج الشريك نفسه أكثر من مرة في التقسيم" },
  "Invalid commission basis": { en: "Choose a valid commission basis", ar: "اختر أساسًا صالحًا لاحتساب العمولة" },
  "Invalid opportunity reference": { en: "That opportunity is not available", ar: "هذه الفرصة غير متاحة" },
  "Invalid currency": { en: "Choose a valid currency", ar: "اختر عملة صالحة" },
  "Invalid category": { en: "Choose a valid category", ar: "اختر فئة صالحة" },
  "Invalid priority": { en: "Choose a valid priority", ar: "اختر أولوية صالحة" },
  "Invalid visibility": { en: "Choose who can see this record", ar: "اختر من يمكنه رؤية هذا السجل" },
  "Invalid language": { en: "Choose a valid language", ar: "اختر لغة صالحة" },
  "Invalid due date": { en: "Enter a valid due date", ar: "أدخل تاريخ استحقاق صحيحًا" },
  "Invalid assignee": { en: "That person cannot be assigned tasks here", ar: "لا يمكن إسناد المهام إلى هذا الشخص هنا" },
  // Captures, evidence notes (D59)
  "Content is required": { en: "Write something first", ar: "اكتب المحتوى أولًا" },
  "Invalid channel": { en: "Choose a valid channel", ar: "اختر قناة صالحة" },
  "Invalid date": { en: "Enter a valid date", ar: "أدخل تاريخًا صحيحًا" },
  "Invalid subject type": { en: "A note cannot be attached to this kind of record", ar: "لا يمكن إرفاق ملاحظة بهذا النوع من السجلات" },
  // Channels / connections
  "This channel is already connected": {
    en: "This channel is already connected",
    ar: "هذه القناة متصلة بالفعل",
  },
  "A valid phone number is required": {
    en: "A valid phone number is required",
    ar: "رقم هاتف صالح مطلوب",
  },
  "Pairing codes apply to WhatsApp only": {
    en: "Pairing codes apply to WhatsApp only",
    ar: "أكواب الإقران خاصة بواتساب فقط",
  },
  "Disconnect the channel before removing it": {
    en: "Disconnect the channel before removing it",
    ar: "افصل القناة قبل إزالتها",
  },
  "token is required for Telegram (paste the BotFather token)": {
    en: "token is required for Telegram (paste the BotFather token)",
    ar: "الرمز مطلوب لتيليجرام (الصق رمز BotFather)",
  },
  // Ownership guards
  "Only the owner can edit/delete this opportunity": {
    en: "Only the owner can edit/delete this opportunity",
    ar: "مالك الفرصة فقط يمكنه تعديلها أو حذفها",
  },
  // The server emits the ownership guard as separate edit/delete strings
  // (opportunities/[id]/route.ts) — map each so the guard is live in AR.
  "Only the owner can edit this opportunity": {
    en: "Only the owner can edit this opportunity",
    ar: "مالك الفرصة فقط يمكنه تعديلها",
  },
  "Only the owner can delete this opportunity": {
    en: "Only the owner can delete this opportunity",
    ar: "مالك الفرصة فقط يمكنه حذفها",
  },
  "Only the owner can edit this contact": {
    en: "Only the owner can edit this contact",
    ar: "مالك جهة الاتصال فقط يمكنه تعديلها",
  },
  // Contact merge (B3) — validation guards from /api/contacts/merge
  "A contact cannot be merged with itself": {
    en: "A contact cannot be merged with itself",
    ar: "لا يمكن دمج جهة الاتصال مع نفسها",
  },
  "Both contacts must be yours to merge them": {
    en: "Both contacts must be yours to merge them",
    ar: "يجب أن تكون جهتا الاتصال ملكك لدمجهما",
  },
  "Only the author can remove an evidence note": {
    en: "Only the author can remove an evidence note",
    ar: "كاتب الملاحظة فقط يمكنه إزالتها",
  },
  // Request bodies are bounded (D75) — the generic 413 of the shared body parser.
  "Message too long": {
    en: "Message too long",
    ar: "الرسالة طويلة جدًا",
  },
  "Request body too large": {
    en: "Request body too large",
    ar: "حجم الطلب كبير جدًا",
  },
  "Invalid related record": {
    en: "That linked record is not available",
    ar: "السجل المرتبط غير متاح",
  },
  // Matching / sync
  "Matched opportunities not found": {
    en: "Matched opportunities not found",
    ar: "لم يتم العثور على الفرص المتطابقة",
  },
  "Sync failed": { en: "Sync failed", ar: "فشلت المزامنة" },
};

/** Dynamic document-error prefixes (api/inbox/document) — the file name is
 *  interpolated by the server, so the exact-match table can't cover them.
 *  Each rule takes the text AFTER the prefix and renders the Arabic sentence;
 *  English keeps the server's original wording (API contract is English). */
const SERVER_ERROR_PREFIXES: Array<{ prefix: string; renderAr: (rest: string) => string }> = [
  {
    // `No readable text found in <name> (scanned image PDFs are not OCR-ready yet)`
    // The parenthetical tail is the server's static wording — re-authored in
    // Arabic below rather than translated inline; strip it before naming the file.
    prefix: "No readable text found in ",
    renderAr: (rest) => {
      const name = rest.replace(/ \(scanned image PDFs are not OCR-ready yet\)$/, "");
      return `لم يُعثر على نص قابل للقراءة في ${name} (ملفات PDF الممسوحة ضوئيًا لا تدعم التعرّف الضوئي بعد)`;
    },
  },
  {
    // `Could not read <name> — <parser detail>` — the detail after the dash is a
    // raw library message; Arabic keeps the clean sentence and drops it.
    prefix: "Could not read ",
    renderAr: (rest) => `تعذّرت قراءة ${rest.split(" — ")[0]}`,
  },
];

export function serverMessage(msg: string, lang: Lang): string {
  const known = SERVER_ERRORS[msg];
  if (known) return known[lang];
  // Dynamic document errors — extract the file name and localize (AR only).
  if (lang === "ar") {
    for (const rule of SERVER_ERROR_PREFIXES) {
      if (msg.startsWith(rule.prefix)) return rule.renderAr(msg.slice(rule.prefix.length));
    }
  }
  // "Request failed (429)" → "فشل الطلب (٤٢٩)" — status digit localized in AR.
  const failed = /^Request failed \((\d+)\)$/.exec(msg);
  if (failed) {
    return lang === "ar" ? `فشل الطلب (${localDigits("ar", failed[1])})` : msg;
  }
  return msg;
}
