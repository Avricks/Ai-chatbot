import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, BarChart3, Check, ChevronDown, CircleHelp, CreditCard, Headphones, LifeBuoy, LockKeyhole, Menu, MessageCircle, PackageCheck, Plus, Search, Send, ShieldAlert, Sparkles, ThumbsDown, ThumbsUp, Trash2, Truck, X } from 'lucide-react'
import { api } from './api'

let activeAdminToken = sessionStorage.getItem('demomart_admin_token') || ''
let activeCustomerToken = sessionStorage.getItem('demomart_customer_token') || ''
const chatWelcome = 'Hi! Iâ€™m the DemoMart assistant. I can help with orders, shipping, returns and payments. What can I help you find?'
const categoryIcons = { Orders: PackageCheck, Shipping: Truck, Returns: ArrowDownRight, Payments: CreditCard, Account: LockKeyhole, Refunds: BadgeCheck }
const categoryDescriptions = { Orders: 'Tracking, changes and cancellations', Shipping: 'Delivery times and destinations', Returns: 'Returns, exchanges and refunds', Payments: 'Payment methods and billing', Account: 'Sign-in and profile help', Refunds: 'Refund timing and payment details' }
const suggestions = ['Track my order', 'Start a return', 'Shipping times']

function go(path) { window.history.pushState({}, '', path); window.dispatchEvent(new PopStateEvent('popstate')) }
function usePath() { const [location, setLocation] = useState({ path: window.location.pathname, revision: 0 }); useEffect(() => { const update = () => setLocation(old => ({ path: window.location.pathname, revision: old.revision + 1 })); window.addEventListener('popstate', update); return () => window.removeEventListener('popstate', update) }, []); return location.path }
function Logo() { return <span className="logo"><span className="logo-mark"><PackageCheck size={17}/></span><span>demo<span className="logo-light">mart</span></span></span> }
function Eyebrow({ children, muted = false }) { return <span className={'eyebrow ' + (muted ? 'muted' : '')}><i/>{children}</span> }
function formatTime(value) { if (!value) return ''; const date = new Date(value.replace(' ', 'T') + 'Z'); return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) }

