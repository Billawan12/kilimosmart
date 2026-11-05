// Thin wrapper over fetch. In development, Vite proxies /api to the FastAPI server.
const BASE = import.meta.env.VITE_API_BASE_URL || ''
const TOKEN_KEY = 'kilimosmart.token'

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) } catch { return null }
}
export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch { /* storage unavailable: the user signs in again next visit */ }
}

export class ApiError extends Error {
  constructor(status, message, fields = {}) {
    super(message)
    this.status = status
    this.fields = fields // per-field messages from a 422, e.g. { phone_number: 'Use +211 ...' }
  }
}

const qs = (params = {}) => {
  const u = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && u.set(k, v))
  const s = u.toString()
  return s ? `?${s}` : ''
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (auth && token) headers.Authorization = `Bearer ${token}`
  let res
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check that the API is running, then try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : 'Something went wrong. Try again.'
    throw new ApiError(res.status, detail, data?.fields || {})
  }
  return data
}

const j = (method, body) => ({ method, body })

export const api = {
  login: (email, password) => request('/api/v1/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  me: () => request('/api/v1/auth/me'),
  register: (full_name, email, password) => request('/api/v1/auth/register', { method: 'POST', body: { full_name, email, password }, auth: false }),
  verifyEmail: (token) => request('/api/v1/auth/verify-email', { method: 'POST', body: { token }, auth: false }),
  resendVerification: (email) => request('/api/v1/auth/resend-verification', { method: 'POST', body: { email }, auth: false }),
  accessRequests: () => request('/api/v1/admin/access-requests'),
  approveRequest: (id) => request(`/api/v1/admin/access-requests/${id}/approve`, { method: 'POST' }),
  rejectRequest: (id) => request(`/api/v1/admin/access-requests/${id}`, { method: 'DELETE' }),

  adminUsers: () => request('/api/v1/admin/users'),
  createStaff: (b) => request('/api/v1/admin/users', j('POST', b)),
  setAccountActive: (id, is_active) => request(`/api/v1/admin/users/${id}`, j('PATCH', { is_active })),
  resetPassword: (id, password) => request(`/api/v1/admin/users/${id}/reset-password`, j('POST', { password })),
  adminCooperatives: () => request('/api/v1/admin/cooperatives'),
  createCooperative: (b) => request('/api/v1/admin/cooperatives', j('POST', b)),
  importFarmers: (b) => request('/api/v1/farmers/import', j('POST', b)),
  acceptInquiry: (id, reason) => request(`/api/v1/inquiries/${id}/accept`, j('POST', { reason })),
  declineInquiry: (id, reason) => request(`/api/v1/inquiries/${id}/decline`, j('POST', { reason })),
  watches: () => request('/api/v1/watches'),
  saveWatch: (b) => request('/api/v1/watches', j('POST', b)),
  deleteWatch: (id) => request(`/api/v1/watches/${id}`, j('DELETE')),

  overview: () => request('/api/v1/overview'),
  crops: () => request('/api/v1/crops'),
  regions: () => request('/api/v1/regions'),
  cooperatives: () => request('/api/v1/cooperatives'),

  farmers: (p) => request(`/api/v1/farmers${qs(p)}`),
  createFarmer: (b) => request('/api/v1/farmers', j('POST', b)),
  updateFarmer: (id, b) => request(`/api/v1/farmers/${id}`, j('PATCH', b)),
  deleteFarmer: (id) => request(`/api/v1/farmers/${id}`, j('DELETE')),

  nodes: (p) => request(`/api/v1/nodes${qs(p)}`),
  createNode: (b) => request('/api/v1/nodes', j('POST', b)),
  updateNode: (id, b) => request(`/api/v1/nodes/${id}`, j('PATCH', b)),
  rotateNodeKey: (id) => request(`/api/v1/nodes/${id}/rotate-key`, j('POST')),
  deleteNode: (id) => request(`/api/v1/nodes/${id}`, j('DELETE')),
  nodeReadings: (id, p) => request(`/api/v1/nodes/${id}/readings${qs(p)}`),
  rejections: () => request('/api/v1/rejections'),
  drillScenarios: () => request('/api/v1/nodes/drill/scenarios'),
  drill: (id, scenario) => request(`/api/v1/nodes/${id}/drill`, j('POST', { scenario })),

  listings: (p) => request(`/api/v1/listings${qs(p)}`),
  listingSummary: (p) => request(`/api/v1/listings/summary${qs(p)}`),
  createListing: (b) => request('/api/v1/listings', j('POST', b)),
  updateListing: (id, b) => request(`/api/v1/listings/${id}`, j('PATCH', b)),
  deleteListing: (id) => request(`/api/v1/listings/${id}`, j('DELETE')),

  priceTrend: (p) => request(`/api/v1/listings/price-trend${qs(p)}`),
  inquire: (listingId, b) => request(`/api/v1/listings/${listingId}/inquiries`, j('POST', b)),
  inquiries: () => request('/api/v1/inquiries'),
  updateInquiry: (id, status) => request(`/api/v1/inquiries/${id}`, j('PATCH', { status })),
  buyerRequests: () => request('/api/v1/buyer-requests'),
  postBuyerRequest: (b) => request('/api/v1/buyer-requests', j('POST', b)),
  updateBuyerRequest: (id, status) => request(`/api/v1/buyer-requests/${id}`, j('PATCH', { status })),
  audit: (p) => request(`/api/v1/admin/audit${qs(p)}`),

  rules: () => request('/api/v1/rules'),
  templates: () => request('/api/v1/rules/templates'),
  createRule: (b) => request('/api/v1/rules', j('POST', b)),
  updateRule: (id, b) => request(`/api/v1/rules/${id}`, j('PATCH', b)),

  sms: (p) => request(`/api/v1/sms${qs(p)}`),

  seasonTasks: (p) => request(`/api/v1/season-tasks${qs(p)}`),
  createTask: (b) => request('/api/v1/season-tasks', j('POST', b)),
  updateTask: (id, b) => request(`/api/v1/season-tasks/${id}`, j('PATCH', b)),
  deleteTask: (id) => request(`/api/v1/season-tasks/${id}`, j('DELETE')),
  taskRecipients: (id) => request(`/api/v1/season-tasks/${id}/recipients`),
  sendTask: (id) => request(`/api/v1/season-tasks/${id}/send`, j('POST')),
  questions: (p) => request(`/api/v1/questions${qs(p)}`),
  logQuestion: (b) => request('/api/v1/questions', j('POST', b)),
  answerQuestion: (id, answer) => request(`/api/v1/questions/${id}/answer`, j('POST', { answer })),
  pulse: () => request('/api/v1/pulse'),
  assistant: (message) => request('/api/v1/assistant', j('POST', { message })),

  reportSummary: (p) => request(`/api/v1/reports/summary${qs(p)}`),

  // field work
  fieldReports: (p) => request(`/api/v1/field-reports${qs(p)}`),
  createFieldReport: (b) => request('/api/v1/field-reports', j('POST', b)),
  calls: (status) => request(`/api/v1/calls${qs({ status })}`),
  markCalled: (id) => request(`/api/v1/calls/${id}/done`, j('POST')),
  responseStats: (p) => request(`/api/v1/insights/response${qs(p)}`),
  messageStats: (p) => request(`/api/v1/insights/messages${qs(p)}`),

  // stations, stages, plantings
  coverage: (unit_cost) => request(`/api/v1/nodes/coverage${qs({ unit_cost })}`),
  nodeFarmers: (id) => request(`/api/v1/nodes/${id}/farmers`),
  setNodeFarmers: (id, farmer_ids) => request(`/api/v1/nodes/${id}/farmers`, j('PUT', { farmer_ids })),
  stages: () => request('/api/v1/stages'),
  createStage: (b) => request('/api/v1/stages', j('POST', b)),
  deleteStage: (id) => request(`/api/v1/stages/${id}`, j('DELETE')),
  setOverride: (b) => request('/api/v1/stages/overrides', j('PUT', b)),
  clearOverride: (rule, stage) => request(`/api/v1/stages/overrides/${rule}/${stage}`, j('DELETE')),
  plantings: (farmer_id) => request(`/api/v1/plantings${qs({ farmer_id })}`),
  setPlanting: (b) => request('/api/v1/plantings', j('PUT', b)),
  deletePlanting: (id) => request(`/api/v1/plantings/${id}`, j('DELETE')),

  // review of rules and messages
  reviewRule: (id, b) => request(`/api/v1/rules/${id}/review`, j('POST', b)),
  reviewTemplate: (key, b) => request(`/api/v1/rules/templates/${key}/review`, j('POST', b)),

  // lots and reservations
  lots: () => request('/api/v1/lots'),
  createLot: (b) => request('/api/v1/lots', j('POST', b)),
  deleteLot: (id) => request(`/api/v1/lots/${id}`, j('DELETE')),
  reserve: (lotId, volume_kg) => request(`/api/v1/lots/${lotId}/reservations`, j('POST', { volume_kg })),
  reservations: () => request('/api/v1/reservations'),
  decideReservation: (id, decision) => request(`/api/v1/reservations/${id}/decision`, j('POST', { decision })),
  cancelReservation: (id) => request(`/api/v1/reservations/${id}/cancel`, j('POST')),

  // bulk texts
  demandText: (b) => request('/api/v1/broadcasts/demand', j('POST', b)),
  priceText: (b) => request('/api/v1/broadcasts/prices', j('POST', b)),
  broadcastHistory: () => request('/api/v1/broadcasts/history'),

  // reviewer pack
  reviewForm: () => request('/api/v1/reviews/form'),
  submitReview: (b) => request('/api/v1/reviews', j('POST', b)),
  reviews: () => request('/api/v1/reviews'),
}

/** The alert log as a CSV file. It needs the Bearer token, so a plain link would not work. */
export async function downloadAlertsCsv(params) {
  const token = getToken()
  let res
  try {
    res = await fetch(`${BASE}/api/v1/reports/alerts.csv${qs(params)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check that the API is running, then try again.')
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, typeof data?.detail === 'string' ? data.detail : 'The export failed. Try again.')
  }
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `kilimosmart-alerts-last-${params?.days ?? 30}-days.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
