// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IAgentID} from "./interfaces/IAgentID.sol";

/// @title TrustLensRegistry
/// @notice Sybil-proof contract & Agent Skill safety intelligence registry on BNB Smart Chain.
///         Every review is bound to a non-transferable KYC Binance Agent ID (.ai) via handleOf(msg.sender):
///         - 1 KYC .ai holder = 1 live verdict per contract or Skill (updatable, never duplicatable)
///         - 0 owner privileges, 0 admin withdraw, 0 pause, 0 upgradeability
///         - Never exposes any handle -> wallet address lookup
///         - Optional transparent anti-Sybil Gas rebate pool for first-time .ai sentinels
contract TrustLensRegistry {
    enum TargetKind {
        Contract,
        Skill
    }

    enum Verdict {
        None,
        Safe,
        Caution,
        Danger
    }

    /// @notice Reason taxonomy for structured safety signals.
    ///         0 = General / Verified Behavior
    ///         1 = Verified Source & Clean Permissions
    ///         2 = High-Risk Owner / Proxy / Mint Privilege
    ///         3 = Suspicious Approval / Transfer / Drain Pattern
    ///         4 = Honeypot / Tax / Exit Scam Risk
    ///         5 = Prompt Injection / Unsafe Skill Instruction
    ///         6 = Phishing / Impersonation
    uint8 public constant MAX_REASON_CODE = 6;
    uint256 public constant MAX_NOTE_BYTES = 280;
    uint256 public constant MAX_URI_BYTES = 200;
    uint256 public constant MAX_REBATE_WEI = 0.05 ether;

    struct TargetSummary {
        TargetKind kind;
        address contractAddr;
        bytes32 skillHash;
        string label;
        uint32 safeCount;
        uint32 cautionCount;
        uint32 dangerCount;
        uint32 totalReviews;
        uint64 firstReviewedAt;
        uint64 lastReviewedAt;
    }

    struct ReviewRecord {
        Verdict verdict;
        uint8 reasonCode;
        uint64 updatedAt;
        string handle;
        string note;
    }

    struct SentinelProfile {
        string handle;
        uint32 reviewCount;
        uint32 safeGiven;
        uint32 cautionGiven;
        uint32 dangerGiven;
        uint64 joinedAt;
        uint64 lastActiveAt;
        bool rebateClaimed;
    }

    struct TargetListItem {
        bytes32 targetId;
        TargetKind kind;
        address contractAddr;
        bytes32 skillHash;
        string label;
        uint32 safeCount;
        uint32 cautionCount;
        uint32 dangerCount;
        uint32 totalReviews;
        uint16 trustScoreBps;
        uint8 riskLevel;
        uint64 lastReviewedAt;
    }

    IAgentID public immutable AGENT_ID;
    uint256 public immutable FIRST_VERDICT_REBATE_WEI;

    uint256 private _locked = 1;

    uint32 public uniqueSentinels;
    uint32 public totalReviews;
    uint32 public rebatesPaidCount;

    bytes32[] private _targetIds;
    mapping(bytes32 => TargetSummary) private _targets;
    mapping(bytes32 => mapping(bytes32 => ReviewRecord)) private _reviews;
    mapping(bytes32 => bytes32[]) private _targetReviewers;
    mapping(bytes32 => SentinelProfile) private _sentinels;

    event SentinelJoined(bytes32 indexed handleHash, string handle, uint32 sentinelIndex);
    event ReviewSubmitted(
        bytes32 indexed targetId,
        TargetKind indexed kind,
        bytes32 indexed handleHash,
        string handle,
        Verdict verdict,
        uint8 reasonCode,
        string note,
        bool isUpdate
    );
    event RebatePoolFunded(address indexed funder, uint256 amountWei, uint256 newPoolBalance);
    event GasRebatePaid(bytes32 indexed handleHash, string handle, uint256 amountWei);
    event GasRebateSkipped(bytes32 indexed handleHash, string handle, uint256 amountWei);

    error ZeroAddress();
    error NotContractTarget();
    error InvalidSkillHash();
    error InvalidSkillUri();
    error InvalidVerdict();
    error InvalidReasonCode();
    error NoteTooLong();
    error RebateTooHigh();
    error AgentIdRequired();
    error ZeroFunding();
    error Reentrancy();

    modifier nonReentrant() {
        if (_locked != 1) revert Reentrancy();
        _locked = 2;
        _;
        _locked = 1;
    }

    constructor(address agentIdAddress, uint256 firstVerdictRebateWei_) {
        if (agentIdAddress == address(0)) revert ZeroAddress();
        if (firstVerdictRebateWei_ > MAX_REBATE_WEI) revert RebateTooHigh();
        AGENT_ID = IAgentID(agentIdAddress);
        FIRST_VERDICT_REBATE_WEI = firstVerdictRebateWei_;
    }

    /// @notice Anyone may transparently fund the anti-Sybil first-verdict Gas rebate pool.
    ///         Funds can only be disbursed automatically to verified .ai holders on their first verdict.
    function fundRebatePool() external payable {
        if (msg.value == 0) revert ZeroFunding();
        emit RebatePoolFunded(msg.sender, msg.value, address(this).balance);
    }

    receive() external payable {
        if (msg.value == 0) revert ZeroFunding();
        emit RebatePoolFunded(msg.sender, msg.value, address(this).balance);
    }

    /// @notice Compute canonical targetId for a BSC smart contract address.
    function contractTargetId(address target) public pure returns (bytes32) {
        return keccak256(abi.encode(TargetKind.Contract, bytes32(uint256(uint160(target)))));
    }

    /// @notice Compute canonical targetId for an Agent Skill content/URI keccak256 hash.
    function skillTargetId(bytes32 skillHash) public pure returns (bytes32) {
        return keccak256(abi.encode(TargetKind.Skill, skillHash));
    }

    struct SubmitParams {
        bytes32 targetId;
        TargetKind kind;
        address contractAddr;
        bytes32 skillHash;
        string label;
        Verdict verdict;
        uint8 reasonCode;
        string note;
    }

    /// @notice Submit or update a real-human .ai safety verdict for a deployed smart contract.
    /// @param target     Deployed BSC smart contract address (must contain bytecode).
    /// @param verdictRaw 1 = Safe, 2 = Caution, 3 = Danger.
    /// @param reasonCode Structured reason code (0..6).
    /// @param note       Optional short review note (<= 280 UTF-8 bytes).
    function reviewContract(
        address target,
        uint8 verdictRaw,
        uint8 reasonCode,
        string calldata note
    ) external nonReentrant {
        if (target == address(0)) revert ZeroAddress();
        if (target.code.length == 0) revert NotContractTarget();
        Verdict verdict = _validateReviewInput(verdictRaw, reasonCode, note);

        _submitReview(
            SubmitParams({
                targetId: contractTargetId(target),
                kind: TargetKind.Contract,
                contractAddr: target,
                skillHash: bytes32(0),
                label: "",
                verdict: verdict,
                reasonCode: reasonCode,
                note: note
            })
        );
    }

    /// @notice Submit or update a real-human .ai safety verdict for an Agent Skill (SKILL.md).
    /// @param skillHash  keccak256 hash of canonical Skill URL or SKILL.md content.
    /// @param skillUri   Public HTTPS URL or repo identifier of the Skill (<= 200 bytes).
    /// @param verdictRaw 1 = Safe, 2 = Caution, 3 = Danger.
    /// @param reasonCode Structured reason code (0..6).
    /// @param note       Optional short review note (<= 280 UTF-8 bytes).
    function reviewSkill(
        bytes32 skillHash,
        string calldata skillUri,
        uint8 verdictRaw,
        uint8 reasonCode,
        string calldata note
    ) external nonReentrant {
        if (skillHash == bytes32(0)) revert InvalidSkillHash();
        uint256 uriLen = bytes(skillUri).length;
        if (uriLen == 0 || uriLen > MAX_URI_BYTES) revert InvalidSkillUri();
        Verdict verdict = _validateReviewInput(verdictRaw, reasonCode, note);

        _submitReview(
            SubmitParams({
                targetId: skillTargetId(skillHash),
                kind: TargetKind.Skill,
                contractAddr: address(0),
                skillHash: skillHash,
                label: skillUri,
                verdict: verdict,
                reasonCode: reasonCode,
                note: note
            })
        );
    }

    /// @notice Pre-execution safety query for BSC smart contracts (designed for both Web UI and AI Agents).
    function getContractSafety(address target)
        external
        view
        returns (
            uint32 safeCount,
            uint32 cautionCount,
            uint32 dangerCount,
            uint32 reviewCount,
            uint8 riskLevel,
            uint16 trustScoreBps,
            bool exists
        )
    {
        return _getTargetSafety(contractTargetId(target));
    }

    /// @notice Pre-execution safety query for Agent Skills.
    function getSkillSafety(bytes32 skillHash)
        external
        view
        returns (
            uint32 safeCount,
            uint32 cautionCount,
            uint32 dangerCount,
            uint32 reviewCount,
            uint8 riskLevel,
            uint16 trustScoreBps,
            string memory skillUri,
            bool exists
        )
    {
        bytes32 targetId = skillTargetId(skillHash);
        (safeCount, cautionCount, dangerCount, reviewCount, riskLevel, trustScoreBps, exists) =
            _getTargetSafety(targetId);
        skillUri = _targets[targetId].label;
    }

    /// @notice Read paginated reviews for a target. Exposes .ai handles only, never wallet addresses.
    function getTargetReviews(bytes32 targetId, uint256 offset, uint256 limit)
        external
        view
        returns (ReviewRecord[] memory records, uint256 totalCount)
    {
        bytes32[] storage reviewers = _targetReviewers[targetId];
        totalCount = reviewers.length;
        if (offset >= totalCount || limit == 0) {
            return (new ReviewRecord[](0), totalCount);
        }
        uint256 end = offset + limit;
        if (end > totalCount) end = totalCount;
        uint256 n = end - offset;
        records = new ReviewRecord[](n);
        for (uint256 i = 0; i < n; i++) {
            // Newest-first ordering for UI & Agent relevance.
            bytes32 handleHash = reviewers[totalCount - 1 - (offset + i)];
            records[i] = _reviews[targetId][handleHash];
        }
    }

    /// @notice Read a specific .ai holder's verdict on a target by handle string.
    function getReviewByHandle(bytes32 targetId, string calldata handle)
        external
        view
        returns (ReviewRecord memory)
    {
        return _reviews[targetId][keccak256(bytes(handle))];
    }

    /// @notice Read public reputation stats for an .ai sentinel by handle (never exposes wallet address).
    function getSentinelProfile(string calldata handle) external view returns (SentinelProfile memory) {
        return _sentinels[keccak256(bytes(handle))];
    }

    /// @notice Read paginated reviewed targets directly from chain (no centralized DB required).
    function getTargets(uint256 offset, uint256 limit)
        external
        view
        returns (TargetListItem[] memory items, uint256 totalCount)
    {
        totalCount = _targetIds.length;
        if (offset >= totalCount || limit == 0) {
            return (new TargetListItem[](0), totalCount);
        }
        uint256 end = offset + limit;
        if (end > totalCount) end = totalCount;
        uint256 n = end - offset;
        items = new TargetListItem[](n);
        for (uint256 i = 0; i < n; i++) {
            bytes32 tid = _targetIds[totalCount - 1 - (offset + i)];
            TargetSummary storage s = _targets[tid];
            (uint8 riskLevel, uint16 scoreBps) = _computeRiskAndScore(s.safeCount, s.cautionCount, s.dangerCount, s.totalReviews);
            items[i] = TargetListItem({
                targetId: tid,
                kind: s.kind,
                contractAddr: s.contractAddr,
                skillHash: s.skillHash,
                label: s.label,
                safeCount: s.safeCount,
                cautionCount: s.cautionCount,
                dangerCount: s.dangerCount,
                totalReviews: s.totalReviews,
                trustScoreBps: scoreBps,
                riskLevel: riskLevel,
                lastReviewedAt: s.lastReviewedAt
            });
        }
    }

    /// @notice Global protocol metrics and live anti-Sybil Gas rebate pool status.
    function getGlobalStats()
        external
        view
        returns (
            uint32 sentinelCount,
            uint256 targetCount,
            uint32 reviewCount,
            uint256 rebatePoolBalanceWei,
            uint256 rebatePerSentinelWei,
            uint32 totalRebatesPaid
        )
    {
        return (
            uniqueSentinels,
            _targetIds.length,
            totalReviews,
            address(this).balance,
            FIRST_VERDICT_REBATE_WEI,
            rebatesPaidCount
        );
    }

    function _validateReviewInput(uint8 verdictRaw, uint8 reasonCode, string calldata note)
        internal
        pure
        returns (Verdict verdict)
    {
        if (verdictRaw < uint8(Verdict.Safe) || verdictRaw > uint8(Verdict.Danger)) {
            revert InvalidVerdict();
        }
        if (reasonCode > MAX_REASON_CODE) revert InvalidReasonCode();
        if (bytes(note).length > MAX_NOTE_BYTES) revert NoteTooLong();
        verdict = Verdict(verdictRaw);
    }

    function _requireAgentId(address caller) internal view returns (string memory handle, bytes32 handleHash) {
        if (AGENT_ID.balanceOf(caller) == 0) revert AgentIdRequired();
        handle = AGENT_ID.handleOf(caller);
        if (bytes(handle).length == 0) revert AgentIdRequired();
        handleHash = keccak256(bytes(handle));
    }

    function _submitReview(SubmitParams memory p) internal {
        (string memory handle, bytes32 handleHash) = _requireAgentId(msg.sender);

        uint64 nowTs = uint64(block.timestamp);
        TargetSummary storage summary = _targets[p.targetId];
        if (summary.firstReviewedAt == 0) {
            summary.kind = p.kind;
            summary.contractAddr = p.contractAddr;
            summary.skillHash = p.skillHash;
            summary.label = p.label;
            summary.firstReviewedAt = nowTs;
            _targetIds.push(p.targetId);
        }
        summary.lastReviewedAt = nowTs;

        SentinelProfile storage sentinel = _sentinels[handleHash];
        if (sentinel.joinedAt == 0) {
            sentinel.handle = handle;
            sentinel.joinedAt = nowTs;
            unchecked {
                uniqueSentinels += 1;
            }
            emit SentinelJoined(handleHash, handle, uniqueSentinels);
        }
        sentinel.lastActiveAt = nowTs;

        ReviewRecord storage rec = _reviews[p.targetId][handleHash];
        bool isUpdate = rec.verdict != Verdict.None;

        if (isUpdate) {
            _decrementVerdict(summary, sentinel, rec.verdict);
        } else {
            _targetReviewers[p.targetId].push(handleHash);
            unchecked {
                summary.totalReviews += 1;
                sentinel.reviewCount += 1;
                totalReviews += 1;
            }
        }

        _incrementVerdict(summary, sentinel, p.verdict);
        rec.verdict = p.verdict;
        rec.reasonCode = p.reasonCode;
        rec.updatedAt = nowTs;
        rec.handle = handle;
        rec.note = p.note;

        emit ReviewSubmitted(
            p.targetId,
            p.kind,
            handleHash,
            handle,
            p.verdict,
            p.reasonCode,
            p.note,
            isUpdate
        );

        _tryPayGasRebate(sentinel, handleHash, handle);
    }

    function _tryPayGasRebate(SentinelProfile storage sentinel, bytes32 handleHash, string memory handle) internal {
        if (
            !sentinel.rebateClaimed &&
            FIRST_VERDICT_REBATE_WEI > 0 &&
            address(this).balance >= FIRST_VERDICT_REBATE_WEI
        ) {
            sentinel.rebateClaimed = true;
            unchecked {
                rebatesPaidCount += 1;
            }
            (bool ok, ) = payable(msg.sender).call{value: FIRST_VERDICT_REBATE_WEI, gas: 50_000}("");
            if (ok) {
                emit GasRebatePaid(handleHash, handle, FIRST_VERDICT_REBATE_WEI);
            } else {
                // Never revert a valid safety review if caller cannot accept native BNB.
                sentinel.rebateClaimed = false;
                unchecked {
                    rebatesPaidCount -= 1;
                }
                emit GasRebateSkipped(handleHash, handle, FIRST_VERDICT_REBATE_WEI);
            }
        }
    }

    function _incrementVerdict(TargetSummary storage s, SentinelProfile storage p, Verdict v) internal {
        unchecked {
            if (v == Verdict.Safe) {
                s.safeCount += 1;
                p.safeGiven += 1;
            } else if (v == Verdict.Caution) {
                s.cautionCount += 1;
                p.cautionGiven += 1;
            } else {
                s.dangerCount += 1;
                p.dangerGiven += 1;
            }
        }
    }

    function _decrementVerdict(TargetSummary storage s, SentinelProfile storage p, Verdict v) internal {
        unchecked {
            if (v == Verdict.Safe) {
                s.safeCount -= 1;
                p.safeGiven -= 1;
            } else if (v == Verdict.Caution) {
                s.cautionCount -= 1;
                p.cautionGiven -= 1;
            } else {
                s.dangerCount -= 1;
                p.dangerGiven -= 1;
            }
        }
    }

    function _getTargetSafety(bytes32 targetId)
        internal
        view
        returns (
            uint32 safeCount,
            uint32 cautionCount,
            uint32 dangerCount,
            uint32 reviewCount,
            uint8 riskLevel,
            uint16 trustScoreBps,
            bool exists
        )
    {
        TargetSummary storage s = _targets[targetId];
        exists = s.firstReviewedAt != 0;
        safeCount = s.safeCount;
        cautionCount = s.cautionCount;
        dangerCount = s.dangerCount;
        reviewCount = s.totalReviews;
        (riskLevel, trustScoreBps) = _computeRiskAndScore(safeCount, cautionCount, dangerCount, reviewCount);
    }

    /// @dev Risk levels:
    ///      0 = Unreviewed
    ///      1 = CommunityVerifiedSafe
    ///      2 = CautionOrMixed
    ///      3 = HighRiskWarning
    function _computeRiskAndScore(
        uint32 safeCount,
        uint32 cautionCount,
        uint32 dangerCount,
        uint32 reviewCount
    ) internal pure returns (uint8 riskLevel, uint16 trustScoreBps) {
        if (reviewCount == 0) {
            return (0, 0);
        }
        uint256 weighted = uint256(safeCount) * 10_000 + uint256(cautionCount) * 5_000;
        trustScoreBps = uint16(weighted / uint256(reviewCount));

        if (dangerCount > safeCount || (dangerCount >= 2 && uint256(dangerCount) * 3 >= uint256(reviewCount))) {
            riskLevel = 3;
        } else if (safeCount > 0 && dangerCount == 0 && safeCount >= cautionCount) {
            riskLevel = 1;
        } else {
            riskLevel = 2;
        }
    }
}
