/**
 * Writing a permit: its header, its lines, its submission, and undoing one.
 */
import { MOCKS_ENABLED, call, isMock } from './core'
import { MOCK_PERMITS, MOCK_PERMIT_LINES, toPermit, toPermitDetail } from './permits'
import type { PermitDetailBody, PermitDirection, PermitLine, PermitRecord } from './permits'

export async function rejectPermit(permitId: string, reason: string) {
  if (MOCKS_ENABLED && isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    permit.status = 'rejected'
    permit.decisionReason = reason
    return { permit }
  }
  const result = await call<{ permit: Record<string, unknown> }>(`/permits/${permitId}/reject`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ reason }),
  })
  return { permit: toPermit(result.permit) }
}

export const createPermit = (body: {
  permitNo: string
  permitDate: string
  direction: PermitDirection
  /** The destination row the header names, picked from the admin's list. */
  destinationId?: string
  receiverName?: string
}) => {
  if (MOCKS_ENABLED && isMock()) {
    const created: PermitRecord = {
      id: `pm-${Date.now()}`,
      permitNo: body.permitNo,
      permitYear: Number(body.permitDate.slice(0, 4)),
      permitDate: body.permitDate,
      direction: body.direction,
      status: 'draft',
      receiverName: body.receiverName ?? null,
      destinationName: null,
      storekeeperName: 'admin',
      notes: null,
      version: 1,
      lineCount: 0,
      qtyTotal: '0',
      firstLineDate: body.permitDate,
      lastLineDate: body.permitDate,
      directions: [body.direction],
      storekeepers: [],
    }
    MOCK_PERMITS.unshift(created)
    MOCK_PERMIT_LINES[created.id] = []
    return Promise.resolve({ permit: created, lines: [] })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>('/permits', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then((result) => ({ permit: toPermit(result.permit), lines: [] }))
}

export const addPermitLine = (
  permitId: string,
  body: { batchId: string; qty: number; lineDate?: string; direction: PermitDirection },
) => {
  if (MOCKS_ENABLED && isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    const line: PermitLine = {
      id: `pl-${Date.now()}`,
      position: permit.lineCount + 1,
      batchId: body.batchId,
      qty: body.qty.toFixed(3),
      lineDate: permit.permitDate ?? body.lineDate ?? null,
      direction: body.direction,
      chamberCode: 'CH-1',
      itemCode: 'CHK-01',
      itemNameAr: 'دجاج مجمد',
      productionDate: '2026-11-01',
      expiryDate: '2027-11-01',
      conflictCode: null,
      movementId: null,
    }
    MOCK_PERMIT_LINES[permitId] = [...(MOCK_PERMIT_LINES[permitId] ?? []), line]
    permit.lineCount += 1
    permit.qtyTotal = (Number(permit.qtyTotal) + body.qty).toFixed(3)
    return Promise.resolve({ permit, lines: MOCK_PERMIT_LINES[permitId]! })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>(
    `/permits/${permitId}/lines`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  ).then((result) => ({ permit: toPermit(result.permit), lines: [] }))
}

/**
 * Sending a draft to the approver.
 *
 * The lines are already saved the moment each one is added, so this is the one
 * step that takes the document out of مسودة and into the approval queue.
 */
/** The note that stays with a permit. An empty text clears it. */
export const setPermitNote = (permitId: string, note: string) => {
  if (MOCKS_ENABLED && isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    permit.notes = note.trim() === '' ? null : note.trim()
    return Promise.resolve({ permit })
  }
  return call<{ permit: Record<string, unknown> }>(`/permits/${permitId}/note`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ note }),
  }).then((result) => ({ permit: toPermit(result.permit) }))
}

export const submitPermit = (permitId: string) => {
  if (MOCKS_ENABLED && isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    permit.status = 'pending'
    return Promise.resolve({ permit })
  }
  return call<{ permit: Record<string, unknown> }>(`/permits/${permitId}/submit`, { method: 'POST' }).then(
    (result) => ({ permit: toPermit(result.permit) }),
  )
}

/**
 * Taking a line off a draft permit.
 *
 * A draft line has not reached the ledger, so the row is deleted and the caller
 * reads the document again. A decided permit, or a line that already became a
 * movement, is refused by the server with a code the screen can translate.
 */
export const removePermitLine = (permitId: string, lineId: string) => {
  if (MOCKS_ENABLED && isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    const lines = (MOCK_PERMIT_LINES[permitId] ?? []).filter((row) => row.id !== lineId)
    MOCK_PERMIT_LINES[permitId] = lines
    permit.lineCount = lines.length
    permit.qtyTotal = lines.reduce((sum, row) => sum + Number(row.qty), 0).toFixed(3)
    return Promise.resolve({ permit, lines })
  }
  return call<{ permit: Record<string, unknown>; lines?: Array<Record<string, unknown>> }>(
    `/permits/${permitId}/lines/${lineId}`,
    { method: 'DELETE' },
  ).then((result) => ({ permit: toPermit(result.permit), lines: [] }))
}

/**
 * Correcting a permit that is still open.
 *
 * Only what he changed is sent: the server keeps every field the request leaves
 * out. A null destination or receiver clears it, which is a correction too.
 */
export const updatePermitHeader = (
  permitId: string,
  body: {
    permitNo?: string
    permitDate?: string
    destinationId?: string | null
    receiverName?: string | null
  },
) => {
  if (MOCKS_ENABLED && isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    if (body.permitNo !== undefined) permit.permitNo = body.permitNo
    if (body.permitDate !== undefined) {
      permit.permitDate = body.permitDate
      permit.permitYear = Number(body.permitDate.slice(0, 4))
    }
    if (body.receiverName !== undefined) permit.receiverName = body.receiverName
    return Promise.resolve({ permit, lines: MOCK_PERMIT_LINES[permitId] ?? [] })
  }
  return call<PermitDetailBody>(`/permits/${permitId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then(toPermitDetail)
}

/**
 * Removing a permit the ledger never saw, so the number it holds is free again.
 *
 * The server refuses anything that wrote a movement; the screen only offers this
 * on a draft.
 */
export const deletePermit = (permitId: string) => {
  if (MOCKS_ENABLED && isMock()) {
    const index = MOCK_PERMITS.findIndex((row) => row.id === permitId)
    const removed = index >= 0 ? MOCK_PERMITS.splice(index, 1)[0] : undefined
    delete MOCK_PERMIT_LINES[permitId]
    return Promise.resolve({
      permitNo: removed?.permitNo ?? '',
      permitYear: removed?.permitYear ?? 0,
      lines: 0,
    })
  }
  return call<{ data: { permitNo: string; permitYear: number; lines: number } }>(`/permits/${permitId}`, {
    method: 'DELETE',
  }).then((body) => body.data)
}

/**
 * Undoing an approved permit in one action: every line reversed, one reason.
 *
 * A line already reversed on its own is left alone and counted, so the answer
 * says how much of the permit this call actually undid.
 */
export const reversePermit = (permitId: string, reason: string) => {
  if (MOCKS_ENABLED && isMock()) {
    const permit = MOCK_PERMITS.find((row) => row.id === permitId) ?? MOCK_PERMITS[0]!
    return Promise.resolve({ permit, lines: MOCK_PERMIT_LINES[permitId] ?? [], reversalIds: [], alreadyReversed: 0 })
  }
  return call<PermitDetailBody & { reversalIds: string[]; alreadyReversed: number }>(
    `/permits/${permitId}/reverse`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason }),
    },
  ).then((body) => ({ ...toPermitDetail(body), reversalIds: body.reversalIds, alreadyReversed: body.alreadyReversed }))
}
