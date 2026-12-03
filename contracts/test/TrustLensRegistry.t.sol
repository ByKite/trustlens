// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TrustLensRegistry} from "../src/TrustLensRegistry.sol";
import {IAgentID} from "../src/interfaces/IAgentID.sol";
import {TestBase} from "./TestBase.sol";

contract MockAgentID is IAgentID {
    mapping(address => string) private _handles;
    mapping(bytes32 => address) private _owners;

    function mint(address to, string calldata handle) external {
        _handles[to] = handle;
        _owners[keccak256(bytes(handle))] = to;
    }

    function balanceOf(address owner) external view returns (uint256) {
        return bytes(_handles[owner]).length > 0 ? 1 : 0;
    }

    function handleOf(address owner) external view returns (string memory) {
        return _handles[owner];
    }

    function ownerOfHandle(string calldata handle) external view returns (address) {
        return _owners[keccak256(bytes(handle))];
    }
}

contract DummyTarget {
    uint256 public x = 1;
}

contract ReentrantHolder {
    TrustLensRegistry public immutable reg;
    address public immutable target;
    bool public attempted;
    bool public reenterSucceeded;

    constructor(TrustLensRegistry reg_, address target_) {
        reg = reg_;
        target = target_;
    }

    function attack() external {
        reg.reviewContract(target, 1, 1, "first");
    }

    receive() external payable {
        if (!attempted) {
            attempted = true;
            try reg.reviewContract(target, 3, 4, "reenter") {
                reenterSucceeded = true;
            } catch {}
        }
    }
}

contract RejectEtherHolder {
    function submit(TrustLensRegistry reg, address target) external {
        reg.reviewContract(target, 1, 1, "no-bnb-receive");
    }

    receive() external payable {
        revert("no bnb");
    }
}

