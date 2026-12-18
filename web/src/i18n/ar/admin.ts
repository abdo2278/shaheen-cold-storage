/**
 * Arabic strings for admin: admin, settings.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const arAdmin: Record<string, unknown> = {
  "admin": {
    "loading": "جارٍ التحميل…",
    "cancel": "إلغاء",
    "confirm": "تأكيد",
    "forbidden": "هذه الشاشة ليست لدورك.",
    "queue": {
      "title": "قائمة الموافقات",
      "waiting": "{{count}} في الانتظار، أقدمها {{hours}} ساعة",
      "late": "أقدم طلب ينتظر {{hours}} ساعة",
      "empty": "لا شيء في الانتظار.",
      "chamber": "العنبر",
      "selectChamber": "تحديد الكل",
      "clearChamber": "إلغاء التحديد",
      "produced": "الإنتاج",
      "expires": "الانتهاء",
      "asked": "المطلوب",
      "available": "المتاح الآن",
      "permit": "الإذن",
      "selected": "{{count}} محدد · {{cartons}} كرتونة",
      "approve": "موافقة",
      "reject": "رفض",
      "confirmApprove": "تأكيد الموافقة",
      "confirmReject": "تأكيد الرفض",
      "note": "ملاحظة (اختياري)",
      "reason": "السبب",
      "result": "النتيجة",
      "approved": "تمت الموافقة على {{count}} · {{cartons}} كرتونة",
      "rejected": "تم رفض {{count}}",
      "item": "الصنف",
      "receiver": "المستلم",
      "storekeeper": "أمين المخزن",
      "lines": "السطور",
      "permitLines": "سطور الإذن",
      "permitNote": "ملاحظة الاعتماد (اختياري)",
      "permitReason": "سبب الرفض",
      "permitDecided": "تم اعتماد الإذن",
      "permitRejected": "تم رفض الإذن"
    },
    "reports": {
      "title": "التقارير",
      "turnover": "معدل الدوران",
      "age": "متوسط العمر (يوم)",
      "expired": "كراتين منتهية",
      "perDay": "صرف في اليوم",
      "aging": "الطلبات المنتظرة",
      "chamber": "العنبر",
      "count": "العدد",
      "oldest": "الأقدم (ساعة)",
      "permitGaps": "أرقام الإذن الناقصة",
      "chamberId": "العنبر",
      "year": "السنة",
      "check": "فحص",
      "gapResult": "من {{start}} إلى {{end}} · استُخدم {{used}} · ناقص {{missing}}",
      "expiry": "الصلاحية",
      "reconciliation": "المطابقة اليومية",
      "reconciliationNote": "أرقام النظام لهذا اليوم، تُقارن بورقة الإكسل.",
      "line": "البند",
      "cartons": "كراتين",
      "opening": "الرصيد الافتتاحي",
      "inflow": "وارد",
      "outflow": "صادر",
      "adjustmentIn": "تسوية وارد",
      "adjustmentOut": "تسوية صادر",
      "reversal": "عكس",
      "closing": "الرصيد الختامي",
      "produced": "الإنتاج",
      "expires": "الانتهاء",
      "daysLeft": "الأيام المتبقية",
      "item": "الصنف",
      "daysOverdue": "متأخر {{days}} يوم",
      "expiryLead": "الترتيب بالأقرب انتهاءً: ابدأ بصرف أول سطر، والمنتهي يُسحب قبل أن يخرج غيره.",
      "band": "الصلاحية",
      "print": "طباعة التقرير",
      "movementsTitle": "حركات حسب المدة",
      "returned": "مرتجع",
      "storekeeperTitle": "أمين المخزن",
      "excel": "إكسل",
      "excelStock": "إكسل — المخزون",
      "excelDailyManagement": "إكسل — التقرير الإداري",
      "excelExpiry": "إكسل — الصلاحية",
      "groupBy": "التجميع",
      "read": "اعرض",
      "totals": "الإجمالي",
      "rangeNote": "من {{from}} إلى {{to}}",
      "pickStorekeeper": "اختر أمين المخزن",
      "rangeInverted": "تاريخ البداية بعد تاريخ النهاية. اختر مدى صحيحًا.",
      "group": {
        "day": "باليوم",
        "item": "بالصنف",
        "warehouse": "بالعنبر",
        "type": "بالنوع",
        "destination": "بالوجهة"
      },
      "movementType": {
        "inflow": "وارد",
        "outflow": "صادر",
        "return": "مرتجع",
        "adjustment": "تسوية",
        "reversal": "عكس"
      },
      "movementCol": {
        "day": "اليوم",
        "item": "الصنف",
        "warehouse": "العنبر",
        "type": "النوع",
        "key": "المدة",
        "inflow": "وارد",
        "outflow": "صادر",
        "adjustmentIn": "تسوية وارد",
        "adjustmentOut": "تسوية صادر",
        "reversal": "عكس",
        "net": "الصافي",
        "destination": "الوجهة"
      },
      "keeper": {
        "submissions": "صرفيات",
        "approvals": "موافقات",
        "rejections": "مرفوض",
        "adjustments": "تسويات"
      },
      "daily": {
        "title": "الحركة اليومية",
        "mode": "القراءة",
        "modeDay": "يوم واحد",
        "modeRange": "فترة",
        "from": "من",
        "to": "إلى",
        "printNote": "في الطباعة تبدأ كل صفحة بيوم واحد، واليوم الذي لم تحدث فيه حركة لا يُطبع.",
        "day": "اليوم",
        "read": "اعرض",
        "item": "الصنف",
        "inflow": "وارد",
        "outflow": "صادر",
        "returned": "مرتجع",
        "total": "إجمالي الكراتين",
        "sum": "الإجمالي",
        "hint": "اختر يوماً أو فترة ثم اعرض الحركة.",
        "empty": "لا توجد حركات مسجّلة في هذا اليوم."
      },
      "slowTitle": "أصناف راكدة",
      "slowLead": "دفعات عليها رصيد ومافيش صادر منها من {{days}} يوم أو أكثر، جنب تاريخ انتهائها. القائمة للقراءة فقط، ومدة الركود إعداد في الإعدادات.",
      "slowEmpty": "مفيش دفعة عليها رصيد وراكدة {{days}} يوم أو أكثر.",
      "slowLastOut": "آخر صادر",
      "slowNever": "مفيش صادر",
      "slowIdle": "أيام بلا صادر",
      "openBatch": "افتح الدفعة في المخزون"
    },
    "audit": {
      "lead": "كل عملية حصلت في النظام: مين عملها، وإمتى، وعلى أي سجل.",
      "title": "سجل التدقيق",
      "filterBy": "فلترة بتاريخ السجل",
      "from": "من",
      "to": "إلى",
      "refresh": "تحديث",
      "count_zero": "لا سطور",
      "count_one": "سطر واحد",
      "count_two": "سطران",
      "count_few": "{{count}} سطور",
      "count_many": "{{count}} سطراً",
      "count_other": "{{count}} سطر",
      "when": "الوقت",
      "who": "من",
      "action": "الإجراء",
      "entity": "السجل",
      "verify": "تحقّق من السجل",
      "verifying": "جارٍ التحقق…",
      "verifyOk_one": "السجل سليم: سطر واحد تحققنا منه وكل رابط في مكانه.",
      "verifyOk_two": "السجل سليم: سطران تحققنا منهما وكل رابط في مكانه.",
      "verifyOk_few": "السجل سليم: {{count}} سطور تحققنا منها وكل رابط في مكانه.",
      "verifyOk_many": "السجل سليم: {{count}} سطراً تحققنا منها وكل رابط في مكانه.",
      "verifyOk_other": "السجل سليم: {{count}} سطر تحققنا منه وكل رابط في مكانه.",
      "verifyBroken_one": "السجل مكسور عند السطر {{id}}: لا سطر سليم قبله.",
      "verifyBroken_two": "السجل مكسور عند السطر {{id}}: سطران سليمان قبله.",
      "verifyBroken_few": "السجل مكسور عند السطر {{id}}: {{count}} سطور سليمة قبله.",
      "verifyBroken_many": "السجل مكسور عند السطر {{id}}: {{count}} سطراً سليماً قبله.",
      "verifyBroken_other": "السجل مكسور عند السطر {{id}}: {{count}} سطر سليم قبله.",
      "verifyFailed": "تعذّر إتمام التحقق.",
      "verifyEmpty": "لا سطور في هذه المدة لنتحقق منها.",
      "pagerState": "صفحة {{page}} من {{pages}} · {{total}} سجل",
      "noteCleared": "مُسحت الملاحظة",
      "count": {
        "_one": "قيد واحد",
        "_two": "قيدين",
        "_few": "{{count}} قيود",
        "_many": "{{count}} قيدًا",
        "_other": "{{count}} قيد",
        "_zero": "مفيش قيود"
      },
      "verifyOk": "السلسلة سليمة حتى الآن ({{count}} قيد متحقق)",
      "verifyBroken": "السلسلة مكسورة عند القيد {{id}} ({{count}} قيد متحقق)"
    },
    "approvals": {
      "summary": "{{count}} في الانتظار، أقدمها {{hours}} ساعة",
      "waiting": "منتظر {{hours}} ساعة"
    }
  },
  "settings": {
    "label": {
      "companyName": "اسم الشركة",
      "cartonThreshold": "حد الموافقة (كراتين)"
    },
    "title": "الإعدادات",
    "sub_one": "إعداد واحد · التغيير يُسجّل باسمك في سجل التدقيق",
    "sub_two": "إعدادان · التغيير يُسجّل باسمك في سجل التدقيق",
    "sub_few": "{{count}} إعدادات · التغيير يُسجّل باسمك في سجل التدقيق",
    "sub_many": "{{count}} إعداداً · التغيير يُسجّل باسمك في سجل التدقيق",
    "sub_other": "{{count}} إعداد · التغيير يُسجّل باسمك في سجل التدقيق",
    "save": "حفظ",
    "saved": "تم الحفظ",
    "saveAll": "حفظ التغييرات",
    "saving": "جارٍ الحفظ…",
    "saveBar": "حفظ تغييرات الإعدادات",
    "allSaved": "كل الإعدادات محفوظة",
    "savedCount_one": "حُفظ إعداد واحد",
    "savedCount_two": "حُفظ إعدادان",
    "savedCount_few": "حُفظت {{count}} إعدادات",
    "savedCount_many": "حُفظ {{count}} إعداداً",
    "savedCount_other": "حُفظ {{count}} إعداد",
    "unsaved_zero": "لا تغييرات غير محفوظة",
    "unsaved_one": "تغيير واحد غير محفوظ",
    "unsaved_two": "تغييران غير محفوظين",
    "unsaved_few": "{{count}} تغييرات غير محفوظة",
    "unsaved_many": "{{count}} تغييراً غير محفوظ",
    "unsaved_other": "{{count}} تغيير غير محفوظ",
    "unsavedMark": "غير محفوظ",
    "badNumber": "أدخل رقماً",
    "locked": "مقفل",
    "updatedBy": "آخر تغيير: {{name}}",
    "empty": "لا إعدادات",
    "error": "تعذر تحميل الإعدادات",
    "colState": "الحالة",
    "company": {
      "title": "الشركة على الورق",
      "hint": "الاسم والعنوان والتليفون ورقم السجل بيتطبعوا في ترويسة كل مستند. اللوجو PNG أو JPEG أو WebP، وأقصى حجم ٢ ميجا، وبيظهر في ترويسة البرنامج وعلى كل ورقة.",
      "upload": "ارفع اللوجو",
      "none": "مفيش لوجو مرفوع، والبرنامج بيرسم العلامة الافتراضية.",
      "uploaded": "اللوجو اتحفظ.",
      "tooBig": "الصورة أكبر من ٢ ميجابايت. صغّرها وارفعها تاني.",
      "failed": "اللوجو ما اترفعش. جرّب صورة PNG أو JPEG.",
      "tooBigServer": "السيرفر رفض الصورة: أكبر من ٢ ميجا. صغّرها وارفعها تاني.",
      "wrongType": "السيرفر رفض الصيغة: لازم تكون PNG أو JPEG أو WebP.",
      "unreachable": "الطلب ما وصلش للسيرفر خالص. اتأكد من الشبكة وإن السيرفر شغال، وبعدها جرّب تاني."
    },
    "items": {
      "expiry__thresholds__red": {
        "label": "حد النطاق الأحمر (أيام قبل الانتهاء)",
        "hint": ""
      },
      "expiry__notifyDays": {
        "label": "التنبيه قبل الانتهاء (أيام)",
        "hint": "يظهر في الجرس قبل انتهاء الدفعة بهذا العدد من الأيام"
      },
      "expiry__thresholds__orange": {
        "label": "حد النطاق البرتقالي (أيام قبل الانتهاء)",
        "hint": ""
      },
      "expiry__thresholds__yellow": {
        "label": "حد النطاق الأصفر (أيام قبل الانتهاء)",
        "hint": ""
      },
      "stock__slowMovingDays": {
        "label": "الراكد بعد (أيام بدون صادر)",
        "hint": "الدفعة اللي عليها رصيد ومافيش صادر منها بالمدة دي تظهر في تقرير الأصناف الراكدة."
      },
      "session__idleLockMinutes": {
        "label": "قفل الشاشة بعد (دقائق دون استخدام)",
        "hint": "0 يعني لا تُقفل أبداً. إن كان على الشاشة إذن لم يُحفظ ينتظر القفل أربعة أضعاف المدة، ولا يضيع ما كُتب."
      },
      "approval__cartonThreshold": {
        "label": "حد الكراتين اللي فوقه الصرف يحتاج اعتماد",
        "hint": "0 يعني كل صرف يحتاج اعتماد."
      },
      "approval__requireOverrideApproval": {
        "label": "أي صرف بتجاوز يحتاج اعتماد",
        "hint": ""
      },
      "approval__requireAdjustmentApproval": {
        "label": "التسويات تحتاج اعتماد",
        "hint": ""
      },
      "approval__countVarianceTolerance": {
        "label": "فرق الجرد المسموح به (كرتونة)",
        "hint": "الفرق الأكبر من كده يحتاج اعتماد."
      },
      "approval__requireScanForOutflow": {
        "label": "صورة الإذن مطلوبة قبل الاعتماد",
        "hint": ""
      },
      "approval__requireApprovalOutsideAssigned": {
        "label": "حركات خارج عنابر أمين المخزن تحتاج اعتماد",
        "hint": ""
      },
      "approval__agingHours": {
        "label": "بعد كام ساعة يظهر الطلب في قائمة التأخير",
        "hint": ""
      },
      "stock__allowNegativeOverride": {
        "label": "السماح بالرصيد السالب",
        "hint": "مقفول: لازم يفضل مغلق، وظهوره هنا للعلم فقط."
      },
      "permits__scope": {
        "label": "نطاق ترقيم الأذون",
        "hint": "رقم الإذن لكل عنبر في السنة."
      },
      "permits__gapWarningThreshold": {
        "label": "تنبيه لو رقم الإذن أقل من أعلى رقم بكذا",
        "hint": ""
      },
      "files__maxUploadMb": {
        "label": "أقصى حجم للمرفق (ميجابايت)",
        "hint": ""
      },
      "files__pdfRetentionMonths": {
        "label": "مدة الاحتفاظ بملفات PDF (بالشهور)",
        "hint": ""
      },
      "backup__warnAfterHours": {
        "label": "تنبيه بعد كام ساعة بدون نسخة احتياطية",
        "hint": ""
      },
      "backup__failAfterHours": {
        "label": "خطأ بعد كام ساعة بدون نسخة احتياطية",
        "hint": ""
      },
      "sync__offlineStaleHours": {
        "label": "الطلب المعلّق الأقدم من كام ساعة يُراجع يدويًا",
        "hint": ""
      },
      "sync__minAppVersion": {
        "label": "أقل إصدار مسموح للتطبيق",
        "hint": "الأجهزة الأقدم بتتطلب تحديث."
      },
      "ui__defaultLocale": {
        "label": "لغة الواجهة الافتراضية",
        "hint": ""
      },
      "report__dailyHour": {
        "label": "ساعة إصدار التقرير اليومي",
        "hint": ""
      },
      "company__nameAr": {
        "label": "اسم الشركة على الورق (بالعربي)",
        "hint": "بيطبع في ترويسة كل مستند."
      },
      "company__nameEn": {
        "label": "اسم الشركة على الورق (بالإنجليزي)",
        "hint": "بيطبع في النسخة الإنجليزية."
      },
      "company__address": {
        "label": "العنوان",
        "hint": "سطر واحد تحت الاسم. لو فاضي مفيش سطر بيتطبع."
      },
      "company__phone": {
        "label": "التليفون",
        "hint": ""
      },
      "company__registerNo": {
        "label": "رقم السجل التجاري",
        "hint": ""
      },
      "company__logoPath": {
        "label": "اللوجو",
        "hint": "بيتحط من صورة بترفعها، مش بالكتابة."
      }
    },
    "choice": {
      "per_warehouse_year": "لكل عنبر في السنة",
      "ar": "عربي",
      "en": "إنجليزي"
    },
    "yes": "نعم",
    "no": "لا",
    "sub": {
      "_one": "إعداد واحد",
      "_two": "إعدادين",
      "_few": "{{count}} إعدادات",
      "_many": "{{count}} إعدادًا",
      "_other": "{{count}} إعداد",
      "_zero": "مفيش إعدادات"
    },
    "reset": {
      "title": "مسح كل البيانات",
      "body": "يمسح المخزن كله: الأصناف والعنابر والدفعات والأرصدة والحركات والأذون والجرد والاستيراد وسجل التدقيق. لا رجعة فيه إلا من النسخة الاحتياطية التي تُؤخذ قبل المسح، ويُتحقق منها قبل أن يُحذف أي شيء.",
      "keeps": "الذي يبقى: حسابك أنت، والإعدادات، والقوائم المرجعية (الفئات والجهات).",
      "counts": "الجداول التي تُمسح: {{tables}}",
      "press": "امسح كل البيانات",
      "password": "كلمة مرورك",
      "confirm": "تأكيد المسح",
      "working": "جارٍ المسح...",
      "cancel": "إلغاء",
      "done": "تم المسح. النسخة الاحتياطية محفوظة في:"
    },
    "account": {
      "title": "كلمة المرور",
      "note": "تغيير كلمة مرورك من هنا. مفيش زرار على كل الشاشات خلاص."
    }
  }
}