function CustomerHome() {
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('')
  const [allCategories, setAllCategories] = useState([])
  const [faqs, setFaqs] = useState([])
  const [expanded, setExpanded] = useState(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [articleVote, setArticleVote] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => { api.faqs().then(items => setAllCategories([...new Set(items.map(item => item.category))])).catch(() => {}) }, [])
  useEffect(() => {
    setLoading(true)
    const timer = window.setTimeout(() => {
      api.faqs({ search: query, category: activeCategory }).then(items => { setFaqs(items); setError('') }).catch(err => setError(err.message)).finally(() => setLoading(false))
    }, 120)
    return () => window.clearTimeout(timer)
  }, [query, activeCategory])
  const visibleFaqs = useMemo(() => query || activeCategory ? faqs : faqs.slice(0, 4), [faqs, query, activeCategory])
  const topics = ['Orders', 'Shipping', 'Returns', 'Payments', 'Account', 'Refunds'].filter(name => allCategories.includes(name))

  return <div className="customer-app">
    <header className={'public-nav wrap ' + (mobileMenuOpen ? 'mobile-nav-open' : '')}>
      <a href="/" onClick={e => { e.preventDefault(); go('/') }}><Logo/></a>
      <nav><a className="nav-current" href="#help" onClick={() => setMobileMenuOpen(false)}>Help center</a><a href="#popular" onClick={() => setMobileMenuOpen(false)}>Popular FAQs</a><button className="admin-nav" onClick={() => go('/account')}><LockKeyhole size={14}/>{activeCustomerToken ? 'My chats' : 'Sign in'}</button><button className="admin-nav" onClick={() => go('/admin')}><LockKeyhole size={14}/> Admin</button></nav>
      <button className="mobile-menu" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label="Toggle navigation"><Menu size={19}/></button>
    </header>
    <main>
      <section className="hero wrap" id="help">
        <div className="hero-copy"><Eyebrow>DEMOMART HELP CENTER</Eyebrow><h1>A little help<br/>goes a <em>long way.</em></h1><p>Find answers, get order support, and get back to the things you love.</p>
          <label className="search-bar"><Search size={19}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search for an answerâ€¦" aria-label="Search FAQs"/>{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={16}/></button>}<kbd>â†µ</kbd></label>
          <div className="search-hints"><span>Try:</span>{['track my order', 'returns', 'shipping'].map(term => <button key={term} onClick={() => setQuery(term)}>{term}</button>)}</div>
        </div>
        <div className="hero-visual" aria-hidden="true"><div className="hero-halo"/><span className="hero-twinkle twinkle-one">âœ³</span><span className="hero-twinkle twinkle-two">âœ¦</span><div className="shipping-card"><span className="shipping-icon"><Truck size={18}/></span><span><strong>Good things are on the way</strong><small>Letâ€™s find your answer</small></span><BadgeCheck size={17}/></div><div className="box-art"><div className="box-top"/><div className="box-side"/><div className="box-tape"/><div className="box-label"><i/><i/><i/></div></div><div className="hero-leaf leaf-a"/><div className="hero-leaf leaf-b"/></div>
      </section>
      <section className="browse wrap">
        <div className="section-heading"><div><Eyebrow muted>BROWSE BY TOPIC</Eyebrow><h2>What can we help with?</h2></div><p>Choose a topic to see helpful answers from<br className="wide-only"/> the DemoMart support team.</p></div>
        <div className="topic-grid"><button className={'topic-card all-topic ' + (!activeCategory ? 'topic-selected' : '')} onClick={() => setActiveCategory('')}><span className="topic-icon"><CircleHelp size={21}/></span><span><strong>All topics</strong><small>Browse every answer</small></span><ArrowUpRight size={16} className="topic-arrow"/></button>
          {topics.map((category, i) => { const Icon = categoryIcons[category] || CircleHelp; return <button key={category} className={'topic-card ' + (activeCategory === category ? 'topic-selected' : '')} onClick={() => setActiveCategory(category)}><span className={'topic-icon topic-' + (i % 4)}><Icon size={20}/></span><span><strong>{category}</strong><small>{categoryDescriptions[category] || 'Helpful answers from our team'}</small></span><ArrowUpRight size={16} className="topic-arrow"/></button> })}
        </div>
      </section>
      <section className="popular wrap" id="popular">
        <div className="popular-column"><Eyebrow muted>QUICK ANSWERS</Eyebrow><div className="popular-title"><h2>{query ? 'Search results' : activeCategory || 'Popular questions'}</h2><span>{loading ? 'LOADINGâ€¦' : visibleFaqs.length + ' ARTICLES'}</span></div>
          {error && <div className="error-message">Couldnâ€™t connect to the support API. Start the backend and try again.</div>}
          <div className="faq-list">{loading ? <div className="loading-state"><span className="spinner"/>Loading help articlesâ€¦</div> : visibleFaqs.map(faq => <article className={'faq-card ' + (expanded === faq.id ? 'faq-expanded' : '')} key={faq.id}><button onClick={() => setExpanded(expanded === faq.id ? null : faq.id)}><span><small>{faq.category}</small>{faq.question}</span><span className="faq-plus">{expanded === faq.id ? <X size={15}/> : <Plus size={16}/>}</span></button>{expanded === faq.id && <div className="faq-body"><p>{faq.answer}</p><div className="article-feedback"><span>{articleVote[faq.id] ? 'Thanks for your feedback!' : 'Was this useful?'}</span><button aria-label="Article was useful" onClick={() => setArticleVote(old => ({ ...old, [faq.id]: 'yes' }))}><ThumbsUp size={14}/></button><button aria-label="Article was not useful" onClick={() => { setArticleVote(old => ({ ...old, [faq.id]: 'no' })); setChatOpen(true) }}><ThumbsDown size={14}/></button></div></div>}</article>)}
            {!loading && !error && visibleFaqs.length === 0 && <div className="empty-faq"><Search size={22}/><strong>No answers found</strong><span>Try a different search or ask our assistant.</span><button className="text-link" onClick={() => setChatOpen(true)}>Chat with support <ArrowRight size={14}/></button></div>}
          </div>
        </div>
        <aside className="chat-promo"><div className="promo-art"><div className="promo-disc"/><span className="promo-spark">âœ¦</span><span className="headphone-shape"><Headphones size={35}/></span><span className="promo-dot"/></div><Eyebrow muted>HERE WHEN YOU NEED US</Eyebrow><h3>Letâ€™s figure it<br/>out together.</h3><p>Our friendly assistant can find an answer or make sure a person follows up.</p><button className="primary-chat" onClick={() => setChatOpen(true)}>Chat with us <ArrowRight size={16}/></button><small className="live-note"><i/> Usually replies instantly</small></aside>
      </section>
      <section className="help-strip wrap"><span className="strip-icon"><LifeBuoy size={19}/></span><span className="strip-copy"><strong>Need a hand with something else?</strong><small>Start a conversation and weâ€™ll take it from there.</small></span><button onClick={() => setChatOpen(true)}>Ask the assistant <ArrowRight size={15}/></button><span className="strip-decoration">âœ³</span></section>
    </main>
    <footer className="public-footer wrap"><Logo/><span>Helpful answers, delivered with care.</span><small>Â© 2025 DemoMart</small></footer>
    {chatOpen && <ChatPanel onClose={() => setChatOpen(false)} token={activeCustomerToken}/>}
    {!chatOpen && <button className="chat-float" onClick={() => setChatOpen(true)}><MessageCircle size={19}/> Chat with us<span className="float-online"/></button>}
  </div>
}