contract TrustLensRegistryTest is TestBase {
    MockAgentID internal agentId;
    TrustLensRegistry internal reg;
    DummyTarget internal targetA;
    DummyTarget internal targetB;

    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);
    address internal carol = address(0xCA201);
    address internal dave = address(0xDA7E);
    address internal outsider = address(0xBAD);

    uint256 internal constant REBATE = 0.0005 ether;

    function setUp() public {
        vm.warp(1_764_750_000);
        agentId = new MockAgentID();
        reg = new TrustLensRegistry(address(agentId), REBATE);
        targetA = new DummyTarget();
        targetB = new DummyTarget();

        agentId.mint(alice, "alice");
        agentId.mint(bob, "bob");
        agentId.mint(carol, "carol");
        agentId.mint(dave, "dave");
    }

    function test_RevertWhenNoAgentId() public {
        vm.prank(outsider);
        vm.expectRevert(TrustLensRegistry.AgentIdRequired.selector);
        reg.reviewContract(address(targetA), 1, 1, "unauthorized");
    }

    function test_RevertWhenTargetIsEOA() public {
        vm.prank(alice);
        vm.expectRevert(TrustLensRegistry.NotContractTarget.selector);
        reg.reviewContract(bob, 1, 0, "cannot rate human wallet");
    }

    function test_RevertOnInvalidInputs() public {
        vm.startPrank(alice);
        vm.expectRevert(TrustLensRegistry.ZeroAddress.selector);
        reg.reviewContract(address(0), 1, 0, "");

        vm.expectRevert(TrustLensRegistry.InvalidVerdict.selector);
        reg.reviewContract(address(targetA), 0, 0, "");

        vm.expectRevert(TrustLensRegistry.InvalidVerdict.selector);
        reg.reviewContract(address(targetA), 4, 0, "");

        vm.expectRevert(TrustLensRegistry.InvalidReasonCode.selector);
        reg.reviewContract(address(targetA), 1, 7, "");

        bytes memory tooLong = new bytes(281);
        for (uint256 i = 0; i < 281; i++) tooLong[i] = "a";
        vm.expectRevert(TrustLensRegistry.NoteTooLong.selector);
        reg.reviewContract(address(targetA), 1, 0, string(tooLong));
        vm.stopPrank();
    }

    function test_ReviewContractAndUpdateWithoutDuplication() public {
        // Alice submits Safe
        vm.prank(alice);
        reg.reviewContract(address(targetA), 1, 1, "Verified clean source");

        (uint32 s, uint32 c, uint32 d, uint32 total, uint8 risk, uint16 score, bool exists) =
            reg.getContractSafety(address(targetA));
        assertTrue(exists, "exists");
        assertEq(s, 1, "safe=1");
        assertEq(c, 0, "caution=0");
        assertEq(d, 0, "danger=0");
        assertEq(total, 1, "total=1");
        assertEq(risk, 1, "risk=Safe");
        assertEq(score, 10000, "score=10000");

        // Alice changes her mind to Caution (must NOT inflate totalReviews)
        vm.warp(block.timestamp + 60);
        vm.prank(alice);
        reg.reviewContract(address(targetA), 2, 2, "Found upgradeable proxy");

        (s, c, d, total, risk, score, exists) = reg.getContractSafety(address(targetA));
        assertEq(s, 0, "safe=0 after update");
        assertEq(c, 1, "caution=1 after update");
        assertEq(total, 1, "total remains 1");
        assertEq(risk, 2, "risk=Caution");
        assertEq(score, 5000, "score=5000");

        TrustLensRegistry.SentinelProfile memory p = reg.getSentinelProfile("alice");
        assertEq(p.handle, "alice", "handle");
        assertEq(p.reviewCount, 1, "sentinel reviewCount=1");
        assertEq(p.safeGiven, 0, "safeGiven=0");
        assertEq(p.cautionGiven, 1, "cautionGiven=1");
    }

    function test_RiskEscalatesToHighRiskWarning() public {
        vm.prank(alice);
        reg.reviewContract(address(targetA), 1, 1, "looks ok");

        vm.prank(bob);
        reg.reviewContract(address(targetA), 1, 1, "ok");

        vm.prank(carol);
        reg.reviewContract(address(targetA), 3, 4, "honeypot sell tax");

        // 2 safe, 1 danger -> Mixed/Caution (2)
        (, , , uint32 total1, uint8 risk1, , ) = reg.getContractSafety(address(targetA));
        assertEq(total1, 3, "total=3");
        assertEq(risk1, 2, "risk=Mixed");

        // Second danger (2 danger vs 2 safe -> danger>=2 && 2*3 >= 4) -> HighRiskWarning (3)
        vm.prank(dave);
        reg.reviewContract(address(targetA), 3, 3, "hidden drain approval");
        (, , uint32 d2, uint32 total2, uint8 risk2, uint16 score2, ) = reg.getContractSafety(address(targetA));
        assertEq(d2, 2, "danger=2");
        assertEq(total2, 4, "total=4");
        assertEq(risk2, 3, "risk=HighRiskWarning");
        assertEq(score2, 5000, "score=5000");

        // Verify pagination returns newest first (dave -> carol)
        (TrustLensRegistry.ReviewRecord[] memory recs, uint256 count) =
            reg.getTargetReviews(reg.contractTargetId(address(targetA)), 0, 2);
        assertEq(count, 4, "reviewers=4");
        assertEq(recs.length, 2, "page size=2");
        assertEq(recs[0].handle, "dave", "newest first");
        assertEq(recs[1].handle, "carol", "second newest");
    }

    function test_ReviewSkillAndImmutableUri() public {
        bytes32 skillHash = keccak256("https://example.com/SKILL.md");
        vm.prank(alice);
        reg.reviewSkill(skillHash, "https://example.com/SKILL.md", 3, 5, "Prompt injection asking for pairing code");

        vm.prank(bob);
        reg.reviewSkill(skillHash, "https://spoofed.com/SKILL.md", 3, 5, "Confirmed malicious");

        (uint32 s, uint32 c, uint32 d, uint32 total, uint8 risk, uint16 score, string memory uri, bool exists) =
            reg.getSkillSafety(skillHash);
        assertTrue(exists, "skill exists");
        assertEq(s, 0, "safe=0");
        assertEq(c, 0, "caution=0");
        assertEq(d, 2, "danger=2");
        assertEq(total, 2, "total=2");
        assertEq(risk, 3, "risk=HighRisk");
        assertEq(score, 0, "score=0");
        assertEq(uri, "https://example.com/SKILL.md", "first URI stays immutable");
    }

    function test_GasRebatePaidOncePerSentinelAndGracefulWhenEmpty() public {
        // Fund pool for exactly 1 sentinel
        vm.deal(address(this), 1 ether);
        reg.fundRebatePool{value: REBATE}();

        uint256 aliceBefore = alice.balance;
        vm.prank(alice);
        reg.reviewContract(address(targetA), 1, 1, "first review");
        assertEq(alice.balance, aliceBefore + REBATE, "alice received rebate");
        assertTrue(reg.getSentinelProfile("alice").rebateClaimed, "rebate marked claimed");

        // Fund again; Alice reviews second target -> must NOT receive second rebate
        reg.fundRebatePool{value: REBATE}();
        uint256 aliceBefore2 = alice.balance;
        vm.prank(alice);
        reg.reviewContract(address(targetB), 1, 1, "second review");
        assertEq(alice.balance, aliceBefore2, "no double rebate");

        // Bob gets the remaining rebate
        uint256 bobBefore = bob.balance;
        vm.prank(bob);
        reg.reviewContract(address(targetA), 1, 1, "bob first");
        assertEq(bob.balance, bobBefore + REBATE, "bob received rebate");

        // Pool now empty: Carol's review still succeeds cleanly without rebate
        uint256 carolBefore = carol.balance;
        vm.prank(carol);
        reg.reviewContract(address(targetA), 2, 2, "carol review with empty pool");
        assertEq(carol.balance, carolBefore, "carol no rebate");
        assertTrue(!reg.getSentinelProfile("carol").rebateClaimed, "carol rebate not claimed");

        (uint32 sentinels, uint256 targets, uint32 reviews, uint256 poolBal, , uint32 rebatesPaid) =
            reg.getGlobalStats();
        assertEq(sentinels, 3, "3 sentinels");
        assertEq(targets, 2, "2 targets");
        assertEq(reviews, 4, "4 reviews");
        assertEq(poolBal, 0, "pool empty");
        assertEq(rebatesPaid, 2, "2 rebates paid");
    }

    function test_ReentrancyBlockedOnRebate() public {
        vm.deal(address(this), 1 ether);
        reg.fundRebatePool{value: REBATE * 5}();

        ReentrantHolder attacker = new ReentrantHolder(reg, address(targetA));
        agentId.mint(address(attacker), "attacker");

        attacker.attack();
        assertTrue(attacker.attempted(), "attempted reentrancy");
        assertTrue(!attacker.reenterSucceeded(), "reentrancy blocked");
        assertEq(address(attacker).balance, REBATE, "at most 1 rebate paid");
    }

    function test_ReviewStillSucceedsIfReceiverRejectsBnb() public {
        vm.deal(address(this), 1 ether);
        reg.fundRebatePool{value: REBATE * 2}();

        RejectEtherHolder holder = new RejectEtherHolder();
        agentId.mint(address(holder), "smartwallet");

        holder.submit(reg, address(targetA));
        (, , , uint32 total, , , bool exists) = reg.getContractSafety(address(targetA));
        assertTrue(exists, "review saved");
        assertEq(total, 1, "total=1");
        assertEq(address(reg).balance, REBATE * 2, "pool intact");
        assertTrue(!reg.getSentinelProfile("smartwallet").rebateClaimed, "rebate not marked paid");
    }

    function testFuzz_VerdictAccounting(uint8 v1Raw, uint8 v2Raw, uint8 r1Raw, uint8 r2Raw) public {
        uint8 v1 = uint8((v1Raw % 3) + 1);
        uint8 v2 = uint8((v2Raw % 3) + 1);
        uint8 r1 = uint8(r1Raw % 7);
        uint8 r2 = uint8(r2Raw % 7);

        vm.prank(alice);
        reg.reviewContract(address(targetA), v1, r1, "fuzz1");
        vm.prank(alice);
        reg.reviewContract(address(targetA), v2, r2, "fuzz2");

        (uint32 s, uint32 c, uint32 d, uint32 total, , uint16 score, bool exists) =
            reg.getContractSafety(address(targetA));
        assertTrue(exists, "exists");
        assertEq(total, 1, "always 1 after update");
        assertEq(uint256(s) + uint256(c) + uint256(d), 1, "sum=1");
        assertTrue(score <= 10000, "score<=10000");
    }
}
