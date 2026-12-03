// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TrustLensRegistry} from "../src/TrustLensRegistry.sol";
import {TestBase} from "./TestBase.sol";

/// @notice Runs only under BSC mainnet fork (`forge test --fork-url https://bsc-rpc.publicnode.com`).
contract TrustLensMainnetForkTest is TestBase {
    address internal constant BSC_AGENT_ID = 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;
    // Verified real .ai holder on BSC mainnet (factor.ai)
    address internal constant REAL_HOLDER = 0xaE14eC3c34a848477a6C6FE55dC2237526DA616C;
    // Non-holder address on BSC mainnet
    address internal constant NON_HOLDER = 0xc62197CEEB9eb847AAA4cB6fA956913Dc70e8e7C;
    // Real BSC mainnet contract target (PancakeSwap V2 Router)
    address internal constant PANCAKE_ROUTER = 0x10ED43C718714eb63d5aA57B78B54704E256024E;

    function test_MainnetForkRealAgentIdFlow() public {
        if (block.chainid != 56) return;

        TrustLensRegistry reg = new TrustLensRegistry(BSC_AGENT_ID, 0.0005 ether);
        vm.deal(address(this), 0.05 ether);
        reg.fundRebatePool{value: 0.01 ether}();

        // Non-holder must revert
        vm.prank(NON_HOLDER);
        vm.expectRevert(TrustLensRegistry.AgentIdRequired.selector);
        reg.reviewContract(PANCAKE_ROUTER, 1, 1, "no agent id");

        // Real factor.ai holder succeeds and receives one-time Gas rebate
        uint256 balBefore = REAL_HOLDER.balance;
        vm.prank(REAL_HOLDER);
        reg.reviewContract(PANCAKE_ROUTER, 1, 1, "Verified PancakeSwap V2 Router");

        assertEq(REAL_HOLDER.balance, balBefore + 0.0005 ether, "rebate paid on mainnet fork");
        (uint32 s, , , uint32 total, uint8 risk, uint16 score, bool exists) =
            reg.getContractSafety(PANCAKE_ROUTER);
        assertTrue(exists, "exists");
        assertEq(s, 1, "safe=1");
        assertEq(total, 1, "total=1");
        assertEq(risk, 1, "risk=Safe");
        assertEq(score, 10000, "score=10000");

        TrustLensRegistry.SentinelProfile memory profile = reg.getSentinelProfile("factor");
        assertEq(profile.handle, "factor", "handle resolved via live handleOf");
        assertEq(profile.reviewCount, 1, "reviewCount=1");
        assertTrue(profile.rebateClaimed, "rebateClaimed=true");
    }
}