function ChatPanel({ onClose, token }) {
  const [conversationId, setConversationId] = useState(null)
  const [messages, setMessages] = useState([{ role: 'assistant', text: chatWelcome }])
  const [value, setValue] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  function send(text = value) {
    const question = text.trim()
    if (!question || waiting) return
    setValue(''); setError(''); setMessages(old => [...old, { role: 'customer', text: question }]); setWaiting(true)
    api.chat(question, conversationId, token).then(reply => {
      setConversationId(reply.conversation_id)
      setMessages(old => [...old, { role: 'assistant', text: reply.answer, id: reply.message_id, rateable: !reply.escalated, escalated: reply.escalated }])
    }).catch(err => {
      if (err.status === 422) {
        setError('')
        setMessages(old => [...old, { role: 'assistant', text: err.message }])
      } else {
        setError(err.message)
        setMessages(old => [...old, { role: 'assistant', text: 'I cannot reach the support service right now. Please try again in a moment.' }])
      }
    }).finally(() => setWaiting(false))
  }
  async function rate(helpful, index) {
    const message = messages[index]
    if (!message || !message.id || !conversationId) return
    setMessages(old => old.map((item, i) => i === index ? { ...item, rated: helpful ? 'yes' : 'no' } : item))
    try {
      const result = await api.feedback(conversationId, message.id, helpful, token)
      if (result.escalated && result.message) setMessages(old => [...old, { role: 'assistant', text: result.message, escalated: true }])
    } catch (err) { setError(err.message) }
  }
  return <div className="chat-overlay" role="dialog" aria-label="DemoMart support chat"><button className="chat-backdrop" onClick={onClose} aria-label="Close chat panel"/>
    <section className="chat-panel"><header className="chat-header"><div className="chat-title"><span className="chat-avatar"><Sparkles size={18}/></span><span><strong>DemoMart support</strong><small><i/> Here to help</small></span></div><button className="round-icon" onClick={onClose} aria-label="Close chat"><X size={18}/></button></header>
      <div className="chat-context"><span className="context-icon"><ShieldAlert size={15}/></span> Answers are based on DemoMart help articles.</div>
      <div className="chat-messages"><div className="day-mark">TODAY</div>{messages.map((message, i) => <div className={'chat-row ' + (message.role === 'customer' ? 'customer' : 'assistant')} key={i}>{message.role !== 'customer' && <span className="chat-mini-avatar"><Sparkles size={12}/></span>}<div className="chat-message-stack"><div className={'chat-bubble ' + (message.escalated ? 'bubble-escalated' : '')}>{message.text}</div>{message.rateable && !message.rated && <div className="rating">Did that help? <button aria-label="Yes, that helped" onClick={() => rate(true, i)}><ThumbsUp size={13}/></button><button aria-label="No, that did not help" onClick={() => rate(false, i)}><ThumbsDown size={13}/></button></div>}{message.rated && <small className="rated-note"><Check size={11}/> Thanks for your feedback</small>}</div></div>)}
        {messages.length === 1 && <div className="chat-suggestions">{suggestions.map(text => <button key={text} onClick={() => send(text)}>{text}<ArrowUpRight size={13}/></button>)}</div>}
        {waiting && <div className="chat-row assistant"><span className="chat-mini-avatar"><Sparkles size={12}/></span><div className="chat-bubble loading-dots"><i/><i/><i/></div></div>}
        {error && <div className="error-message chat-error">{error}</div>}
      </div>
      <form className="chat-input-row" onSubmit={e => { e.preventDefault(); send() }}><input value={value} onChange={e => setValue(e.target.value)} placeholder="Write your messageâ€¦" aria-label="Chat message"/><button disabled={!value.trim() || waiting} aria-label="Send message"><Send size={17}/></button></form><small className="privacy-note"><LockKeyhole size={11}/>{token ? 'Saved to your private chat history' : <><button className="auth-chat-link" onClick={() => go('/account')}>Sign in to save your chat history</button></>}</small>
    </section>
  </div>
}

