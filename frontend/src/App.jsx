
import { useEffect, useState } from 'react'
import { BrowserProvider, Contract, isAddress } from 'ethers'
import './App.css'

const contractAddress =
  import.meta.env.VITE_CHAINGAURD_REPORTS_ADDRESS || ''

const apiBaseUrl =
  import.meta.env.VITE_API_URL || 'http://localhost:3000'

const SEPOLIA_CHAIN_ID = 11155111n

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

const reportAbi = [
  'function submitReport(address wallet, string reason, string evidence) returns (uint256 reportId)',
  'function getReportIdsByReporter(address reporter) view returns (uint256[])',
]

function validateContractAddress() {
  if (!contractAddress.trim()) {
    throw new Error(
      'Contract address is missing. Set VITE_CHAINGAURD_REPORTS_ADDRESS in your frontend .env file.'
    )
  }

  if (!isAddress(contractAddress)) {
    throw new Error('Invalid contract address. Check your frontend .env file.')
  }

  if (contractAddress.toLowerCase() === ZERO_ADDRESS.toLowerCase()) {
    throw new Error(
      'Contract address cannot be the zero address. Enter your deployed Sepolia contract address.'
    )
  }

  return contractAddress
}

async function validateNetwork(provider) {
  const network = await provider.getNetwork()

  if (network.chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error(
      `Wrong network. Please switch MetaMask to Sepolia. Current chain ID: ${network.chainId}`
    )
  }
}

async function validateDeployedContract(provider) {
  const address = validateContractAddress()

  const code = await provider.getCode(address)

  if (!code || code === '0x') {
    throw new Error(
      'No smart contract was found at this address on Sepolia. Check your deployed contract address.'
    )
  }

  return address
}

