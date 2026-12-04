// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC165} from "./IERC165.sol";

/// @notice Standard entry point for receiving verified Chainlink Keystone reports.
/// @dev A production KeystoneForwarder calls onReport(metadata, report) after
///      validating the DON report. Receivers must also advertise this interface
///      through ERC-165.
interface IReceiver is IERC165 {
    function onReport(
        bytes calldata metadata,
        bytes calldata report
    ) external;
}