function AdminLogin() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  async function submit(e) {
    e.preventDefault(); setWaiting(true); setError('')
    try {
      const result = await api.adminLogin(password)
      activeAdminToken = result.access_token
      sessionStorage.setItem('demomart_admin_token', activeAdminToken)
      go('/admin')
    }
    catch (err) { setError(err.message) }
    finally { setWaiting(false) }
  }
  return <div className="login-page"><header className="login-nav wrap"><a href="/" onClick={e => { e.preventDefault(); go('/') }}><Logo/></a><button onClick={() => go('/')}><ArrowLeft size={14}/> Back to help center</button></header>
    <main className="login-wrap"><section className="login-card"><span className="login-lock"><LockKeyhole size={21}/></span><Eyebrow muted>STAFF SIGN IN</Eyebrow><h1>Welcome back.</h1><p>Sign in to manage customer support.</p><form onSubmit={submit}><label htmlFor="admin-password">Admin password</label><input id="admin-password" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter password" autoComplete="current-password"/><button className="login-submit" disabled={!password || waiting}>{waiting ? 'Checkingâ€¦' : 'Sign in'} <ArrowRight size={15}/></button></form>{error && <div className="login-error">{error}</div>}</section><div className="login-decor"><div className="decor-circle"/><span>âœ³</span><MessageCircle size={28}/></div></main>
  </div>
}

function CustomerAccount() {
  const [token, setToken] = useState(activeCustomerToken)
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [user, setUser] = useState(null)
  const [conversations, setConversations] = useState([])
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(Boolean(activeCustomerToken))
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) { setLoading(false); return }
    let current = true
    setLoading(true)
    Promise.all([api.customerMe(token), api.customerConversations(token)]).then(([profile, rows]) => {
      if (!current) return
      setUser(profile); setConversations(rows); setError('')
    }).catch(err => {
      if (!current) return
      activeCustomerToken = ''; sessionStorage.removeItem('demomart_customer_token')
      setToken(''); setUser(null); setError(err.status === 401 ? 'Your sign-in expired. Please sign in again.' : err.message)
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [token])

  async function submit(event) {
    event.preventDefault(); setWaiting(true); setError('')
    try {
      const result = mode === 'login'
        ? await api.loginCustomer(email, password)
        : await api.registerCustomer(email, password)
      activeCustomerToken = result.access_token
      sessionStorage.setItem('demomart_customer_token', activeCustomerToken)
      setUser(result.user); setToken(result.access_token); setPassword('')
    } catch (err) { setError(err.message) }
    finally { setWaiting(false) }
  }

  async function openConversation(id) {
    setSelected(null); setError('')
    try { setSelected(await api.customerConversation(token, id)) }
    catch (err) {
      if (err.status === 401) { activeCustomerToken = ''; sessionStorage.removeItem('demomart_customer_token'); setToken('') }
      setError(err.message)
    }
  }

  function signOut() {
    activeCustomerToken = ''; sessionStorage.removeItem('demomart_customer_token')
    setToken(''); setUser(null); setSelected(null); setConversations([]); setEmail(''); setPassword('')
  }

  return <div className="login-page account-page">
    <header className="login-nav wrap"><a href="/" onClick={event => { event.preventDefault(); go('/') }}><Logo/></a><button onClick={() => go('/')}><ArrowLeft size={14}/> Back to help center</button></header>
    {token && loading && !user ? <main className="account-main wrap"><div className="account-empty"><span className="spinner"/>Restoring your account…</div></main> : !user ? <main className="login-wrap account-login-wrap"><section className="login-card"><span className="login-lock"><LockKeyhole size={21}/></span><Eyebrow muted>CUSTOMER ACCOUNT</Eyebrow><h1>{mode === 'login' ? 'Welcome back.' : 'Create your account.'}</h1><p>Sign in to view your private DemoMart chat history.</p>
      <form onSubmit={submit}><label htmlFor="customer-email">Email</label><input id="customer-email" type="email" required maxLength="254" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email"/><label htmlFor="customer-password">Password</label><input id="customer-password" type="password" required minLength={mode === 'register' ? 12 : 1} maxLength="128" value={password} onChange={event => setPassword(event.target.value)} placeholder={mode === 'register' ? 'At least 12 characters' : 'Enter your password'} autoComplete={mode === 'register' ? 'new-password' : 'current-password'}/>{mode === 'register' && <small className="auth-password-hint">Use at least 12 characters.</small>}<button className="login-submit" disabled={waiting || !email || !password}>{waiting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={15}/></button></form>
      {error && <div className="login-error">{error}</div>}<button className="auth-switch" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>{mode === 'login' ? 'New to DemoMart? Create an account' : 'Already have an account? Sign in'}</button>
    </section><div className="login-decor"><div className="decor-circle"/><span>✳</span><MessageCircle size={28}/></div></main>
    : <main className="account-main wrap"><header className="account-heading"><div><Eyebrow muted>YOUR DEMOMART ACCOUNT</Eyebrow><h1>My conversations</h1><p>{user.email}</p></div><button className="secondary-button" onClick={signOut}>Sign out</button></header>
      {error && <div className="error-message account-error">{error}</div>}
      {loading ? <div className="account-empty loading-state"><span className="spinner"/>Loading your conversations…</div> : <div className="account-layout"><section className="account-list"><h2>Chat history <span>{conversations.length}</span></h2>{conversations.length ? conversations.map(item => <button className={'conversation-item ' + (selected?.id === item.id ? 'conversation-selected' : '')} key={item.id} onClick={() => openConversation(item.id)}><span><strong>{item.last_message || 'DemoMart conversation'}</strong><small>{formatTime(item.updated_at)}</small></span><span className={'conversation-status ' + item.outcome}>{item.open_ticket_id ? `Ticket #${item.open_ticket_id}` : item.outcome === 'solved' ? 'Answered' : 'In progress'}</span></button>) : <div className="account-empty"><MessageCircle size={23}/><strong>No saved chats yet</strong><span>Sign in before starting a chat to keep it here.</span><button className="text-link" onClick={() => go('/')}>Open the help center <ArrowRight size={14}/></button></div>}</section>
        <section className="account-detail">{selected ? <><header><div><Eyebrow muted>CONVERSATION</Eyebrow><h2>{selected.ticket ? `Support ticket #${selected.ticket.id}` : 'Chat transcript'}</h2></div>{selected.ticket && <span className="conversation-status escalated">{selected.ticket.status.replace('_', ' ')}</span>}</header>{selected.ticket && <p className="account-ticket-reason">{selected.ticket.reason}</p>}<p className="account-summary">{selected.summary}</p><div className="account-transcript">{selected.transcript.map(message => <article className={'account-message ' + message.role} key={message.id}><small>{message.role === 'customer' ? 'You' : 'DemoMart assistant'} · {formatTime(message.time)}</small><p>{message.text}</p></article>)}</div></> : <div className="account-empty"><MessageCircle size={23}/><strong>Select a conversation</strong><span>Your private transcript and ticket details will appear here.</span></div>}</section>
      </div>}
    </main>}
  </div>
}