function App() {
  const [provider, setProvider] = useState(null)
  const [account, setAccount] = useState('')
  const [form, setForm] = useState({
    wallet: '',
    reason: '',
    evidence: '',
  })

  const [reportCount, setReportCount] = useState(null)

  const [status, setStatus] = useState({
    type: 'idle',
    message: '',
  })

  const [networkStatus, setNetworkStatus] = useState('Not connected')

  const connectWallet = async () => {
    if (!window.ethereum) {
      setStatus({
        type: 'error',
        message: 'Install MetaMask or another browser wallet to continue.',
      })
      return
    }

    try {
      const browserProvider = new BrowserProvider(window.ethereum)

      await browserProvider.send('eth_requestAccounts', [])

      await validateNetwork(browserProvider)

      const signer = await browserProvider.getSigner()

      setProvider(browserProvider)
      setAccount(await signer.getAddress())
      setNetworkStatus('Connected to Sepolia')

      setStatus({
        type: 'idle',
        message: '',
      })
    } catch (error) {
      setProvider(null)
      setNetworkStatus('Network verification failed')

      setStatus({
        type: 'error',
        message:
          error.shortMessage ||
          error.message ||
          'Wallet connection failed.',
      })
    }
  }

  useEffect(() => {
    if (!window.ethereum) return undefined

    const handleAccountsChanged = ([nextAccount]) => {
      setAccount(nextAccount || '')
      setReportCount(null)

      if (!nextAccount) {
        setProvider(null)
        setNetworkStatus('Not connected')
      }
    }

    const handleChainChanged = () => {
      setProvider(null)
      setReportCount(null)
      setNetworkStatus('Network changed. Reconnect wallet.')
      setStatus({
        type: 'error',
        message: 'Your network changed. Reconnect your wallet and select Sepolia.',
      })
    }

    window.ethereum.on('accountsChanged', handleAccountsChanged)
    window.ethereum.on('chainChanged', handleChainChanged)

    return () => {
      window.ethereum.removeListener(
        'accountsChanged',
        handleAccountsChanged
      )

      window.ethereum.removeListener(
        'chainChanged',
        handleChainChanged
      )
    }
  }, [])

  useEffect(() => {
    const loadReportCount = async () => {
      if (!provider || !account) return

      try {
        const address = await validateDeployedContract(provider)
        await validateNetwork(provider)

        const contract = new Contract(address, reportAbi, provider)

        const ids = await contract.getReportIdsByReporter(account)

        setReportCount(ids.length)
      } catch {
        setReportCount(null)
      }
    }

    loadReportCount()
  }, [provider, account])

  const handleChange = ({ target }) => {
    setForm((current) => ({
      ...current,
      [target.name]: target.value,
    }))
  }

  const submitReport = async (event) => {
    event.preventDefault()

    try {
      // 1. Validate contract configuration.
      const address = validateContractAddress()

      // 2. Validate report details.
      if (!isAddress(form.wallet)) {
        throw new Error('Enter a valid wallet address to report.')
      }

      if (form.wallet.toLowerCase() === ZERO_ADDRESS.toLowerCase()) {
        throw new Error('The reported wallet cannot be the zero address.')
      }

      if (!form.reason.trim()) {
        throw new Error('A reason is required.')
      }

      // 3. Connect wallet if necessary.
      if (!provider || !account) {
        await connectWallet()
        return
      }

      setStatus({
        type: 'pending',
        message: 'Checking transaction configuration...',
      })

      // 4. Verify Sepolia.
      await validateNetwork(provider)

      // 5. Verify deployed contract.
      await validateDeployedContract(provider)

      // 6. Verify connected account.
      const signer = await provider.getSigner()
      const signerAddress = await signer.getAddress()

      if (signerAddress.toLowerCase() !== account.toLowerCase()) {
        throw new Error('Connected wallet changed. Reconnect your wallet.')
      }

      // 7. Prepare contract transaction.
      const contract = new Contract(address, reportAbi, signer)

      const reason = form.reason.trim()
      const evidence = form.evidence.trim()

      setStatus({
        type: 'pending',
        message: 'Validating transaction before wallet confirmation...',
      })

      // 8. Simulate transaction before requesting confirmation.
      await contract.submitReport.staticCall(
        form.wallet,
        reason,
        evidence
      )

      // 9. Request MetaMask confirmation.
      setStatus({
        type: 'pending',
        message: 'Transaction validated. Waiting for MetaMask confirmation...',
      })

      const transaction = await contract.submitReport(
        form.wallet,
        reason,
        evidence
      )

      setStatus({
        type: 'pending',
        message: 'Transaction submitted. Waiting for blockchain confirmation...',
      })

      const receipt = await transaction.wait()

      // 10. Save report in backend.
      let apiMessage = ''

      try {
        const apiResponse = await fetch(`${apiBaseUrl}/reports`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            address: form.wallet,
            reason,
            evidence: evidence || undefined,
            reporter: account,
            transactionHash: receipt.hash,
          }),
        })

        if (!apiResponse.ok) {
          const apiError = await apiResponse.json().catch(() => ({}))

          throw new Error(
            apiError.error || 'The API could not save the report.'
          )
        }
      } catch (error) {
        apiMessage = ` Blockchain confirmed, but API storage failed: ${error.message}`
      }

      setForm({
        wallet: '',
        reason: '',
        evidence: '',
      })

      setReportCount((current) =>
        current === null ? current : current + 1
      )

      setStatus({
        type: apiMessage ? 'error' : 'success',
        message: `Report confirmed: ${receipt.hash.slice(0, 10)}...${apiMessage}`,
      })
    } catch (error) {
      setStatus({
        type: 'error',
        message:
          error.reason ||
          error.shortMessage ||
          error.message ||
          'Transaction failed.',
      })
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true">CG</div>

        <div>
          <p className="eyebrow">CHAINGAURD / REPORTS</p>
          <h1>Flag a contract.</h1>
        </div>

        <button
          className="wallet-button"
          type="button"
          onClick={connectWallet}
        >
          <span
            className={`connection-dot ${account ? 'is-connected' : ''}`}
          />
          {account
            ? `${account.slice(0, 6)}...${account.slice(-4)}`
            : 'Connect wallet'}
        </button>
      </header>

      <section className="content-grid">
        <div className="intro-copy">
          <p className="section-number">01 / PUBLIC LEDGER</p>

          <h2>
            Make the signal
            <br />
            <em>impossible to miss.</em>
          </h2>

          <p className="intro-description">
            Submit an on-chain report about a suspicious contract.
            Your report is permanent, transparent, and ready for review.
          </p>

          <div className="stats-row">
            <div>
              <strong>{reportCount ?? '—'}</strong>
              <span>Your reports</span>
            </div>

            <div>
              <strong>24/7</strong>
              <span>Open reporting</span>
            </div>
          </div>
        </div>

        <form className="report-card" onSubmit={submitReport}>
          <div className="card-heading">
            <div>
              <span className="card-kicker">NEW REPORT</span>
              <h3>Contract details</h3>
            </div>

            <span className="chain-badge">SEPOLIA</span>
          </div>

          <div className="network-indicator">
            <span
              className={`connection-dot ${
                networkStatus === 'Connected to Sepolia'
                  ? 'is-connected'
                  : ''
              }`}
            />
            {networkStatus}
          </div>

          <label htmlFor="wallet">Contract address</label>

          <input
            id="wallet"
            name="wallet"
            value={form.wallet}
            onChange={handleChange}
            placeholder="0x..."
            autoComplete="off"
          />

          <label htmlFor="reason">What should people know?</label>

          <input
            id="reason"
            name="reason"
            value={form.reason}
            onChange={handleChange}
            placeholder="e.g. Drains token approvals"
            maxLength="120"
          />

          <label htmlFor="evidence">
            Evidence link <span>(optional)</span>
          </label>

          <input
            id="evidence"
            name="evidence"
            value={form.evidence}
            onChange={handleChange}
            placeholder="https://..."
          />

          <button
            className="submit-button"
            type="submit"
            disabled={status.type === 'pending'}
          >
            {status.type === 'pending'
              ? 'Processing...'
              : account
                ? 'Submit report ↗'
                : 'Connect & report ↗'}
          </button>

          {status.message && (
            <p className={`status-message ${status.type}`} role="status">
              {status.message}
            </p>
          )}

          {!contractAddress && (
            <p className="config-note">
              Contract address missing. Configure your frontend .env file.
            </p>
          )}
        </form>
      </section>

      <footer>
        <span>CHAINGAURD REPORTS</span>
        <span>BUILT FOR TRANSPARENCY</span>
      </footer>
    </main>
  )
}

export default App
