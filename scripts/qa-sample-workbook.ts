/**
 * A workbook with the same shapes as the owner's, none of his rows: two items, a
 * chamber sheet with a count line, a fractional row that must be rejected, a
 * total row and the instruction note, and a movement sheet.
 *
 * Built here so the import screen can be pressed with a real file that carries no
 * company data.
 */
import ExcelJS from 'exceljs'
import { writeFileSync } from 'node:fs'

const ITEM = 'كبده ناشونال'
const OTHER_ITEM = 'سيارا 1100'

const workbook = new ExcelJS.Workbook()

const items = workbook.addWorksheet('قاعدة البيانات')
items.addRow(['م', 'اسم الصنف', 'الفئة', 'مدة الصلاحية (أشهر)', 'الوحدة'])
items.addRow([1, ITEM, 'لحم', 12, 'كرتون'])
items.addRow([2, OTHER_ITEM, 'لحم', 12, 'كرتون'])

const chamber = workbook.addWorksheet('عنبر 1')
chamber.addRow(['كشف جرد', '', 'تاريخ الجرد الأساسي', new Date('2026-01-01')])
chamber.addRow(['م', 'الصنف', 'تاريخ الانتاج', 'تاريخ الانتهاء', 'الكراتين الأصلي', 'الكراتين الحالي', 'البالتات'])
chamber.addRow([1, ITEM, new Date('2026-01-01'), new Date('2027-01-01'), 100, null, 5])
chamber.addRow([2, OTHER_ITEM, new Date('2026-02-01'), new Date('2027-02-01'), 0, null, 0])
chamber.addRow([3, ITEM, new Date('2026-03-01'), new Date('2027-03-01'), 2.5, null, 0])
chamber.addRow(['المجموع', '', '', '', 102.5, null, 5])
const note = chamber.addRow([])
for (let c = 1; c <= 7; c += 1) note.getCell(c).value = 'ℹ️ لإضافة صنف جديد: أدخل البيانات في الأعمدة'

const movements = workbook.addWorksheet('سجل الحركات')
movements.addRow(['سجل حركات المخزون'])
movements.addRow([
  'م', 'اذن عبور', 'رقم الإذن', 'تاريخ الحركة', 'نوع الحركة', 'رقم العنبر',
  'الصنف', 'تاريخ الانتاج', 'الكمية (كراتين)', 'الجهة المنصرف اليها', 'اسم المستلم', 'أمين المخزن',
])
movements.addRow([1, 900, 91, new Date('2026-06-01'), 'صادر', 'عنبر 1', ITEM, new Date('2026-01-01'), 10, 'الشاهين', 'بيومي', 'محمد شوقي'])
movements.addRow([2, 901, 92, new Date('2026-06-02'), 'وارد', 'عنبر 1', ITEM, new Date('2026-01-01'), 5, '', '', 'محمد شوقي'])
movements.addRow([3, 902, 93, new Date('2026-06-03'), 'صادر', 'عنبر 1', OTHER_ITEM, new Date('2026-02-01'), 1.5, '', '', 'محمد شوقي'])

writeFileSync('/downloads/qa-import.xlsx', Buffer.from(await workbook.xlsx.writeBuffer()))
console.log('written /downloads/qa-import.xlsx')
