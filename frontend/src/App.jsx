import { useEffect, useState } from 'react'
import { BrowserProvider, Contract, isAddress } from 'ethers'
import './App.css'

const contractAddress = import.meta.env.VITE_CHAINGAURD_REPORTS_ADDRESS || ''
const apiBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000'
const reportAbi = [
  'function submitReport(address wallet, string reason, string evidence) returns (uint256 reportId)',
  'function getReportIdsByReporter(address reporter) view returns (uint256[])',
]

function App() {
  const [provider, setProvider] = useState(null)
  const [account, setAccount] = useState('')
  const [form, setForm] = useState({ wallet: '', reason: '', evidence: '' })
  const [reportCount, setReportCount] = useState(null)
  const [status, setStatus] = useState({ type: 'idle', message: '' })

  const connectWallet = async () => {
    if (!window.ethereum) {
      setStatus({ type: 'error', message: 'Install MetaMask or another browser wallet to continue.' })
      return
    }
    try {
      const browserProvider = new BrowserProvider(window.ethereum)
      await browserProvider.send('eth_requestAccounts', [])
      const signer = await browserProvider.getSigner()
      setProvider(browserProvider)
      setAccount(await signer.getAddress())
      setStatus({ type: 'idle', message: '' })
    } catch (error) {
      setStatus({ type: 'error', message: error.shortMessage || error.message || 'Wallet connection failed.' })
    }
  }

  useEffect(() => {
    if (!window.ethereum) return undefined
    const handleAccountsChanged = ([nextAccount]) => {
      setAccount(nextAccount || '')
      if (!nextAccount) setProvider(null)
    }
    window.ethereum.on('accountsChanged', handleAccountsChanged)
    return () => window.ethereum.removeListener('accountsChanged', handleAccountsChanged)
  }, [])

  useEffect(() => {
    const loadReportCount = async () => {
      if (!provider || !account || !isAddress(contractAddress)) return
      try {
        const contract = new Contract(contractAddress, reportAbi, provider)
        const ids = await contract.getReportIdsByReporter(account)
        setReportCount(ids.length)
      } catch {
        setReportCount(null)
      }
    }
    loadReportCount()
  }, [provider, account])

  const handleChange = ({ target }) => setForm((current) => ({ ...current, [target.name]: target.value }))

  const submitReport = async (event) => {
    event.preventDefault()
    if (!isAddress(contractAddress)) {
      setStatus({ type: 'error', message: 'Set VITE_CHAINGAURD_REPORTS_ADDRESS before submitting.' })
      return
    }
    if (!provider || !account) {
      await connectWallet()
      return
    }
    if (!isAddress(form.wallet)) {
      setStatus({ type: 'error', message: 'Enter a valid wallet address to report.' })
      return
    }
    if (!form.reason.trim()) {
      setStatus({ type: 'error', message: 'A reason is required.' })
      return
    }
    try {
      setStatus({ type: 'pending', message: 'Waiting for wallet confirmation...' })
      const signer = await provider.getSigner()
      const contract = new Contract(contractAddress, reportAbi, signer)
      const transaction = await contract.submitReport(form.wallet, form.reason.trim(), form.evidence.trim())
      setStatus({ type: 'pending', message: 'Submitting report to the network...' })
      const receipt = await transaction.wait()
      let apiMessage = ''
      try {
        const apiResponse = await fetch(`${apiBaseUrl}/reports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address: form.wallet,
            reason: form.reason.trim(),
            evidence: form.evidence.trim() || undefined,
            reporter: account,
          }),
        })
        if (!apiResponse.ok) {
          const apiError = await apiResponse.json().catch(() => ({}))
          throw new Error(apiError.error || 'The API could not save the report.')
        }
      } catch (error) {
        apiMessage = ` Chain confirmed, but API storage failed: ${error.message}`
      }
      setForm({ wallet: '', reason: '', evidence: '' })
      setReportCount((current) => (current === null ? current : current + 1))
      setStatus({ type: apiMessage ? 'error' : 'success', message: `Report confirmed in ${receipt.hash.slice(0, 10)}...${apiMessage}` })
    } catch (error) {
      setStatus({ type: 'error', message: error.reason || error.shortMessage || error.message || 'Transaction failed.' })
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar"><div className="brand-mark" aria-hidden="true">CG</div><div><p className="eyebrow">CHAINGAURD / REPORTS</p><h1>Flag a contract.</h1></div><button className="wallet-button" type="button" onClick={connectWallet}><span className={`connection-dot ${account ? 'is-connected' : ''}`} />{account ? `${account.slice(0, 6)}...${account.slice(-4)}` : 'Connect wallet'}</button></header>
      <section className="content-grid">
        <div className="intro-copy"><p className="section-number">01 / PUBLIC LEDGER</p><h2>Make the signal<br /><em>impossible to miss.</em></h2><p className="intro-description">Submit an on-chain report about a suspicious contract. Your report is permanent, transparent, and ready for review.</p><div className="stats-row"><div><strong>{reportCount ?? '—'}</strong><span>Your reports</span></div><div><strong>24/7</strong><span>Open reporting</span></div></div></div>
        <form className="report-card" onSubmit={submitReport}><div className="card-heading"><div><span className="card-kicker">NEW REPORT</span><h3>Contract details</h3></div><span className="chain-badge">ON-CHAIN</span></div><label htmlFor="wallet">Contract address</label><input id="wallet" name="wallet" value={form.wallet} onChange={handleChange} placeholder="0x..." autoComplete="off" /><label htmlFor="reason">What should people know?</label><input id="reason" name="reason" value={form.reason} onChange={handleChange} placeholder="e.g. Drains token approvals" maxLength="120" /><label htmlFor="evidence">Evidence link <span>(optional)</span></label><input id="evidence" name="evidence" value={form.evidence} onChange={handleChange} placeholder="https://..." /><button className="submit-button" type="submit" disabled={status.type === 'pending'}>{status.type === 'pending' ? 'Processing...' : account ? 'Submit report  ↗' : 'Connect & report  ↗'}</button>{status.message && <p className={`status-message ${status.type}`}>{status.message}</p>}{!contractAddress && <p className="config-note">Set your contract address in `.env` to enable submissions.</p>}</form>
      </section>
      <footer><span>CHAINGAURD REPORTS</span><span>BUILT FOR TRANSPARENCY</span></footer>
    </main>
  )
}

export default App