function apiTicket(row) {
  const transcript = (row.transcript || []).map(message => ({ role: message.role === 'customer' ? 'Customer' : 'Assistant', time: formatTime(message.time), text: message.text }))
  return { ...row, databaseId: row.id, id: 'DM-' + String(row.id).padStart(4, '0'), customer: 'Conversation ' + row.conversation_id.slice(0, 8), created: formatTime(row.created_at), statusLabel: row.status === 'in_progress' ? 'In progress' : row.status[0].toUpperCase() + row.status.slice(1), priorityLabel: row.priority[0].toUpperCase() + row.priority.slice(1), transcript }
}
function PageTitle({ eyebrow, title, description, action }) { return <div className="admin-page-title"><div><Eyebrow muted>{eyebrow}</Eyebrow><h1>{title}</h1><p>{description}</p></div>{action}</div> }

function AdminApp() {
  const [section, setSection] = useState('Tickets')
  const [tickets, setTickets] = useState([])
  const [faqs, setFaqs] = useState([])
  const [stats, setStats] = useState({ total_chats: 0, solved_by_bot: 0, escalated: 0, intents: [] })
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [priorityFilter, setPriorityFilter] = useState('All priorities')
  const [selectedTicket, setSelectedTicket] = useState(null)
  const [faqModal, setFaqModal] = useState(null)
  const [deleteFaq, setDeleteFaq] = useState(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [faqQuery, setFaqQuery] = useState('')
  const openCount = tickets.filter(t => t.status === 'open').length
  const categories = [...new Set(faqs.map(faq => faq.category))]

  async function refreshTickets() {
    const filters = {}
    if (statusFilter !== 'All statuses') filters.status = statusFilter.toLowerCase().replace(' ', '_')
    if (priorityFilter !== 'All priorities') filters.priority = priorityFilter.toLowerCase()
    const rows = await api.adminTickets(activeAdminToken, filters)
    setTickets(rows.map(apiTicket))
  }
  async function refreshAll() {
    setLoading(true); setError('')
    try {
      const [ticketRows, faqRows, statsData] = await Promise.all([api.adminTickets(activeAdminToken), api.adminFaqs(activeAdminToken), api.stats(activeAdminToken)])
      setTickets(ticketRows.map(apiTicket)); setFaqs(faqRows); setStats(statsData)
    } catch (err) { handleAuthError(err) }
    finally { setLoading(false) }
  }
  useEffect(() => { refreshAll() }, [])
  useEffect(() => { refreshTickets().catch(handleAuthError) }, [statusFilter, priorityFilter])
  async function updateStatus(ticket, status) {
    try { const updated = await api.updateTicket(activeAdminToken, ticket.databaseId, status); const mapped = apiTicket(updated); setTickets(old => old.map(item => item.databaseId === mapped.databaseId ? mapped : item)); setSelectedTicket(mapped); setNotice('Ticket status updated.') }
    catch (err) { handleAuthError(err) }
  }
  async function saveFaq(faq) {
    setError(''); setNotice('')
    try {
      const payload = { category: faq.category, question: faq.question, answer: faq.answer }
      if (faq.id) await api.updateFaq(activeAdminToken, faq.id, payload)
      else await api.createFaq(activeAdminToken, payload)
      setFaqModal(null); setFaqs(await api.adminFaqs(activeAdminToken)); setNotice(faq.id ? 'FAQ changes saved.' : 'FAQ added.')
    } catch (err) { handleAuthError(err) }
  }
  async function deleteFaqItem() {
    try { await api.deleteFaq(activeAdminToken, deleteFaq.id); setFaqs(await api.adminFaqs(activeAdminToken)); setDeleteFaq(null); setNotice('FAQ deleted.') }
    catch (err) { handleAuthError(err); setDeleteFaq(null) }
  }
  function logout() { activeAdminToken = ''; sessionStorage.removeItem('demomart_admin_token'); setSelectedTicket(null); go('/admin') }
  function handleAuthError(err) {
    if (err.status === 401) { logout(); return }
    setError(err.message)
  }
  const filteredFaqs = faqs.filter(faq => (faq.question + ' ' + faq.category).toLowerCase().includes(faqQuery.toLowerCase()))
  return <div className="admin-app">
    <aside className={'admin-sidebar ' + (mobileNav ? 'sidebar-open' : '')}><button className="sidebar-brand" onClick={() => { setSection('Tickets'); setSelectedTicket(null) }}><Logo/></button><div className="sidebar-label">WORKSPACE</div>
      {['Tickets', 'FAQs', 'Analytics'].map((item, i) => <button key={item} className={'sidebar-link ' + (section === item ? 'sidebar-active' : '')} onClick={() => { setSection(item); setSelectedTicket(null); setMobileNav(false); setNotice('') }}>{i === 0 ? <MessageCircle size={17}/> : i === 1 ? <CircleHelp size={17}/> : <BarChart3 size={17}/>}<span>{item}</span>{item === 'Tickets' && openCount > 0 && <b>{openCount}</b>}</button>)}
      <div className="sidebar-bottom"><span className="user-circle">D</span><span className="user-copy"><strong>DemoMart</strong><small>Administrator</small></span><button className="signout" onClick={logout}>Sign out <ArrowRight size={13}/></button></div>
    </aside>
    <button className="mobile-admin-menu" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle admin menu"><Menu size={19}/></button>
    <main className="admin-content-area"><header className="admin-topbar"><span><small>Workspace <i>/</i></small> {selectedTicket ? 'Ticket details' : section}</span><button onClick={() => go('/')}>View help center <ArrowUpRight size={14}/></button></header><div className="admin-page-content">
      {error && <div className="admin-message error-message">{error}</div>}{notice && <div className="admin-message success-message">{notice}</div>}
      {loading ? <div className="admin-card loading-state"><span className="spinner"/>Loading your workspaceâ€¦</div> : selectedTicket ? <TicketDetail ticket={selectedTicket} onBack={() => setSelectedTicket(null)} onStatus={status => updateStatus(selectedTicket, status)}/> : section === 'Tickets' ? <TicketsView tickets={tickets} statusFilter={statusFilter} priorityFilter={priorityFilter} setStatusFilter={setStatusFilter} setPriorityFilter={setPriorityFilter} onSelect={setSelectedTicket}/> : section === 'FAQs' ? <FaqView faqs={filteredFaqs} query={faqQuery} setQuery={setFaqQuery} onAdd={() => setFaqModal({})} onEdit={faq => setFaqModal({ ...faq })} onDelete={setDeleteFaq}/> : <AnalyticsView stats={stats}/>}
    </div></main>
    {faqModal && <FaqEditor key={faqModal.id || 'new'} faq={faqModal} categories={categories} onClose={() => setFaqModal(null)} onSave={saveFaq}/>}
    {deleteFaq && <div className="modal-shade" onMouseDown={e => { if (e.target === e.currentTarget) setDeleteFaq(null) }}><section className="confirm-card"><button className="round-icon modal-x" onClick={() => setDeleteFaq(null)}><X size={17}/></button><span className="delete-symbol"><Trash2 size={20}/></span><h2>Delete this FAQ?</h2><p>â€œ{deleteFaq.question}â€ will be removed from the help center.</p><div className="modal-actions"><button className="secondary-button" onClick={() => setDeleteFaq(null)}>Cancel</button><button className="danger-button" onClick={deleteFaqItem}>Delete FAQ</button></div></section></div>}
  </div>
}

function TicketsView({ tickets, statusFilter, priorityFilter, setStatusFilter, setPriorityFilter, onSelect }) {
  return <><PageTitle eyebrow="CUSTOMER CARE" title="Support tickets" description="Review escalations and keep every customer moving." action={<span className="open-pill"><i/>{tickets.filter(t => t.status === 'open').length} shown</span>}/>
    <section className="admin-card"><div className="table-toolbar"><div><strong>All tickets</strong><span>{tickets.length}</span></div><div className="filter-group"><label><span>Status</span><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option>All statuses</option><option>Open</option><option>In progress</option><option>Resolved</option></select><ChevronDown size={12}/></label><label><span>Priority</span><select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}><option>All priorities</option><option>High</option><option>Medium</option><option>Low</option></select><ChevronDown size={12}/></label></div></div>
      {tickets.length ? <div className="table-scroll"><table className="tickets-table"><thead><tr><th>Ticket</th><th>Reason</th><th>Intent</th><th>Priority</th><th>Status</th><th/></tr></thead><tbody>{tickets.map(ticket => <tr key={ticket.databaseId} onClick={() => onSelect(ticket)} tabIndex="0" onKeyDown={e => { if (e.key === 'Enter') onSelect(ticket) }}><td><strong>{ticket.id}</strong><small>{ticket.customer} Â· {ticket.created}</small></td><td>{ticket.reason}</td><td>{ticket.intent.replaceAll('_', ' ')}</td><td><span className={'priority-badge ' + ticket.priority}><i/>{ticket.priorityLabel}</span></td><td><span className={'status-badge ' + ticket.status.replace('_', '-')}>{ticket.statusLabel}</span></td><td><ArrowUpRight size={15}/></td></tr>)}</tbody></table></div> : <div className="empty-admin"><MessageCircle size={24}/><strong>No tickets yet</strong><span>Escalated customer conversations will appear here.</span>{(statusFilter !== 'All statuses' || priorityFilter !== 'All priorities') && <button className="text-link" onClick={() => { setStatusFilter('All statuses'); setPriorityFilter('All priorities') }}>Clear filters <X size={13}/></button>}</div>}
    </section></>
}

