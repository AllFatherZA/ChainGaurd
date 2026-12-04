// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice External interface exposed by the ChainGaurd report registry.
interface IChainGaurdReports {
    enum Status {
        Pending,
        Reviewed,
        Rejected
    }

    struct Report {
        uint256 id;
        address wallet;
        address reporter;
        string reason;
        string evidence;
        Status status;
        uint256 createdAt;
    }

    function owner() external view returns (address);

    function updateStatus(uint256 reportId, Status status) external;

    function getReport(uint256 reportId) external view returns (Report memory);
}
