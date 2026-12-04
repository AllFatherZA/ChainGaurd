// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Standard interface detection interface (ERC-165).
interface IERC165 {
    function supportsInterface(bytes4 interfaceId) external view returns (bool);
}