function TicketDetail({ ticket, onBack, onStatus }) {
  return <><button className="back-button" onClick={onBack}><ArrowLeft size={15}/> All tickets</button><div className="detail-heading"><div><Eyebrow muted>TICKET {ticket.id}</Eyebrow><h1>{ticket.reason}</h1><p>{ticket.customer} <span>Â·</span> Conversation {ticket.conversation_id.slice(0, 8)}</p></div><label className="status-select"><span>Status</span><select value={ticket.status} onChange={e => onStatus(e.target.value)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select><ChevronDown size={13}/></label></div>
    <div className="detail-metrics">{[['Intent', ticket.intent], ['Customer sentiment', ticket.sentiment], ['Priority', ticket.priorityLabel], ['Received', ticket.created]].map(([label, value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
    <section className="transcript-card"><h2>Conversation transcript</h2><div className="transcript">{ticket.transcript.map((item, i) => <div className={'transcript-message ' + item.role.toLowerCase()} key={i}><span className="transcript-avatar">{item.role === 'Customer' ? 'C' : <Sparkles size={13}/>}</span><div><header><strong>{item.role === 'Customer' ? ticket.customer : 'DemoMart assistant'}</strong><small>{item.time}</small></header><p>{item.text}</p></div></div>)}</div>{ticket.transcript.length === 0 && <div className="empty-admin">No messages were stored for this conversation.</div>}</section>
    <section className="summary-card"><span className="summary-icon"><Sparkles size={15}/></span><div><small>CHAT SUMMARY</small><p>{ticket.summary}</p></div></section></>
}

function FaqView({ faqs, query, setQuery, onAdd, onEdit, onDelete }) {
  return <><PageTitle eyebrow="KNOWLEDGE BASE" title="FAQ manager" description="Keep customer answers clear and up to date." action={<button className="accent-button" onClick={onAdd}><Plus size={16}/> Add FAQ</button>}/>
    <section className="admin-card"><div className="faq-toolbar"><div><strong>Help articles</strong><span>{faqs.length} shown</span></div><label className="faq-admin-search"><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search FAQs" aria-label="Search FAQs"/>{query && <button onClick={() => setQuery('')} aria-label="Clear FAQ search"><X size={14}/></button>}</label></div>
      {faqs.length ? <div className="faq-admin-list">{faqs.map(faq => <article className="faq-admin-row" key={faq.id}><span className="faq-row-icon"><CircleHelp size={17}/></span><div className="faq-row-content"><strong>{faq.question}</strong><small>{faq.category} <i>Â·</i> <span className="published-dot"/> Published</small><p>{faq.answer}</p></div><div className="faq-row-actions"><button onClick={() => onEdit(faq)} aria-label={'Edit ' + faq.question}>Edit <ArrowUpRight size={13}/></button><button onClick={() => onDelete(faq)} aria-label={'Delete ' + faq.question}><Trash2 size={15}/></button></div></article>)}</div> : <div className="empty-admin"><Search size={23}/><strong>{query ? 'No FAQs found' : 'No FAQ articles yet'}</strong><span>{query ? 'Try a different search or add an article.' : 'Add an FAQ to start building the help center.'}</span><button className="text-link" onClick={onAdd}>Add an FAQ <Plus size={13}/></button></div>}
    </section></>
}

function FaqEditor({ faq, categories, onClose, onSave }) {
  const [question, setQuestion] = useState(faq.question || '')
  const [answer, setAnswer] = useState(faq.answer || '')
  const [category, setCategory] = useState(faq.category || categories[0] || '')
  const [saving, setSaving] = useState(false)
  async function save(e) { e.preventDefault(); setSaving(true); await onSave({ ...faq, question: question.trim(), answer: answer.trim(), category }); setSaving(false) }
  return <div className="modal-shade" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><form className="faq-editor" onSubmit={save}><button type="button" className="round-icon modal-x" onClick={onClose} aria-label="Close FAQ editor"><X size={17}/></button><Eyebrow muted>KNOWLEDGE BASE</Eyebrow><h2>{faq.id ? 'Edit FAQ' : 'Add an FAQ'}</h2><p>This answer will be available in the DemoMart help center.</p>
      <label>Category<select required value={category} onChange={e => setCategory(e.target.value)}>{categories.map(c => <option key={c} value={c}>{c}</option>)}{!categories.length && <option value="">No categories found</option>}</select><ChevronDown size={14}/></label>
      <label>Question<input required minLength="5" maxLength="250" value={question} onChange={e => setQuestion(e.target.value)} placeholder="e.g. How do I track my order?"/></label>
      <label>Answer<textarea required minLength="5" maxLength="2000" rows="5" value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Write the approved answerâ€¦"/></label>
      <div className="editor-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="accent-button" disabled={saving || !category}><Check size={15}/>{saving ? 'Savingâ€¦' : faq.id ? 'Save changes' : 'Add FAQ'}</button></div>
    </form></div>
}

function AnalyticsView({ stats }) {
  const intents = stats.intents || []
  const max = Math.max(1, ...intents.map(item => item.value))
  return <><PageTitle eyebrow="THE BIG PICTURE" title="Analytics" description="A quick look at how DemoMart support is doing." action={<span className="range-select">All time</span>}/>
    <div className="analytics-cards"><article><span>Total chats <MessageCircle size={16}/></span><strong>{(stats.total_chats || 0).toLocaleString()}</strong><small>Conversations started</small><div className="sparkline"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div></article><article><span>Solved by bot <BadgeCheck size={16}/></span><strong>{(stats.solved_by_bot || 0).toLocaleString()}</strong><small>Answered using DemoMart FAQs</small><div className="solved-progress"><i style={{ width: (stats.total_chats ? Math.round(stats.solved_by_bot / stats.total_chats * 100) : 0) + '%' }}/></div><small className="progress-label">{stats.total_chats ? Math.round(stats.solved_by_bot / stats.total_chats * 100) : 0}% of conversations</small></article><article><span>Escalated <ArrowUpRight size={16}/></span><strong>{(stats.escalated || 0).toLocaleString()}</strong><small>Passed to the support team</small><div className="escalated-progress"><i style={{ width: (stats.total_chats ? Math.round(stats.escalated / stats.total_chats * 100) : 0) + '%' }}/></div><small className="progress-label">{stats.total_chats ? Math.round(stats.escalated / stats.total_chats * 100) : 0}% of conversations</small></article></div>
    <section className="admin-card intent-chart-card"><div className="chart-heading"><div><h2>Customer intents</h2><p>What customers are asking about</p></div><span>CHAT VOLUME</span></div>{intents.length ? <div className="intent-chart">{intents.map(intent => <div className="intent-bar-row" key={intent.label}><span>{intent.label.replaceAll('_', ' ')}</span><div><i style={{ width: Math.max(4, intent.value / max * 100) + '%' }}/></div><strong>{intent.value}</strong></div>)}</div> : <div className="empty-admin"><BarChart3 size={23}/><strong>No chat data yet</strong><span>Intent counts will appear after customers use chat.</span></div>}<div className="chart-foot"><span><i/> Customer conversations</span><span>Based on {stats.total_chats || 0} chats</span></div></section>
  </>
}

export default function App() {
  const path = usePath()
  if (path === '/admin' && activeAdminToken) return <AdminApp/>
  if (path === '/admin') return <AdminLogin/>
  if (path === '/account') return <CustomerAccount/>
  return <CustomerHome/>
}

