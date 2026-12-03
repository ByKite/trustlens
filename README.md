# TrustLens

Sybil-proof BSC smart contract and Agent Skill safety ledger built on Binance Agent ID (`.ai`).

Without Sybil resistance, contract review sites get flooded by bot wallets within minutes. TrustLens anchors every verdict on BNB Smart Chain (`chainId: 56`) to a non-transferable pseudonymous `.ai` handle via `handleOf(msg.sender)` — storing no personal identity data on-chain and never calling `ownerOfHandle` to look up other wallets. Each `.ai` handle gets one updatable verdict (`Safe`, `Caution`, or `Danger`) per contract or Skill, paired with live bytecode, proxy, BscScan source, and `SKILL.md` red-line inspection.

## Links

- Live web app: `https://trustlens.thecode.blog`
- Agent Skill: `https://trustlens.thecode.blog/SKILL.md`
- Source repository: `https://github.com/ByKite/trustlens`
- Official Agent ID contract (BSC): `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`
- TrustLensRegistry contract (BSC mainnet, verified): [`0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA`](https://bscscan.com/address/0x562da67F4aD49986F2e61Fa8758FCCC9323B34fA#code)

## How it works

1. Read-only inspection: paste any BSC contract address or public HTTPS `SKILL.md` URL in the web app, or call `GET /api/inspect/contract/:address` and `POST /api/inspect/skill` with JSON `{"url":"..."}`. TrustLens scans runtime opcodes (skipping `PUSH1..PUSH32` immediates and auditing Solidity CBOR metadata trailers), detects BSC Pascal EIP-7702 delegated EOAs, inspects EIP-1967 implementation/admin/beacon and EIP-1167 proxy slots, reads BscScan verification status and ABI functions, and checks Skill documents for English and Chinese red-line rules before merging results with on-chain `.ai` community counts. When upstream BscScan or storage slot reads fail, the API reports `"incomplete"` instead of `"clean"`.
2. Hardened outbound Skill fetching: the server validates URLs (public HTTPS on port 443, no credentials or query parameters), enforces IPv4 private/reserved CIDR blocks and an IPv6 global-unicast (`2000::/3`) allowlist, pins resolved public IPs directly into the socket connection to block DNS rebinding, validates redirects hop by hop (max 3), and enforces a streaming 256 KiB wire and decompressed size ceiling.
3. Sybil-proof human verdicts: verified `.ai` holders call `reviewContract` or `reviewSkill`. The contract checks `balanceOf(msg.sender) > 0` and non-empty `handleOf(msg.sender)`, keys state by `keccak256(bytes(handle))`, and updates aggregate counters without counting duplicate votes. In the web UI, review calldata and Skill Keccak-256 hashes are encoded and round-trip verified locally in the browser against the pinned mainnet registry before signing.
4. Optional one-time Gas rebate pool: anyone can fund the transparent on-chain pool via `fundRebatePool()`. Each `.ai` handle can receive one fixed BNB rebate (`FIRST_VERDICT_REBATE_WEI`, set to `0.0003 BNB` on mainnet) to cover gas. If the pool is empty or the receiver rejects BNB, the review still succeeds and the handle can retry on a subsequent review.
5. Pre-execution protection for AI agents: OpenClaw, Claude Code, and `baw` workflows load `SKILL.md` to inspect unfamiliar BSC contracts and Skills before execution, read the user's BSC address via `baw wallet address --json`, verify fixed `reviewContract` / `reviewSkill` selectors locally against the pinned registry, and run `baw contract-call preview` before asking the user to confirm `execute`.

## Contract security properties

`TrustLensRegistry.sol` has no owner, no pause switch, no upgrade proxy, no token minting, no transaction tax, and no admin withdrawal function.

- `reviewContract` rejects addresses with empty bytecode (`target.code.length == 0`), blocking standard EOAs. Because BSC Pascal supports EIP-7702 delegated EOAs (which carry a 23-byte `0xef0100...` designator), the off-chain inspector also detects and flags EIP-7702 delegations explicitly.
- No contract view or API endpoint exposes a `.ai` handle-to-wallet lookup. Like any public BSC transaction, the sender address and emitted `.ai` handle remain publicly visible on-chain.
- A reentrancy guard and Checks-Effects-Interactions protect the optional Gas rebate transfer.

## Repository layout

```text
trustlens/
├── contracts/
│   ├── foundry.toml
│   ├── src/
│   │   ├── TrustLensRegistry.sol
│   │   └── interfaces/IAgentID.sol
│   ├── test/
│   │   ├── TestBase.sol
│   │   ├── TrustLensRegistry.t.sol
│   │   └── TrustLensMainnetFork.t.sol
│   └── script/DeployTrustLens.s.sol
├── app/
│   ├── server.mjs          # Node 24 HTTP server, inspection API, /SKILL.md
│   ├── inspector.mjs       # Bytecode, ABI, pinned-IP Skill scanner & RPC reader
│   ├── curated.json        # Seeded BSC ecosystem contracts and Skills
│   ├── abi/TrustLensRegistry.json
│   ├── web/                # React 19 + Vite + Tailwind v4 frontend (ZH / EN) with local Keccak-256 & ABI codec
│   └── test/inspector.test.mjs
├── skill/
│   └── SKILL.md            # Binance Agentic Wallet / OpenClaw Skill
├── Dockerfile
└── docker-compose.yml
```

## Development and verification

Smart contract unit and fuzz tests:

```bash
cd contracts
forge test -vv --gas-report
```

Live BSC mainnet fork test against `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`:

```bash
cd contracts
forge test --match-contract TrustLensMainnetForkTest --fork-url https://bsc-rpc.publicnode.com -vv
```

Backend scanner unit tests, web build, and local server:

```bash
cd app
npm install
npm run build:web
npm test
PORT=4310 node server.mjs
```

## Disclaimer

Community verdicts and automated static scans are informational risk signals, not financial advice. Always verify transaction details independently before signing.
