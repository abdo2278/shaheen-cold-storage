/**
 * Arabic strings for stock: items, itemDetail, batches, chambers, viewer, search.
 *
 * Split out of the one file the interface used to keep every label in. The
 * strings are data, not code: nothing here is computed, and the key path is
 * the same in both languages, which `parity.test.ts` enforces.
 */
export const arStock: Record<string, unknown> = {
  "items": {
    "noMatch": {
      "title": "مفيش صنف بالاسم أو التصنيف ده",
      "body": "جرّب كلمة تانية، أو امسح البحث والتصنيف وارجع للدليل كله.",
      "clear": "امسح البحث والتصنيف"
    },
    "lead": "دليل الأصناف: كام كرتونة من كل صنف، وفي أي عنبر، وأقرب انتهاء.",
    "card": {
      "cartons": "كرتونة",
      "noStock": "لا يوجد في أي عنبر",
      "noExpiry": "لا دفعات",
      "stopped": "موقوف"
    },
    "sort": {
      "label": "الترتيب",
      "expiry": "أقرب انتهاء",
      "qty": "الأكثر كمية",
      "name": "الاسم"
    },
    "detail": {
      "chambers": "عنابر",
      "batches": "دفعات",
      "dispatch": "صرف من عنبر",
      "receive": "استلام في عنبر",
      "edit": "تعديل البيانات"
    },
    "title": "الأصناف",
    "pagerState": "صفحة {{page}} من {{pages}} · {{total}} صنف",
    "sub_one": "صنف واحد",
    "sub_two": "صنفان",
    "sub_few": "{{count}} أصناف",
    "sub_many": "{{count}} صنفاً",
    "sub_other": "{{count}} صنف",
    "subEmpty": "لا أصناف بعد",
    "search": "بحث",
    "searchPlaceholder": "الاسم أو الكود",
    "category": "التصنيف",
    "allCategories": "كل التصنيفات",
    "col": {
      "item": "الصنف",
      "code": "الكود",
      "category": "التصنيف",
      "shelfLife": "الصلاحية",
      "state": "الحالة",
      "action": "إجراء"
    },
    "open": "فتح الصنف",
    "months_one": "شهر واحد",
    "months_two": "شهران",
    "months_few": "{{count}} شهور",
    "months_many": "{{count}} شهراً",
    "months_other": "{{count}} شهر",
    "monthsNone": "بلا صلاحية",
    "state": {
      "active": "نشط",
      "stopped": "موقوف"
    },
    "add": "صنف جديد",
    "edit": "تعديل",
    "createTitle": "صنف جديد",
    "pick": "اختر صنفاً من القائمة لتعديله.",
    "readOnly": "عرض فقط: التعديل يحتاج صلاحية إدارة البيانات الأساسية.",
    "empty": {
      "title": "لا أصناف",
      "body": "أضف صنفاً بالزر «صنف جديد»، أو غيّر البحث والتصنيف."
    },
    "error": "تعذّر تحميل الأصناف.",
    "form": {
      "code": "الكود",
      "codeHelp": "حروف إنجليزية كبيرة وأرقام وشرطة، مثل CHK-07",
      "nameAr": "الاسم بالعربية",
      "nameEn": "الاسم بالإنجليزية (اختياري)",
      "category": "التصنيف",
      "minQty": "الحد الأدنى للتنبيه (كرتونة)",
      "minQtyHint": "لو كمية الصنف في عنبر وصلت لهذا الرقم أو أقل، يظهر تنبيه في الجرس. سيبه فاضي لو مش عايز متابعة الصنف.",
      "save": "حفظ",
      "create": "إضافة الصنف"
    },
    "shelf": {
      "title": "الصلاحية",
      "current": "الصلاحية السارية: {{months}} من {{from}}",
      "none": "لا صلاحية مسجلة لهذا الصنف بعد.",
      "months": "الصلاحية بالأشهر",
      "effectiveFrom": "سارية من",
      "reason": "سبب التغيير",
      "help": "تغيير الصلاحية لا يمس الدفعات الموجودة: يُضاف إصدار جديد يسري من التاريخ الذي تحدده، وكل دفعة تحتفظ بأشهرها.",
      "history": "الإصدارات السابقة"
    },
    "reasonNeeded": "اكتب سبب تغيير الصلاحية.",
    "badCode": "الكود يقبل حروفاً إنجليزية كبيرة وأرقاماً وشرطة فقط.",
    "badName": "اكتب اسم الصنف.",
    "badCategory": "اختر تصنيفاً.",
    "badMonths": "الصلاحية بين شهر و60 شهراً.",
    "badFrom": "اختار تاريخ سريان صحيح.",
    "errSummary": "فيه خانات محتاجة تصحيح",
    "badMin": "الحد الأدنى رقم صحيح صفر أو أكبر.",
    "saved": "تم الحفظ.",
    "created": "تم إضافة الصنف {{name}}.",
    "nothing": "لا تغيير للحفظ.",
    "showInactive": "إظهار غير المفعّلة",
    "where": {
      "title": "أين يوجد هذا الصنف الآن",
      "empty": "لا يوجد رصيد لهذا الصنف في أي عنبر.",
      "chamber": "العنبر",
      "qty": "الكمية",
      "batches": "عدد الدفعات",
      "nearest": "أقرب انتهاء"
    },
    "ledger": {
      "title": "حركات الصنف",
      "empty": "لا توجد حركات مسجّلة لهذا الصنف.",
      "date": "التاريخ",
      "type": "الحركة",
      "qty": "الكمية",
      "permit": "رقم الإذن",
      "more": "عرض المزيد من الحركات"
    },
    "off": {
      "action": "إيقاف الصنف",
      "restore": "إرجاع الصنف",
      "title": "إيقاف الصنف",
      "body": "الصنف الموقوف لا يظهر في قائمة الأصناف ولا في محتويات العنابر، وحركاته وسجله يبقون في التقارير. لا يمكن إيقاف صنف ما زال فيه مخزون.",
      "confirm": "إيقاف الصنف",
      "stopped": "تم إيقاف الصنف.",
      "restored": "تم إرجاع الصنف."
    },
    "sub": {
      "_one": "صنف واحد",
      "_two": "صنفين",
      "_few": "{{count}} أصناف",
      "_many": "{{count}} صنفًا",
      "_other": "{{count}} صنف",
      "_zero": "مفيش أصناف"
    },
    "months": {
      "_one": "شهر واحد",
      "_two": "شهرين",
      "_few": "{{count}} شهور",
      "_many": "{{count}} شهرًا",
      "_other": "{{count}} شهر"
    }
  },
  "itemDetail": {
    "back": "رجوع",
    "moveType": "نوع الحركة",
    "moveTypeAll": "كل الأنواع",
    "filterBy": "فلترة بتاريخ الإنتاج",
    "from": "من",
    "to": "إلى",
    "clear": "إلغاء التاريخ",
    "total": "الإجمالي في المتناول",
    "cartons": "كرتونة",
    "summary": "{{batches}} دفعة في {{chambers}} عنبر",
    "chambers": "العنابر",
    "chamber": "العنبر",
    "batchesCount": "عدد الدفعات",
    "batches": "الدفعات",
    "movements": "الحركات",
    "production": "الإنتاج",
    "expiry": "الانتهاء",
    "state": "الحالة",
    "qty": "الكمية",
    "date": "التاريخ",
    "type": "النوع",
    "paper": "الإذن أو الجهة",
    "noChambers": "لا يوجد رصيد في أي عنبر.",
    "noBatches": "لا دفعات في هذه الفترة.",
    "noMovements": "لا حركات في هذه الفترة.",
    "error": "تعذر تحميل الصنف",
    "band": {
      "expired": "منتهي",
      "expiredSoon": "قريب الانتهاء",
      "soon": "قريب الانتهاء",
      "watch": "تحت المراقبة",
      "fresh": "طازج"
    },
    "move": {
      "inflow": "وارد",
      "outflow": "صادر",
      "adjustment": "تسوية",
      "reversal": "عكس",
      "opening_count": "جرد افتتاحي"
    }
  },
  "batches": {
    "noMatch": {
      "title": "مفيش دفعة بالفلتر ده",
      "body": "جرّب صنف تاني أو مدى صلاحية أوسع، أو امسح الفلاتر.",
      "clear": "امسح الفلاتر"
    },
    "lead": "كل دفعة داخلة المخزن بتاريخ إنتاجها وانتهائها، والعنبر اللي فيها.",
    "title": "الدفعات",
    "pagerState": "صفحة {{page}} من {{pages}} · {{total}} دفعة",
    "sub_zero": "لا دفعات بعد",
    "sub_one": "دفعة واحدة",
    "sub_two": "دفعتان",
    "sub_few": "{{count}} دفعات",
    "sub_many": "{{count}} دفعة",
    "sub_other": "{{count}} دفعة",
    "search": "بحث",
    "searchPlaceholder": "الصنف أو العنبر",
    "allBands": "كل الصلاحيات",
    "filterItem": "الصنف",
    "allItems": "كل الأصناف",
    "filterExpiry": "تاريخ الصلاحية",
    "clear": "مسح الفلاتر",
    "loadMore": "المزيد",
    "loadingMore": "جارٍ التحميل…",
    "movementsMore": "المزيد من الحركات",
    "error": "تعذّر تحميل الدفعات.",
    "empty": {
      "title": "لا دفعات",
      "body": "تُنشأ الدفعة بأول رصيد افتتاحي أو وارد. أو جرّب صنفاً أو صلاحية أخرى."
    },
    "pick": "اختر دفعة من القائمة لعرض حركاتها.",
    "open": "عرض",
    "shelfLife": "الصلاحية عند الإنشاء",
    "movements": "حركات هذه الدفعة",
    "movementsEmpty": "لا حركات على هذه الدفعة.",
    "movType": "الحركة",
    "movDate": "التاريخ",
    "movPermit": "الإذن",
    "movNoPermit": "بدون إذن",
    "col": {
      "item": "الصنف",
      "chamber": "العنبر",
      "produced": "الإنتاج",
      "expires": "الانتهاء",
      "band": "الصلاحية",
      "qty": "الكراتين"
    },
    "sub": {
      "_one": "دفعة واحدة",
      "_two": "دفعتين",
      "_few": "{{count}} دفعات",
      "_many": "{{count}} دفعة",
      "_other": "{{count}} دفعة",
      "_zero": "مفيش دفعات"
    },
    "correct": {
      "open": "تصحيح بيانات الدفعة",
      "title": "تصحيح الدفعة",
      "hint": "تاريخ الإنتاج أو العنبر. الصلاحية تُحسب من جديد من مدة صلاحية الصنف على التاريخ الجديد، والحركات والرصيد لا يتغيران: الكراتين لم تتحرك، الذي يتغير ما يقوله الملصق عليها.",
      "reason": "سبب التصحيح",
      "reasonHint": "مثال: التاريخ على الكرتونة 40 يوم",
      "expiryNote": "غيّرتَ التاريخ؟ تاريخ الانتهاء يُحسب من جديد وحده من مدة الصلاحية.",
      "save": "حفظ التصحيح",
      "saved": "حُفظ التصحيح، وسطر في سجل التدقيق يحمل القديم والجديد والسبب.",
      "reasonRequired": "اكتب سبب التصحيح، ثلاثة أحرف على الأقل.",
      "nothingChanged": "لم يتغير شيء، فلا شيء ليُحفظ.",
      "exists": "فيه دفعة لنفس الصنف بنفس تاريخ الإنتاج في هذا العنبر. صحّح تاريخها أو عنبرها بدل أن تصير دفعتين متكررتين.",
      "invalid": "التاريخ غير مقبول: إما أنه في المستقبل، أو أن للصنف مدة صلاحية غير سارية على ذلك اليوم."
    }
  },
  "chambers": {
    "lead": "كل عنبر وحالته، وكم فيه دلوقتي. افتح عنبر تشوف اللي جواه وآخر حركاته.",
    "stats": {
      "cartons": "كرتونة في العنابر",
      "holding": "عنبر فيه مخزون",
      "alerts": "عنابر تحتاج نظرة"
    },
    "door": {
      "cartons": "كرتونة",
      "items_one": "صنف واحد",
      "items_two": "صنفان",
      "items_few": "{{count}} أصناف",
      "items_many": "{{count}} صنفاً",
      "items_other": "{{count}} صنف",
      "noStock": "لا يوجد مخزون",
      "allFresh": "كله طازج",
      "someClose": "بعضه قريب من الانتهاء",
      "someExpired": "فيه كميات منتهية أو قاربت",
      "empty": "فارغ",
      "ready": "جاهز للاستلام",
      "yours": "عنبرك"
    },
    "actions": {
      "dispatch": "صرف من العنبر",
      "count": "جرد العنبر"
    },
    "inside": {
      "title": "اللي جوه العنبر",
      "batches_one": "دفعة واحدة",
      "batches_two": "دفعتان",
      "batches_few": "{{count}} دفعات",
      "batches_many": "{{count}} دفعة",
      "batches_other": "{{count}} دفعة",
      "daysLeft": "باقي {{days}} يوم",
      "expiredDays": "منتهي من {{days}} يوم",
      "produced": "إنتاج",
      "expires": "انتهاء",
      "noBatches": "لا دفعات لهذا الصنف في هذا العنبر."
    },
    "detail": {
      "close": "رجوع للعنابر"
    },
    "created": "تم إضافة العنبر {{name}}",
    "renamed": "تم تغيير اسم العنبر",
    "stopped": "تم إيقاف العنبر",
    "restored": "تم تشغيل العنبر",
    "title": "العنابر",
    "sub_zero": "لا عنابر بعد",
    "none": {
      "title": "لا توجد عنابر بعد",
      "body": "أضف أول عنبر بالزر «إضافة عنبر» ثم أضف الأصناف."
    },
    "sub_one": "عنبر واحد · {{holding}} فيها مخزون",
    "sub_two": "عنبران · {{holding}} فيها مخزون",
    "sub_few": "{{count}} عنابر · {{holding}} فيها مخزون",
    "sub_many": "{{count}} عنبراً · {{holding}} فيها مخزون",
    "sub_other": "{{count}} عنبر · {{holding}} فيها مخزون",
    "add": "إضافة عنبر",
    "error": "تعذر تحميل العنابر",
    "pick": "اختر عنبراً لترى ما بداخله",
    "col": {
      "code": "العنبر",
      "name": "الاسم",
      "items": "الأصناف",
      "cartons": "الكراتين",
      "batches": "الدفعات",
      "freshness": "الصلاحية",
      "state": "الحالة",
      "item": "الصنف",
      "nearest": "أقرب انتهاء",
      "actions": "إجراءات"
    },
    "state": {
      "active": "نشط",
      "stopped": "موقوف"
    },
    "empty": {
      "short": "فارغ",
      "body": "لا يوجد مخزون في هذا العنبر الآن."
    },
    "form": {
      "code": "الرمز",
      "name": "الاسم",
      "save": "حفظ"
    },
    "movements": "آخر الحركات",
    "movementsEmpty": "لا حركات على هذا العنبر.",
    "adjust": {
      "action": "تسوية",
      "batch": "الدفعة",
      "delta": "الفرق بالكراتين",
      "reason": "السبب",
      "submit": "تسجيل التسوية",
      "help": "التسوية تصحّح رصيد دفعة واحدة بسبب موثّق، وتُسجَّل في سجل الحركات.",
      "missing": "اختر الدفعة واكتب الفرق والسبب.",
      "noBatch": "لا توجد دفعة لهذا الصنف فيها مخزون الآن."
    },
    "itemEdit": {
      "action": "تعديل الصنف",
      "soon": "تعديل الصنف يأتي مع شاشة الأصناف."
    },
    "reverseAction": "عكس",
    "reverseHelp": "العكس يسجّل حركة معاكسة ويشير إلى الأصل، ولا يحذف شيئاً.",
    "reverseReason": "سبب العكس",
    "reverseSubmit": "عكس الحركة",
    "permit": "إذن {{no}}",
    "noPermit": "بدون إذن",
    "rename": "تعديل الاسم",
    "stop": {
      "action": "إيقاف العنبر",
      "body": "سيتوقف ظهور العنبر للصرف، والمخزون الموجود فيه لا يُمس."
    },
    "start": {
      "action": "إعادة تفعيل",
      "body": "سيعود العنبر ظاهراً للصرف."
    },
    "receive": {
      "open": "استلام بضاعة",
      "pick": "اختر الصنف الذي وصل",
      "none": "لا أصناف في المخزن بعد. يضيفها المدير ثم تستلمها هنا."
    },
    "addItem": {
      "consequence": "هيتضاف {{cartons}} كرتونة لرصيد العنبر، وتتسجل دفعة بتاريخ إنتاج وانتهاء.",
      "open": "إضافة صنف",
      "note": "يُنشأ الصنف وتُسجَّل كميته كحركة وارد حقيقية في هذا العنبر، فلا مخزون بلا حركة.",
      "production": "تاريخ الإنتاج",
      "cartons": "الكراتين",
      "submit": "إضافة الصنف",
      "missing": "املأ الكود والاسم والتصنيف والكمية.",
      "itemOnly": "أُنشئ الصنف {{code}}، لكن الكمية لم تُسجَّل: {{error}}",
      "searchItems": "ابحث في الأصناف",
      "pickItem": "الصنف",
      "newItem": "صنف جديد (اكتب بياناته)",
      "existingNote": "الدفعة الجديدة تُحسب صلاحيتها من مدة صلاحية الصنف، وتُسجَّل كحركة وارد في هذا العنبر.",
      "existingMissing": "اختر الصنف واكتب الكمية.",
      "submitBatch": "إضافة الدفعة"
    },
    "sub": {
      "_one": "عنبر واحد",
      "_two": "عنبرين",
      "_few": "{{count}} عنابر · {{holding}} كرتونة",
      "_many": "{{count}} عنبرًا · {{holding}} كرتونة",
      "_other": "{{count}} عنبر · {{holding}} كرتونة",
      "_zero": "مفيش عنابر"
    }
  },
  "viewer": {
    "lead": "رصيد المخزن كله في جدول واحد، بالأصناف والعنابر والصلاحية.",
    "title": "المخزون",
    "cartons": "كراتين في المخزن",
    "cartonsCol": "كراتين",
    "batches": "دفعات",
    "expired": "كراتين منتهية",
    "empty": "لا يوجد مخزون بعد",
    "emptyHint": "يظهر هنا ما في العنابر من كراتين، صفًا لكل صنف ودفعة.",
    "perDay": "صرف في اليوم",
    "stock": "المخزون",
    "chamber": "العنبر",
    "item": "الصنف",
    "band": "الصلاحية",
    "batches2": "الدفعات",
    "production": "الإنتاج",
    "expiryCol": "الانتهاء",
    "batchRef": "الدفعة",
    "itemTotal_zero": "{{cartons}} كرتونة · لا دفعات",
    "itemTotal_one": "{{cartons}} كرتونة · دفعة واحدة",
    "itemTotal_two": "{{cartons}} كرتونة · دفعتين",
    "itemTotal_few": "{{cartons}} كرتونة · {{count}} دفعات",
    "itemTotal_many": "{{cartons}} كرتونة · {{count}} دفعة",
    "itemTotal_other": "{{cartons}} كرتونة · {{count}} دفعة"
  },
  "search": {
    "placeholder": "ابحث برقم الإذن أو الصنف أو الدفعة",
    "results": "نتائج البحث",
    "nothing": "لا شيء بهذا الاسم",
    "lines_one": "سطر واحد",
    "lines_two": "سطران",
    "lines_few": "{{count}} سطور",
    "lines_many": "{{count}} سطرًا",
    "lines_other": "{{count}} سطر",
    "lines_zero": "بلا سطور",
    "chamber": "عنبر",
    "made": "إنتاج",
    "expires": "انتهاء",
    "left": "متبقٍ",
    "batchMeta": "إنتاج {{production}} · انتهاء {{expiry}} · متبقٍ {{qty}}",
    "group": {
      "permits": "أذون",
      "items": "أصناف",
      "batches": "دفعات"
    },
    "direction": {
      "inflow": "وارد",
      "outflow": "صادر",
      "return": "مرتجع",
      "adjustment": "تسوية",
      "reversal": "عكس"
    }
  }
}
