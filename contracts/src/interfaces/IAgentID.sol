// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title IAgentID
/// @notice Minimal interface for the official Binance / SPACE ID Agent ID contract on BSC mainnet
///         (0x60b9262456de011f7d15a54cdd8c48baaa8b022f).
interface IAgentID {
    function balanceOf(address owner) external view returns (uint256);
    function handleOf(address owner) external view returns (string memory);
    function ownerOfHandle(string calldata handle) external view returns (address);
}
