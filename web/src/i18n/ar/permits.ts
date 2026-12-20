/**
 * Arabic strings for permits: permits, approvals, queue, conflict.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const arPermits: Record<string, unknown> = {
  "permits": {
    "noMatch": {
      "title": "مفيش إذن بالفلتر ده",
      "body": "غيّر الحالة أو المدى الزمني، أو امسح الفلاتر وارجع لكل الأذون.",
      "clear": "امسح الفلاتر"
    },
    "lead": "أذون الصرف: اللي اتسجل، واللي مستني اعتماد، واللي اتلغى.",
    "note": {
      "label": "ملاحظة على الإذن",
      "placeholder": "اكتب ملاحظة تبقى مع الإذن",
      "notPrinted": "الملاحظة لا تُطبع على الورقة.",
      "save": "حفظ الملاحظة",
      "saved": "تم حفظ الملاحظة",
      "empty": "لا توجد ملاحظة"
    },
    "rejection": {
      "title": "سبب الرفض",
      "none": "لم يُكتب سبب",
      "by": "رفضه {{name}}"
    },
    "title": "الأذون",
    "sub": "{{count}} إذن",
    "add": "إذن جديد",
    "search": "بحث",
    "searchPlaceholder": "رقم الإذن أو رقم إذن العبور",
    "lineProduced": "إنتاج {{date}}",
    "lineExpires": "انتهاء {{date}}",
    "lineBy": "سجّلها {{name}}",
    "matchedPermit": "طابق رقم الإذن",
    "matchedPass": "طابق رقم إذن العبور: {{no}}",
    "error": "تعذّر تحميل الأذون.",
    "empty": {
      "title": "لا أذون",
      "body": "أنشئ أول إذن بالزر «إذن جديد»، أو جرّب رقماً آخر."
    },
    "pick": "اختر إذناً من القائمة لعرض سطوره.",
    "showingOf": "عرض {{shown}} من {{total}} دفعة. ضيّق البحث للوصول إلى الباقي.",
    "showingItems": "عرض {{shown}} من {{total}} صنف. استخدم البحث للوصول إلى الباقي.",
    "detail": {
      "close": "إغلاق الإذن"
    },
    "unsaved": {
      "title": "فيه كلام مكتوب ولم يُحفظ",
      "body": "الملاحظة أو تصحيح الإذن الذي كتبته لم يُحفظ بعد. لو أغلقت الآن سيضيع.",
      "keep": "أكمل الكتابة",
      "leave": "أغلق وأضيّع المكتوب"
    },
    "col": {
      "number": "رقم الإذن",
      "date": "التاريخ",
      "direction": "الاتجاه",
      "lines": "السطور",
      "lineCount_one": "سطر واحد",
      "lineCount_two": "سطران",
      "lineCount_few": "{{count}} سطور",
      "lineCount_many": "{{count}} سطراً",
      "lineCount_other": "{{count}} سطر",
      "lineCount_zero": "بدون سطور",
      "qty": "الكمية",
      "status": "الحالة",
      "storekeeper": "أمين المخزن",
      "receiver": "المستلم",
      "chamber": "العنبر",
      "item": "الصنف",
      "batch": "الدفعة",
      "production": "الإنتاج",
      "expiry": "الانتهاء",
      "remove": "حذف",
      "lineCount": {
        "_one": "سطر واحد",
        "_two": "سطرين",
        "_few": "{{count}} سطور",
        "_many": "{{count}} سطرًا",
        "_other": "{{count}} سطر"
      },
      "destination": "الوجهة"
    },
    "status": {
      "draft": "مسودة",
      "pending": "في الانتظار",
      "approved": "معتمد",
      "rejected": "مرفوض",
      "conflict": "يحتاج قراراً"
    },
    "direction": {
      "inflow": "وارد",
      "outflow": "صادر",
      "return": "مرتجع",
      "adjustment": "تسوية",
      "reversal": "عكس"
    },
    "createTitle": "إذن جديد",
    "form": {
      "date": "تاريخ الإذن",
      "receiver": "المستلم",
      "create": "إنشاء الإذن",
      "addLine": "إضافة السطر",
      "destination": "الوجهة",
      "destinationNone": "بدون وجهة"
    },
    "addLine": "إضافة سطر",
    "pickBatch": "اختر الدفعة",
    "pager": {
      "label": "التنقل بين الصفحات",
      "prev": "السابق",
      "next": "التالي",
      "state": "صفحة {{page}} من {{pages}} · {{total}} إذن"
    },
    "pickItem": "الصنف المطلوب",
    "pickItemHint": "اختر صنفًا من الموجود",
    "pickItemHintIn": "اختر أي صنف — الوارد هو الذي يضيف الرصيد",
    "noChambersForItem": "هذا الصنف ليس في أي عنبر بعد، فلا توجد دفعة يضاف عليها. أضف دفعة له أولًا ثم يعود هنا.",
    "available": "المتاح",
    "removeLine": "حذف السطر",
    "lineRemoved": "أُزيل السطر.",
    "committedOnLine": "منه {{committed}} على سطور هذا الإذن، والمتبقي هو ما يظهر هنا.",
    "lineMoved": "هذا السطر صار حركة مخزنية، فلا يُحذف. اعكس الحركة بدل ذلك.",
    "print": "طباعة الإذن",
    "share": "مشاركة PDF",
    "attachments": {
      "title": "صور الإذن الورقي",
      "add": "إرفاق صورة",
      "uploading": "جارٍ الرفع…",
      "uploaded": "تم إرفاق صورة الإذن",
      "empty": "لا توجد صور مرفقة لهذا الإذن بعد.",
      "loadError": "تعذر تحميل صور الإذن.",
      "uploadError": "تعذر رفع الصورة. جرّب مرة أخرى."
    },
    "printEn": "طباعة نسخة إنجليزية",
    "send": "إرسال للاعتماد",
    "sent": "أُرسل الإذن للاعتماد.",
    "nothingToSend": "أضف سطراً واحداً على الأقل قبل الإرسال.",
    "noBatches": "لا توجد دفعات برصيد بعد. استورد ملف المخزون أو أضف دفعة أولًا.",
    "batchesFailed": "تعذر تحميل الدفعات. أعد المحاولة.",
    "badNumber": "اكتب رقم الإذن.",
    "badDate": "اختار تاريخ إذن صحيح.",
    "errSummary": "فيه خانات محتاجة تصحيح",
    "badQty": "الكمية يجب أن تكون أكبر من صفر.",
    "lineDirectionMismatch": "هذا الإذن {{header}}، ولا يصح عليه سطر {{line}}.",
    "lineBeforeHeader": "لا يمكن تأريخ سطر قبل تاريخ الإذن ({{date}}).",
    "lineAdded": "أُضيف السطر.",
    "created": "أُنشئ الإذن {{no}} كمسودة.",
    "withOthers": "ومعه {{names}}",
    "alsoNamed": "(+ {{names}})",
    "open": "عرض",
    "locked": "الإذن لم يبقَ مسودة، فلا تُضاف إليه سطور.",
    "reject": {
      "button": "رفض الإذن",
      "title": "سبب الرفض",
      "hint": "اكتب سبب الرفض. يبقى مع الإذن ويظهر في سجل التدقيق.",
      "confirm": "تأكيد الرفض",
      "cancel": "تراجع",
      "tooShort": "اكتب سبباً من ثلاثة أحرف على الأقل.",
      "done": "تم رفض الإذن"
    },
    "filter": {
      "status": "الحالة",
      "anyStatus": "كل الحالات",
      "direction": "الاتجاه",
      "anyDirection": "كل الاتجاهات",
      "from": "من تاريخ",
      "to": "إلى تاريخ",
      "clear": "مسح الفلاتر"
    },
    "edit": {
      "open": "تعديل بيانات الإذن",
      "title": "تعديل بيانات الإذن",
      "hint": "التعديل متاح والإذن مسودة أو في الانتظار. بعد الاعتماد لا يُعدَّل الإذن، بل يُلغى. وتاريخ الإذن يسحب معه سطوره.",
      "save": "حفظ التعديل",
      "saved": "تم تعديل الإذن.",
      "duplicate": "الرقم ده مستخدم في إذن تاني في نفس السنة. اختر رقماً غيره.",
      "beforeHeader": "في سطر على الإذن بتاريخ قبل التاريخ الجديد، فلا يصح تأخير الإذن عنه."
    },
    "remove": {
      "open": "حذف الإذن",
      "title": "حذف الإذن نهائياً",
      "body": "الإذن لم يسجل أي حركة مخزنية، فحذفه يحرر رقمه لاستخدامه في الإذن الصح. الإذن يُحفظ كاملاً في سجل التدقيق.",
      "confirm": "احذف الإذن",
      "cancel": "تراجع",
      "done": "حُذف الإذن {{no}} وتحرر رقمه.",
      "refused": "الإذن اتسجل في المخزن، فلا يُحذف. الغِه بدل ذلك."
    },
    "reverse": {
      "open": "إلغاء الإذن بالكامل",
      "title": "سبب الإلغاء",
      "hint": "كل سطور الإذن تُعكس مرة واحدة، والمخزون يرجع زي ما كان قبل الإذن.",
      "confirm": "الغِ الإذن",
      "cancel": "تراجع",
      "tooShort": "اكتب سبب الإلغاء.",
      "done": "أُلغي الإذن ورجع المخزون.",
      "partial": "أُلغي {{done}} سطراً، و{{skipped}} كان ملغياً من قبل.",
      "already": "كل سطور الإذن ملغية بالفعل.",
      "notApproved": "الإذن لم يُعتمد بعد، فمفيش حركة تتلغي."
    },
    "reversed": {
      "pill": "ملغي",
      "title": "الإذن ملغي",
      "body": "{{reversed}} من {{total}} سطور معكوسة، والمخزون رجع.",
      "by": "ألغاه {{name}}"
    }
  },
  "approvals": {
    "lead": "كل صرف مستني قرار: افتح الكارت، شوف الصنف والعنبر والجهة، وبعدين اعتمد أو ارفض.",
    "cartons": "كرتونة",
    "item": "الصنف",
    "chamber": "العنبر",
    "destination": "الجهة",
    "noDestination": "بدون وجهة",
    "requester": "اللي طلبه",
    "expiry": "الانتهاء",
    "confirmApprove": "اعتماد الإذن؟",
    "confirmReject": "رفض الإذن؟",
    "confirmBody": "الإذن {{permit}} بـ{{qty}} كرتونة. راجعه قبل ما تقرر.",
    "reasonReject": "سبب الرفض (اختياري)",
    "reasonApprove": "ملاحظة على الاعتماد (اختياري)",
    "reasonHint": "كلمة تكتبها لأمين المخزن",
    "approveNow": "تأكيد الاعتماد",
    "rejectNow": "تأكيد الرفض",
    "title": "في انتظار الاعتماد",
    "empty": "لا شيء في الانتظار",
    "emptyHint": "كل ما يحتاج موافقتك يظهر هنا، والأقدم أولاً.",
    "loading": "جارٍ تحميل الطلبات…",
    "errorTitle": "تعذر تحميل الطلبات",
    "errorBody": "لم تصل الطلبات. تحقق من الشبكة ثم أعد المحاولة.",
    "retry": "إعادة المحاولة",
    "approved": "تمت الموافقة",
    "failed": "لم يُنفَّذ القرار: {{reason}}",
    "rejected": "تم الرفض",
    "summary": "{{count}} في الانتظار، أقدمها {{hours}} ساعة",
    "waiting": "منتظر {{hours}} ساعة",
    "approve": "موافقة",
    "reject": "رفض",
    "reason": "سبب الرفض",
    "lines_one": "سطر واحد",
    "lines_two": "سطران",
    "lines_few": "{{count}} سطور",
    "lines_many": "{{count}} سطراً",
    "lines_other": "{{count}} سطر",
    "shortLine": "سطر قصير",
    "shortLines_one": "سطر واحد قصير",
    "shortLines_two": "سطران قصير",
    "shortLines_few": "{{count}} سطور قصيرة",
    "shortLines_many": "{{count}} سطراً قصيراً",
    "shortLines_other": "{{count}} سطر قصير",
    "shortLinesNotice": "السطور المعلّمة أكثر من رصيد دفعتها. الاعتماد مش متوقف: الرصيد ينزل تحت الصفر ويتصلح بعدين.",
    "lineBalance": "المتاح {{balance}}",
    "lines": {
      "_one": "سطر واحد",
      "_two": "سطرين",
      "_few": "{{count}} سطور",
      "_many": "{{count}} سطرًا",
      "_other": "{{count}} سطر"
    }
  },
  "queue": {
    "state": {
      "pending": "بانتظار"
    },
    "title": "قائمة الموافقات",
    "sub": "{{count}} في الانتظار، أقدمها {{hours}} ساعة",
    "subEmpty": "لا شيء في الانتظار",
    "col": {
      "permit": "الإذن",
      "date": "التاريخ",
      "destination": "الوجهة",
      "items": "الأصناف",
      "cartons": "الكراتين",
      "waiting": "الانتظار",
      "state": "الحالة"
    },
    "detail": "الإذن المحدد",
    "selectHint": "اختر إذناً من القائمة لعرض سطوره واعتماده.",
    "approve": "موافقة",
    "reject": "رفض",
    "approveSelected": "موافقة على المحدد",
    "selectAll": "تحديد الكل",
    "loading": "جارٍ تحميل قائمة الانتظار…",
    "empty": "لا أذونات في الانتظار",
    "emptyHint": "كل ما سجّله أمناء المخازن تم اعتماده أو رفضه.",
    "error": "تعذر تحميل قائمة الانتظار"
  },
  "conflict": {
    "title": "الكمية تغيّرت",
    "body": "الكمية المطلوبة لم تعد مطابقة لما في المخزن. راجع الفرق ثم اختر.",
    "requested": "المطلوب",
    "current": "الحالي في المخزن",
    "reason": "السبب",
    "unknown": "تعذر قراءة الرصيد",
    "refresh": "تحديث الكمية",
    "reduce": "إنقاص إلى المتاح",
    "cancel": "إلغاء الطلب",
    "duplicate": {
      "title": "رقم الإذن مستخدم",
      "body": "رقم الإذن ده متسجل قبل كده.",
      "back": "رجوع إلى صرف"
    },
    "reasons": {
      "BATCH_CHANGED": "تغيّر رصيد الدفعة",
      "INSUFFICIENT_STOCK": "الرصيد سيكون بالسالب",
      "BATCH_EXPIRED": "الدفعة منتهية"
    }
  }
}
