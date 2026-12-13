const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'

async function request(path, { method = 'GET', body, token, signal } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    signal,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (response.status === 204) return null
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = data?.detail
    let message = ''
    if (typeof detail === 'string') {
      message = detail
    } else if (Array.isArray(detail)) {
      message = detail.map(issue => {
        if (issue?.type === 'string_too_long' && issue?.loc?.includes('message')) {
          return 'Messages must be 2,000 characters or fewer.'
        }
        if (issue?.type === 'string_too_short' && issue?.loc?.includes('message')) {
          return 'Please enter a message before sending.'
        }
        return typeof issue?.msg === 'string' ? issue.msg : ''
      }).filter(Boolean).join(' ')
    }
    const error = new Error(message || `Request failed (${response.status})`)
    error.status = response.status
    throw error
  }
  return data
}

export const api = {
  registerCustomer: (email, password) => request('/api/auth/register', { method: 'POST', body: { email, password } }),
  loginCustomer: (email, password) => request('/api/auth/login', { method: 'POST', body: { email, password } }),
  customerMe: token => request('/api/auth/me', { token }),
  customerConversations: token => request('/api/customer/conversations', { token }),
  customerConversation: (token, id) => request(`/api/customer/conversations/${encodeURIComponent(id)}`, { token }),
  adminLogin: password => request('/api/admin/auth/login', { method: 'POST', body: { password } }),
  faqs: ({ search = '', category = '' } = {}) => {
    const params = new URLSearchParams()
    if (search.trim()) params.set('search', search.trim())
    if (category) params.set('category', category)
    return request(`/api/faqs${params.size ? `?${params}` : ''}`)
  },
  chat: (message, conversationId, token) => request('/api/chat', { method: 'POST', token, body: { message, conversation_id: conversationId || null } }),
  feedback: (conversationId, messageId, helpful, token) => request('/api/feedback', { method: 'POST', token, body: { conversation_id: conversationId, message_id: messageId, helpful } }),
  adminTickets: (adminToken, filters = {}) => {
    const params = new URLSearchParams()
    if (filters.status) params.set('status', filters.status)
    if (filters.priority) params.set('priority', filters.priority)
    return request(`/api/admin/tickets${params.size ? `?${params}` : ''}`, { token: adminToken })
  },
  updateTicket: (adminToken, ticketId, status) => request('/api/admin/tickets', { method: 'PATCH', token: adminToken, body: { ticket_id: ticketId, status } }),
  adminFaqs: adminToken => request('/api/admin/faqs', { token: adminToken }),
  createFaq: (adminToken, faq) => request('/api/admin/faqs', { method: 'POST', token: adminToken, body: faq }),
  updateFaq: (adminToken, faqId, faq) => request(`/api/admin/faqs/${faqId}`, { method: 'PUT', token: adminToken, body: faq }),
  deleteFaq: (adminToken, faqId) => request(`/api/admin/faqs/${faqId}`, { method: 'DELETE', token: adminToken }),
  stats: adminToken => request('/api/admin/stats', { token: adminToken }),
}
