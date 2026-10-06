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
  constructor(status, message) {
    super(message)
    this.status = status
  }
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
    throw new ApiError(res.status, res.status === 422 ? 'Check the details you entered and try again.' : detail)
  }
  return data
}

export const api = {
  login: (email, password) => request('/api/v1/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  me: () => request('/api/v1/auth/me'),
  register: (full_name, email, password) => request('/api/v1/auth/register', { method: 'POST', body: { full_name, email, password }, auth: false }),
  accessRequests: () => request('/api/v1/admin/access-requests'),
  approveRequest: (id) => request(`/api/v1/admin/access-requests/${id}/approve`, { method: 'POST' }),
  rejectRequest: (id) => request(`/api/v1/admin/access-requests/${id}`, { method: 'DELETE' }),
}
