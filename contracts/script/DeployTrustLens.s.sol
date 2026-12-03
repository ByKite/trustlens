// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {TrustLensRegistry} from "../src/TrustLensRegistry.sol";
import {Vm} from "../test/TestBase.sol";

contract DeployTrustLens {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    // Official Binance / SPACE ID Agent ID contract on BSC Mainnet (chainId 56)
    address internal constant BSC_AGENT_ID = 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;
    // Default first-verdict anti-Sybil Gas rebate: 0.0003 BNB (~30x BSC tx gas; 0.015 BNB sponsors 50 .ai sentinels)
    uint256 internal constant DEFAULT_REBATE_WEI = 0.0003 ether;

    function run() external returns (TrustLensRegistry deployed) {
        uint256 pk = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address agentId = vm.envOr("AGENT_ID_ADDRESS", BSC_AGENT_ID);
        uint256 rebateWei = vm.envOr("FIRST_VERDICT_REBATE_WEI", DEFAULT_REBATE_WEI);

        vm.startBroadcast(pk);
        deployed = new TrustLensRegistry(agentId, rebateWei);
        vm.stopBroadcast();
    }
}
